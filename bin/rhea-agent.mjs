#!/usr/bin/env node
// rhea agent — start and message Claude / Codex / Antigravity agents through Rhea (orchestration).
import { readFileSync } from 'node:fs';

const URL_BASE = `http://127.0.0.1:${process.env.RHEA_PORT ?? 7477}`;
const HELP = `rhea agent — orchestrate agents (each runs through its own official CLI)

  rhea agent spawn -a claude|codex|antigravity [-C DIR] [-m plan|edit|auto] [-l LABEL] "TASK"
        start a new agent in DIR (default: current folder); prints its run id
  rhea agent send ID "MESSAGE"       message a run id, or any session key (claude:<uuid>, codex:<uuid>, …)
  rhea agent wait ID [-t SECONDS]    wait until it finishes its turn, then print its last reply
  rhea agent ask -a AGENT [-C DIR] [-m MODE] "TASK"   spawn + wait in one step
  rhea agent list                    runs started via Rhea (status, parent, session)
  rhea agent stop ID                 stop a running turn

Modes: plan = read-only · edit = may edit files in DIR (default) · auto = the CLI's own auto-approval mode.
The agent you start is linked to you (the caller) on Rhea's agent map.`;

const argv = process.argv.slice(2);
const cmd = argv.shift();
const flags = {};
const pos = [];
const AL = { a: 'agent', C: 'cwd', m: 'mode', l: 'label', t: 'timeout' };
for (let i = 0; i < argv.length; i++) {
	const a = argv[i];
	if (a === '--json') flags.json = true;
	else if (/^--?[A-Za-z-]+$/.test(a) && i + 1 < argv.length) {
		const k = a.replace(/^-+/, '');
		flags[AL[k] ?? k] = argv[++i];
	} else pos.push(a);
}
const AGENT_ALIAS = { agy: 'antigravity', gemini: 'antigravity', ag: 'antigravity' };

async function api(path, body) {
	let r;
	try {
		r = await fetch(URL_BASE + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : undefined);
	} catch {
		console.error('rhea: server not reachable — run `rhea start`');
		process.exit(3);
	}
	if (!r.ok) {
		console.error(`rhea: ${(await r.text()).replace(/<[^>]+>/g, '').trim().slice(0, 300)}`);
		process.exit(1);
	}
	return r.json();
}

/** Who is calling? Used to draw orchestrator → worker edges. */
function caller() {
	if (process.env.RHEA_RUN) return { parentRun: process.env.RHEA_RUN };
	if (process.env.CLAUDE_CODE_SESSION_ID) return { parent: `claude:${process.env.CLAUDE_CODE_SESSION_ID}` };
	let pid = process.ppid;
	for (let d = 0; d < 12 && pid > 1; d++) {
		try {
			const args = readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0');
			const n = [args[0], args[1] ?? ''].map((a) => a.split('/').pop());
			if (n.some((x) => /^codex(\.js)?$/.test(x))) return { parent: `codex@${process.cwd()}` };
			if (n.some((x) => /^(agy|antigravity)$/.test(x))) return { parent: `antigravity@${process.cwd()}` };
			if (n.some((x) => x === 'claude')) return { parent: `claude@${process.cwd()}` };
			const st = readFileSync(`/proc/${pid}/stat`, 'utf8');
			pid = Number(st.slice(st.lastIndexOf(')') + 2).split(' ')[1]);
		} catch {
			break;
		}
	}
	return { parent: `human@${process.cwd()}` };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const show = (r) =>
	`${r.id}  ${r.agent.padEnd(11)} ${r.status.padEnd(8)} ${r.mode.padEnd(4)} turns:${r.turns}${r.queued ? ` +${r.queued} queued` : ''}  ${r.label}\n` +
	`        ${r.key ?? '(session id pending)'}${r.parent ? `  ← ${r.parent}` : ''}${r.lastError ? `\n        ! ${r.lastError.split('\n')[0]}` : ''}`;

async function wait(id, timeoutS) {
	const until = Date.now() + timeoutS * 1000;
	await sleep(1500);
	for (;;) {
		const j = await api(`/api/agent/run?id=${encodeURIComponent(id)}`);
		if (j.run.status !== 'running' && !j.run.queued) {
			if (flags.json) console.log(JSON.stringify(j));
			else {
				if (j.run.status === 'error') console.error(`rhea: ${j.run.agent} ended with an error: ${j.run.lastError ?? ''}`);
				console.log(j.reply ?? '(no reply text found)');
			}
			process.exit(j.run.status === 'error' ? 1 : 0);
		}
		if (Date.now() > until) {
			console.error(`rhea: still running after ${timeoutS}s (run ${id}); check again with rhea agent wait ${id}`);
			process.exit(4);
		}
		await sleep(3000);
	}
}

async function spawnRun() {
	const agent = AGENT_ALIAS[flags.agent] ?? flags.agent;
	const prompt = pos.join(' ');
	if (!agent || !prompt) {
		console.error('usage: rhea agent spawn -a claude|codex|antigravity [-C DIR] [-m plan|edit|auto] "TASK"');
		process.exit(2);
	}
	const cwd = flags.cwd ? (await import('node:path')).resolve(flags.cwd) : process.cwd();
	return api('/api/agent', { agent, cwd, prompt, mode: flags.mode, label: flags.label, ...caller() });
}

switch (cmd) {
	case 'spawn': {
		const r = await spawnRun();
		console.log(flags.json ? JSON.stringify(r) : `started ${r.id} (${r.agent}, ${r.mode}) — rhea agent wait ${r.id}`);
		break;
	}
	case 'ask': {
		const r = await spawnRun();
		console.error(`started ${r.id} (${r.agent}); waiting…`);
		await wait(r.id, Number(flags.timeout ?? 3600));
		break;
	}
	case 'send': {
		const [id, ...rest] = pos;
		if (!id || !rest.length) {
			console.error('usage: rhea agent send ID "MESSAGE"');
			process.exit(2);
		}
		const r = await api('/api/agent/send', { target: id, text: rest.join(' ') });
		console.log(`sent to ${r.id} (${r.agent})${r.queued ? ` — queued (${r.queued} ahead)` : ' — running'}`);
		break;
	}
	case 'wait':
		if (!pos[0]) process.exit(2);
		await wait(pos[0], Number(flags.timeout ?? 3600));
		break;
	case 'list': {
		const { runs } = await api('/api/agent');
		if (flags.json) console.log(JSON.stringify(runs, null, 1));
		else console.log(runs.length ? runs.slice(0, 30).map(show).join('\n') : '(no runs yet)');
		break;
	}
	case 'stop': {
		const r = await api('/api/agent/stop', { id: pos[0] });
		console.log(`stopping ${r.id}`);
		break;
	}
	default:
		console.log(HELP);
}
