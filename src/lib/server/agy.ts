import { execFile } from 'node:child_process';
import type { AgentUsage, UsageWindow } from '#lib/types.ts';

/**
 * Antigravity usage via the official `agy usage --json` command — the same
 * thing a user would type. Polled slowly because it asks Google's servers.
 */
export let agyUsage: AgentUsage = { agent: 'antigravity', status: 'missing', windows: [], note: 'checking…' };

const SHORT: Record<string, string> = { 'Gemini Models': 'gemini', 'Claude and GPT models': 'claude/gpt' };

export function refreshAgyUsage(onChange: () => void) {
	execFile('agy', ['usage', '--json'], { timeout: 60_000 }, (err, stdout) => {
		if (err) {
			agyUsage = {
				agent: 'antigravity',
				status: (err as NodeJS.ErrnoException).code === 'ENOENT' ? 'not-installed' : 'missing',
				windows: [],
				note: (err as NodeJS.ErrnoException).code === 'ENOENT' ? 'Install antigravity-cli' : 'agy usage failed'
			};
			onChange();
			return;
		}
		try {
			const j = JSON.parse(stdout);
			const windows: UsageWindow[] = [];
			for (const g of j.command?.data?.groups ?? []) {
				for (const b of g.buckets ?? []) {
					if (typeof b.remaining_fraction !== 'number') continue;
					const reset = Date.parse(b.reset_time) / 1000;
					windows.push({
						label: `${b.window === 'weekly' ? 'week' : b.window} · ${SHORT[g.name] ?? g.name}`,
						usedPercent: Math.round((1 - b.remaining_fraction) * 1000) / 10,
						resetsAt: reset > 1e6 ? reset : undefined
					});
				}
			}
			agyUsage = { agent: 'antigravity', status: 'ok', windows, updatedAt: Date.now() };
		} catch {
			agyUsage = { agent: 'antigravity', status: 'missing', windows: [], note: 'could not parse agy usage' };
		}
		onChange();
	});
}

// ---------------- conversations ----------------
// Antigravity CLI stores each conversation as SQLite (~/.gemini/antigravity-cli/conversations/<id>.db)
// whose `steps` rows hold protobuf payloads. There is no public schema, so we decode the wire format
// generically and pick the fields observed for each step type:
//   14  user input     → 19.2 text, 19.12.12 workspace URI
//   15  model turn     → 20.1 text, 20.3 thinking, 20.7[] tool calls {1 id, 2 name, 3 args JSON}
//   132 tool result    → 5.4 {1 id, 2 name, 3 args}; output = longest readable string outside field 5
//   all                → 5.1.1 unix seconds
import { DatabaseSync } from 'node:sqlite';
import type { ChatEvent } from '#lib/types.ts';
import { clip, fileRef, isImagePath, summarizeInput } from './util.ts';

type Fields = Map<number, (bigint | number | Uint8Array)[]>;

function varint(b: Uint8Array, i: number): [number, number] {
	let r = 0,
		s = 0,
		c: number;
	do {
		if (i >= b.length) throw new Error('eof');
		c = b[i++];
		r += (c & 0x7f) * 2 ** s;
		s += 7;
	} while (c & 0x80);
	return [r, i];
}

function decode(b: Uint8Array): Fields | null {
	const out: Fields = new Map();
	let i = 0;
	try {
		while (i < b.length) {
			let k: number;
			[k, i] = varint(b, i);
			const f = Math.floor(k / 8),
				w = k & 7;
			if (f === 0) return null;
			let v: number | Uint8Array;
			if (w === 0) [v, i] = varint(b, i);
			else if (w === 1) (v = b.subarray(i, i + 8)), (i += 8);
			else if (w === 5) (v = b.subarray(i, i + 4)), (i += 4);
			else if (w === 2) {
				let n: number;
				[n, i] = varint(b, i);
				v = b.subarray(i, i + n);
				i += n;
			} else return null;
			if (i > b.length) return null;
			const arr = out.get(f) ?? [];
			arr.push(v);
			out.set(f, arr);
		}
		return out;
	} catch {
		return null;
	}
}

const td = new TextDecoder('utf-8', { fatal: true });
function str(v: unknown): string | undefined {
	if (!(v instanceof Uint8Array)) return undefined;
	try {
		return td.decode(v);
	} catch {
		return undefined;
	}
}
/** follow a path of field numbers, returning all values at the end */
function at(b: Uint8Array | undefined, path: number[]): (number | Uint8Array)[] {
	if (!b) return [];
	let cur: (number | Uint8Array)[] = [b];
	for (const f of path) {
		const next: (number | Uint8Array)[] = [];
		for (const c of cur) {
			if (!(c instanceof Uint8Array)) continue;
			const m = decode(c);
			for (const v of m?.get(f) ?? []) next.push(v as number | Uint8Array);
		}
		cur = next;
	}
	return cur;
}
const s1 = (b: Uint8Array, path: number[]) => str(at(b, path)[0]);

/** longest human-readable string anywhere inside b (skips nested messages that decode cleanly) */
function longestText(b: Uint8Array, depth = 0): string {
	let best = '';
	const m = decode(b);
	if (!m) return '';
	for (const [, vals] of m)
		for (const v of vals) {
			if (!(v instanceof Uint8Array)) continue;
			const sub = depth < 10 && v.length > 1 ? decode(v) : null;
			const s = sub ? longestText(v, depth + 1) : (str(v) ?? '');
			if (s.length > best.length && !/^(https?|file|type\.googleapis):/.test(s)) best = s;
		}
	return best;
}

export interface AgyMeta {
	title?: string;
	cwd?: string;
	model?: string;
	firstPrompt?: string;
}

export interface AgyCursor {
	nextIdx: number;
}

/** Read finished steps with idx >= cursor.nextIdx. Opens read-only; safe while agy is writing. */
export function readAgySteps(dbPath: string, meta: AgyMeta, cur: AgyCursor): ChatEvent[] {
	let db: DatabaseSync;
	try {
		db = new DatabaseSync(dbPath, { readOnly: true });
	} catch {
		return [];
	}
	const events: ChatEvent[] = [];
	try {
		if (!meta.model) {
			const g = db.prepare('select data from gen_metadata order by idx desc limit 1').get() as { data: Uint8Array } | undefined;
			if (g) meta.model = s1(g.data, [1, 19]);
		}
		const rows = db
			.prepare('select idx, step_type, status, step_payload from steps where idx >= ? order by idx')
			.all(cur.nextIdx) as { idx: number; step_type: number; status: number; step_payload: Uint8Array }[];
		for (const r of rows) {
			if (r.status !== 3) break; // not finished yet; resume here next time
			cur.nextIdx = r.idx + 1;
			const p = r.step_payload;
			const secs = at(p, [5, 1, 1])[0];
			const ts = typeof secs === 'number' ? new Date(secs * 1000).toISOString() : '';
			const id = `agy:${r.idx}`;
			if (r.step_type === 14) {
				const text = s1(p, [19, 2]) ?? '';
				const ws = s1(p, [19, 12, 12]);
				if (ws?.startsWith('file://') && !meta.cwd) meta.cwd = decodeURIComponent(ws.slice(7));
				if (text) {
					meta.firstPrompt ??= text.slice(0, 120);
					events.push({ id, ts, kind: 'user', text });
				}
			} else if (r.step_type === 15) {
				const think = s1(p, [20, 3]);
				if (think) events.push({ id: `${id}:t`, ts, kind: 'thinking', text: think });
				const text = s1(p, [20, 1]);
				if (text) events.push({ id, ts, kind: 'assistant', text });
				at(p, [20, 7]).forEach((c, i) => {
					if (!(c instanceof Uint8Array)) return;
					const name = s1(c, [2]) ?? 'tool';
					let args: unknown = s1(c, [3]) ?? '';
					try {
						args = JSON.parse(args as string);
					} catch {
						/* keep */
					}
					const path = (args as any)?.path ?? (args as any)?.file_path ?? (args as any)?.AbsolutePath;
					const images = typeof path === 'string' && isImagePath(path) ? [fileRef(path)] : undefined;
					events.push({ id: `${id}:c${i}`, ts, kind: 'tool', tool: name, text: summarizeInput(args), images });
				});
			} else if (r.step_type === 132) {
				// output: longest readable text outside the common header (field 5)
				const m = decode(p);
				let out = '';
				for (const [f, vals] of m ?? [])
					if (f !== 5)
						for (const v of vals)
							if (v instanceof Uint8Array) {
								const s = longestText(v);
								if (s.length > out.length) out = s;
							}
				if (out) events.push({ id, ts, kind: 'result', text: clip(out, 3000) });
			}
		}
	} catch {
		/* db busy or schema changed: try again next poll */
	} finally {
		db.close();
	}
	return events;
}
