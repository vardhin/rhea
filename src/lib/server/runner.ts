/**
 * Agent runner: start agents and send them messages, using each CLI's own documented headless mode
 * (claude -p, codex exec, agy -p). Every message is one CLI invocation that resumes the same
 * conversation, so the transcript (and Rhea's chat panel) is the CLI's own.
 *
 * Runs are persisted in ~/.local/state/rhea/runs.json so the agent map keeps parent → child links.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AgentKind, AgentRun, RunMode } from '#lib/types.ts';
import { HOME, STATE_DIR } from './util.ts';

const RUNS_FILE = join(STATE_DIR, 'runs.json');
const MAX_ACTIVE = Number(process.env.RHEA_MAX_RUNS ?? 6);
const PATH = [`${HOME}/.local/bin`, `${HOME}/.bun/bin`, '/usr/local/bin', '/usr/bin', '/bin', process.env.PATH ?? ''].join(':');

// Headless agents can't answer permission prompts. Allow only Rhea's own CLI (memory, show, agents);
// everything else follows the chosen mode.
const CLAUDE_ALLOW = ['Bash(rhea:*)', 'Bash(rhea *)'];
const AGY_SETTINGS = JSON.stringify({ permissions: { allow: ['command(rhea)', 'command(rhea *)'] } });

function modeArgs(agent: AgentKind, mode: RunMode): string[] {
	switch (agent) {
		case 'claude':
			return ['--permission-mode', mode === 'plan' ? 'plan' : mode === 'auto' ? 'auto' : 'acceptEdits', '--allowedTools', ...CLAUDE_ALLOW];
		case 'codex':
			// workspace sandbox; network on so `rhea …` (localhost) works from inside it
			return mode === 'plan'
				? ['-c', 'sandbox_mode="read-only"']
				: ['-c', 'sandbox_mode="workspace-write"', '-c', 'sandbox_workspace_write.network_access=true', ...(mode === 'auto' ? ['--approve-for-me'] : [])];
		case 'antigravity':
			return ['--mode', mode === 'plan' ? 'plan' : mode === 'auto' ? 'auto' : 'accept-edits', '--settings', AGY_SETTINGS];
	}
}

const safeArg = (t: string) => (t.startsWith('-') ? ' ' + t : t);

function command(run: AgentRun, text: string): { bin: string; args: string[] } {
	const first = !run.sessionId || (run.turns === 0 && !run.attached);
	switch (run.agent) {
		case 'claude': {
			const sid = (run.sessionId ??= randomUUID());
			return {
				bin: 'claude',
				args: ['-p', '--output-format', 'stream-json', '--verbose', ...(first ? ['--session-id', sid] : ['--resume', sid]), ...modeArgs('claude', run.mode), '--', safeArg(text)]
			};
		}
		case 'codex':
			return run.sessionId
				? { bin: 'codex', args: ['exec', 'resume', run.sessionId, '--json', '--skip-git-repo-check', ...modeArgs('codex', run.mode), safeArg(text)] }
				: { bin: 'codex', args: ['exec', '--json', '--skip-git-repo-check', '-C', run.cwd, ...modeArgs('codex', run.mode), safeArg(text)] };
		case 'antigravity':
			return {
				bin: 'agy',
				args: ['-p', safeArg(text), '--output-format', 'stream-json', ...(run.sessionId ? ['--conversation', run.sessionId] : []), ...modeArgs('antigravity', run.mode)]
			};
	}
}

type Listener = () => void;

class Runner {
	runs = new Map<string, AgentRun>();
	private procs = new Map<string, ChildProcess>();
	private queues = new Map<string, string[]>();
	private listeners = new Set<Listener>();

	constructor() {
		mkdirSync(STATE_DIR, { recursive: true });
		try {
			for (const r of JSON.parse(readFileSync(RUNS_FILE, 'utf8')) as AgentRun[]) {
				if (r.status === 'running') r.status = 'idle'; // process died with the previous server
				this.runs.set(r.id, r);
			}
		} catch {
			/* first start */
		}
	}

	onChange(fn: Listener) {
		this.listeners.add(fn);
	}
	private changed() {
		const tmp = `${RUNS_FILE}.tmp`;
		writeFileSync(tmp, JSON.stringify([...this.runs.values()].slice(-300), null, 1));
		renameSync(tmp, RUNS_FILE);
		for (const fn of this.listeners) fn();
	}

	list(): AgentRun[] {
		return [...this.runs.values()].sort((a, b) => b.updatedAt - a.updatedAt);
	}

	byKey(key: string) {
		return [...this.runs.values()].find((r) => r.key === key);
	}

	private active() {
		return [...this.runs.values()].filter((r) => r.status === 'running').length;
	}

	spawn(o: { agent: AgentKind; cwd: string; prompt: string; mode?: RunMode; parent?: string; label?: string }): AgentRun {
		if (!existsSync(o.cwd)) throw new Error(`no such folder: ${o.cwd}`);
		const now = Date.now();
		const run: AgentRun = {
			id: randomBytes(3).toString('hex'),
			agent: o.agent,
			cwd: o.cwd,
			mode: o.mode ?? 'edit',
			parent: o.parent,
			label: o.label ?? o.prompt.split('\n')[0].slice(0, 80),
			status: 'idle',
			turns: 0,
			startedAt: now,
			updatedAt: now
		};
		if (run.agent === 'claude') {
			run.sessionId = randomUUID();
			run.key = `claude:${run.sessionId}`;
		}
		this.runs.set(run.id, run);
		this.send(run.id, o.prompt);
		return run;
	}

	/** Attach to an existing session (started in a terminal) so it can receive messages. */
	attach(o: { agent: AgentKind; sessionId: string; cwd: string; title?: string }): AgentRun {
		const key = `${o.agent}:${o.sessionId}`;
		const existing = this.byKey(key);
		if (existing) return existing;
		const now = Date.now();
		const run: AgentRun = {
			id: randomBytes(3).toString('hex'),
			agent: o.agent,
			cwd: o.cwd || HOME,
			mode: 'edit',
			label: o.title ?? key,
			status: 'idle',
			turns: 0,
			sessionId: o.sessionId,
			key,
			attached: true,
			startedAt: now,
			updatedAt: now
		};
		this.runs.set(run.id, run);
		this.changed();
		return run;
	}

	send(id: string, text: string) {
		const run = this.runs.get(id);
		if (!run) throw new Error(`no run ${id}`);
		if (!text.trim()) throw new Error('empty message');
		const q = this.queues.get(id) ?? [];
		q.push(text);
		this.queues.set(id, q);
		this.pump(run);
		run.queued = this.queues.get(id)?.length ?? 0;
		this.changed();
	}

	private pump(run: AgentRun) {
		if (run.status === 'running') return;
		const q = this.queues.get(run.id);
		const text = q?.shift();
		if (text === undefined) return;
		if (this.active() >= MAX_ACTIVE) {
			q!.unshift(text);
			run.lastError = `waiting: ${MAX_ACTIVE} agents already running`;
			setTimeout(() => this.pump(run), 5000);
			return;
		}
		run.queued = q?.length ?? 0;
		const { bin, args } = command(run, text);
		run.status = 'running';
		run.lastError = undefined;
		run.updatedAt = Date.now();
		const child = spawn(bin, args, {
			cwd: run.cwd,
			env: { ...process.env, PATH, RHEA_AGENT: run.agent, RHEA_RUN: run.id, RHEA_PARENT: run.parent ?? '' },
			stdio: ['ignore', 'pipe', 'pipe']
		});
		this.procs.set(run.id, child);
		let buf = '';
		let errTail = '';
		child.stdout!.on('data', (d: Buffer) => {
			buf += d.toString('utf8');
			let i: number;
			while ((i = buf.indexOf('\n')) >= 0) {
				this.onLine(run, buf.slice(0, i));
				buf = buf.slice(i + 1);
			}
		});
		child.stderr!.on('data', (d: Buffer) => (errTail = (errTail + d.toString('utf8')).slice(-1500)));
		child.on('error', (e) => {
			run.status = 'error';
			run.lastError = e.message;
			this.procs.delete(run.id);
			this.changed();
		});
		child.on('close', (code) => {
			this.procs.delete(run.id);
			run.turns++;
			run.updatedAt = Date.now();
			if (code === 0 || run.status === 'stopped') run.status = run.status === 'stopped' ? 'stopped' : 'idle';
			else {
				run.status = 'error';
				run.lastError = errTail.trim().split('\n').slice(-4).join('\n') || `exit ${code}`;
			}
			this.changed();
			if (run.status === 'idle') this.pump(run);
		});
		this.changed();
	}

	private onLine(run: AgentRun, line: string) {
		if (!line.startsWith('{')) return;
		let j: any;
		try {
			j = JSON.parse(line);
		} catch {
			return;
		}
		const id = j.thread_id ?? j.conversation_id ?? j.session_id ?? j.step_update?.conversation_id;
		if (typeof id === 'string' && !run.sessionId) {
			run.sessionId = id;
			run.key = `${run.agent}:${id}`;
			this.changed();
		}
		if (j.type === 'result' && j.is_error) run.lastError = String(j.result ?? 'error').slice(0, 500);
		const denied = j.denied_actions ?? j.permission_denials;
		if (Array.isArray(denied) && denied.length) run.lastError = `denied: ${denied.map((d: any) => d.display_name ?? d.tool_name ?? d.action).join(', ')}`;
	}

	stop(id: string) {
		const run = this.runs.get(id);
		if (!run) throw new Error(`no run ${id}`);
		this.queues.delete(id);
		run.queued = 0;
		const p = this.procs.get(id);
		if (p) {
			run.status = 'stopped';
			p.kill('SIGINT');
			setTimeout(() => p.exitCode === null && p.kill('SIGKILL'), 4000);
		}
		this.changed();
	}
}

const g = globalThis as unknown as { __rheaRunner?: Runner };
export const runner = (g.__rheaRunner ??= new Runner());
