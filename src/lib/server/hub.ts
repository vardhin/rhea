import { existsSync, openSync, readSync, closeSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { AgentKind, AgentUsage, ChatEvent, SessionInfo, ShowItem, StreamMsg, UsageWindow } from '#lib/types.ts';
import { parseClaudeLine, type ClaudeMeta } from './claude';
import { codexRates, parseCodexLine, type CodexMeta } from './codex';
import { HOME, STATE_DIR } from './util';
import { agyUsage, readAgySteps, refreshAgyUsage, type AgyCursor } from './agy.ts';
import { memory } from './memory.ts';
import { runner } from './runner.ts';

const RECENT_MS = Number(process.env.RHEA_RECENT_HOURS ?? 72) * 3600e3;
const MAX_SESSIONS = Number(process.env.RHEA_MAX_SESSIONS ?? 80);
const MAX_EVENTS = 3000;
const LIVE_MS = 3 * 60e3;
const CLAUDE_DIR = join(HOME, '.claude', 'projects');
const CODEX_DIR = join(HOME, '.codex', 'sessions');
const AGY_DIR = join(HOME, '.gemini', 'antigravity-cli', 'conversations');
const CLAUDE_STATUS_FILE = join(STATE_DIR, 'claude-statusline.json');

interface Tracked {
	info: SessionInfo;
	path: string;
	offset: number;
	partial: string;
	events: ChatEvent[];
	meta: ClaudeMeta & CodexMeta;
	parse: (line: string, meta: any) => ChatEvent[];
	fixedTitle?: string;
	/** non-JSONL sources (Antigravity SQLite) */
	agy?: AgyCursor & { sig: string };
}

type Listener = (m: StreamMsg) => void;

class Hub {
	sessions = new Map<string, Tracked>();
	listeners = new Set<Listener>();
	shows: ShowItem[] = [];
	usage: AgentUsage[] = [];
	private claudeStatusMtime = 0;
	private claudeUsage: AgentUsage = { agent: 'claude', status: 'missing', windows: [], note: 'Run "rhea setup" to enable' };

	constructor() {
		this.discover();
		this.pollFiles(true);
		this.refreshUsage();
		setInterval(() => this.pollFiles(false), 1000);
		setInterval(() => this.discover(), 5000);
		setInterval(() => this.refreshUsage(), 5000);
		let memTimer: ReturnType<typeof setTimeout> | undefined;
		memory.onChange(() => {
			clearTimeout(memTimer);
			memTimer = setTimeout(() => this.broadcast({ type: 'memory' }), 300);
		});
		runner.onChange(() => this.broadcast({ type: 'runs', runs: runner.list() }));
		const agy = () => refreshAgyUsage(() => this.refreshUsage());
		agy();
		setInterval(agy, 180_000);
	}

	// ---------- discovery ----------
	private candidates(): { path: string; agent: AgentKind; id: string; parent?: string; title?: string; mtime: number }[] {
		const now = Date.now();
		const out: ReturnType<Hub['candidates']> = [];
		const add = (c: Omit<(typeof out)[number], 'mtime'>) => {
			try {
				const m = statSync(c.path).mtimeMs;
				if (now - m < RECENT_MS) out.push({ ...c, mtime: m });
			} catch {
				/* vanished */
			}
		};
		const ls = (d: string) => {
			try {
				return readdirSync(d);
			} catch {
				return [];
			}
		};

		for (const proj of ls(CLAUDE_DIR)) {
			const pdir = join(CLAUDE_DIR, proj);
			for (const f of ls(pdir)) {
				if (f.endsWith('.jsonl')) add({ path: join(pdir, f), agent: 'claude', id: f.slice(0, -6) });
				const sub = join(pdir, f, 'subagents');
				if (!f.includes('.') && existsSync(sub)) {
					for (const s of ls(sub)) {
						if (!s.endsWith('.jsonl')) continue;
						let title: string | undefined;
						try {
							const m = JSON.parse(readFileSync(join(sub, s.replace(/\.jsonl$/, '.meta.json')), 'utf8'));
							title = `↳ ${m.description ?? m.agentType ?? 'subagent'}`;
						} catch {
							/* no meta */
						}
						add({ path: join(sub, s), agent: 'claude', id: s.slice(0, -6), parent: `claude:${f}`, title });
					}
				}
			}
		}

		// codex: sessions/YYYY/MM/DD/rollout-*.jsonl — only walk recent days
		for (let d = 0; d * 86400e3 <= RECENT_MS + 86400e3; d++) {
			const dt = new Date(now - d * 86400e3);
			const dir = join(
				CODEX_DIR,
				String(dt.getFullYear()),
				String(dt.getMonth() + 1).padStart(2, '0'),
				String(dt.getDate()).padStart(2, '0')
			);
			for (const f of ls(dir)) {
				if (!f.endsWith('.jsonl')) continue;
				const m = /([0-9a-f]{8}-[0-9a-f-]{27})\.jsonl$/.exec(f);
				add({ path: join(dir, f), agent: 'codex', id: m?.[1] ?? f });
			}
		}
		// antigravity: conversations/<id>.db (SQLite; -wal changes while it runs)
		for (const f of ls(AGY_DIR)) {
			if (!f.endsWith('.db')) continue;
			const path = join(AGY_DIR, f);
			try {
				const m = Math.max(statSync(path).mtimeMs, existsSync(path + '-wal') ? statSync(path + '-wal').mtimeMs : 0);
				if (now - m < RECENT_MS) out.push({ path, agent: 'antigravity', id: f.slice(0, -3), mtime: m });
			} catch {
				/* gone */
			}
		}
		return out.sort((a, b) => b.mtime - a.mtime).slice(0, MAX_SESSIONS);
	}

	discover() {
		const cands = this.candidates();
		const keep = new Set<string>();
		let changed = false;
		for (const c of cands) {
			const key = `${c.agent}:${c.id}`;
			keep.add(key);
			if (this.sessions.has(key)) continue;
			changed = true;
			this.sessions.set(key, {
				info: { key, agent: c.agent, id: c.id, title: c.title ?? '', cwd: '', parent: c.parent, mtime: c.mtime, live: false, events: 0 },
				path: c.path,
				offset: 0,
				partial: '',
				events: [],
				meta: {},
				parse: c.agent === 'claude' ? parseClaudeLine : parseCodexLine,
				fixedTitle: c.title,
				agy: c.agent === 'antigravity' ? { nextIdx: 0, sig: '' } : undefined
			});
		}
		for (const k of [...this.sessions.keys()]) {
			if (!keep.has(k)) {
				this.sessions.delete(k);
				changed = true;
			}
		}
		if (changed) {
			this.pollFiles(true);
			this.broadcast({ type: 'sessions', sessions: this.list() });
		}
	}

	// ---------- tailing ----------
	private readNew(t: Tracked): ChatEvent[] {
		if (t.agy) return this.readAgy(t);
		let st;
		try {
			st = statSync(t.path);
		} catch {
			return [];
		}
		t.info.mtime = st.mtimeMs;
		if (st.size < t.offset) {
			t.offset = 0;
			t.partial = '';
			t.events = [];
		}
		if (st.size === t.offset) return [];
		const len = st.size - t.offset;
		const buf = Buffer.alloc(len);
		const fd = openSync(t.path, 'r');
		try {
			readSync(fd, buf, 0, len, t.offset);
		} finally {
			closeSync(fd);
		}
		t.offset = st.size;
		const chunk = t.partial + buf.toString('utf8');
		const lines = chunk.split('\n');
		t.partial = lines.pop() ?? '';
		const fresh: ChatEvent[] = [];
		for (const line of lines) if (line.trim()) fresh.push(...t.parse(line, t.meta));
		t.events.push(...fresh);
		if (t.events.length > MAX_EVENTS) t.events.splice(0, t.events.length - MAX_EVENTS);
		const i = t.info;
		i.title = t.fixedTitle ?? t.meta.title ?? t.meta.firstPrompt ?? i.id.slice(0, 8);
		i.cwd = t.meta.cwd ?? '';
		i.model = t.meta.model;
		i.events = t.events.length;
		return fresh;
	}

	private readAgy(t: Tracked): ChatEvent[] {
		const cur = t.agy!;
		let sig = '';
		let mtime = 0;
		for (const p of [t.path, t.path + '-wal']) {
			try {
				const st = statSync(p);
				sig += `${st.size}:${st.mtimeMs};`;
				mtime = Math.max(mtime, st.mtimeMs);
			} catch {
				/* no wal */
			}
		}
		if (sig === cur.sig) return [];
		cur.sig = sig;
		t.info.mtime = mtime;
		const fresh = readAgySteps(t.path, t.meta, cur);
		t.events.push(...fresh);
		if (t.events.length > MAX_EVENTS) t.events.splice(0, t.events.length - MAX_EVENTS);
		const i = t.info;
		i.title = t.meta.firstPrompt ?? i.id.slice(0, 8);
		i.cwd = t.meta.cwd ?? '';
		i.model = t.meta.model;
		i.events = t.events.length;
		return fresh;
	}

	pollFiles(initial: boolean) {
		let listChanged = false;
		const now = Date.now();
		for (const t of this.sessions.values()) {
			const wasLive = t.info.live;
			const fresh = this.readNew(t);
			t.info.live = now - t.info.mtime < LIVE_MS;
			if (wasLive !== t.info.live) listChanged = true;
			if (fresh.length) {
				listChanged = true;
				if (!initial) this.broadcast({ type: 'events', key: t.info.key, events: fresh });
			}
		}
		if (listChanged && !initial) this.broadcast({ type: 'sessions', sessions: this.list() });
	}

	// ---------- usage ----------
	private readClaudeStatus() {
		let st;
		try {
			st = statSync(CLAUDE_STATUS_FILE);
		} catch {
			return;
		}
		if (st.mtimeMs === this.claudeStatusMtime) return;
		this.claudeStatusMtime = st.mtimeMs;
		try {
			const j = JSON.parse(readFileSync(CLAUDE_STATUS_FILE, 'utf8'));
			const rl = j.rate_limits ?? j.rateLimits;
			const windows: UsageWindow[] = [];
			const names: Record<string, string> = {
				five_hour: '5h',
				seven_day: 'week',
				seven_day_opus: 'week · opus',
				seven_day_sonnet: 'week · sonnet'
			};
			if (rl && typeof rl === 'object') {
				for (const [k, v] of Object.entries<any>(rl)) {
					if (!v || typeof v !== 'object') continue;
					const used = v.used_percentage ?? v.used_percent ?? v.utilization;
					if (typeof used !== 'number') continue;
					let resets = v.resets_at ?? v.resetsAt;
					if (typeof resets === 'string') resets = Date.parse(resets) / 1000;
					if (typeof resets === 'number' && resets > 1e12) resets /= 1000;
					windows.push({ label: names[k] ?? k.replace(/_/g, ' '), usedPercent: used <= 1 && v.utilization != null ? used * 100 : used, resetsAt: resets });
				}
			}
			this.claudeUsage = windows.length
				? { agent: 'claude', status: 'ok', windows, updatedAt: st.mtimeMs, plan: j.model?.display_name }
				: { agent: 'claude', status: 'missing', windows: [], note: 'Status line has no rate_limits yet (send one message)', updatedAt: st.mtimeMs };
		} catch {
			/* half-written file, retry next tick */
			this.claudeStatusMtime = 0;
		}
	}

	refreshUsage() {
		this.readClaudeStatus();
		const codex: AgentUsage = codexRates
			? {
					agent: 'codex',
					status: 'ok',
					plan: codexRates.plan,
					updatedAt: codexRates.ts,
					windows: Object.entries(codexRates.limits).flatMap(([id, ws]) =>
						ws.map((w) => ({ ...w, label: id === 'codex' ? w.label : `${w.label} · ${id}` }))
					)
				}
			: { agent: 'codex', status: 'missing', windows: [], note: 'No Codex session in the recent window' };
		const next = [this.claudeUsage, codex, agyUsage];
		if (JSON.stringify(next) !== JSON.stringify(this.usage)) {
			this.usage = next;
			this.broadcast({ type: 'usage', usage: next });
		}
	}

	// ---------- public ----------
	list(): SessionInfo[] {
		return [...this.sessions.values()].map((t) => ({ ...t.info })).sort((a, b) => b.mtime - a.mtime);
	}

	events(key: string): ChatEvent[] | null {
		return this.sessions.get(key)?.events ?? null;
	}

	show(item: ShowItem) {
		this.shows.push(item);
		if (this.shows.length > 50) this.shows.shift();
		this.broadcast({ type: 'show', item });
	}

	subscribe(fn: Listener) {
		this.listeners.add(fn);
		return () => this.listeners.delete(fn);
	}

	private broadcast(m: StreamMsg) {
		for (const fn of this.listeners) {
			try {
				fn(m);
			} catch {
				this.listeners.delete(fn);
			}
		}
	}
}

const g = globalThis as unknown as { __rheaHub?: Hub };
export const hub = (g.__rheaHub ??= new Hub());
