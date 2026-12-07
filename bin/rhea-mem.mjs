#!/usr/bin/env node
// rhea mem — shared memory for every coding agent on this laptop. Talks to the local Rhea server.
import { readFileSync } from 'node:fs';

const URL_BASE = `http://127.0.0.1:${process.env.RHEA_PORT ?? 7477}`;
const KINDS = ['status', 'decision', 'fact', 'gotcha', 'pointer', 'preference', 'todo', 'log'];

const HELP = `rhea mem — shared memory for all agents (Claude, Codex, Antigravity, …)

  rhea mem context [-p PROJECT]           briefing for this project (run at session start)
  rhea mem search "WORDS" [-p P] [-k KIND] [-n 10] [--all]
  rhea mem add -k KIND -t "TITLE" [BODY]  add a note (BODY as arg or stdin)
        [-p PROJECT] [--tags a,b] [--paths /abs/file,…] [--supersedes ID]
  rhea mem get ID                         full note
  rhea mem list [-p P] [-k KIND] [-n 20] [--all]
  rhea mem retire ID [--by NEW_ID]        mark outdated (never deletes)
  rhea mem projects                       projects with notes; shows the one for this folder

KIND: ${KINDS.join(' | ')}
  status     current state of a project (supersede the old one when it changes)
  decision   a choice made and why          gotcha   a trap / thing that broke
  fact       something true and useful      pointer  where a file/data/script lives
  preference how the user wants things done (use -p global)
  todo       open work item                 log      short summary of a session's work
PROJECT defaults to the current folder's project (nearest dir with .git / HANDOFF.md / .rhea-project…).
Agent is detected automatically (override with --agent or RHEA_AGENT).`;

// ---- args ----
const argv = process.argv.slice(2);
const cmd = argv.shift();
const flags = {};
const pos = [];
const ALIASES = { p: 'project', k: 'kind', t: 'title', n: 'limit', b: 'body' };
for (let i = 0; i < argv.length; i++) {
	const a = argv[i];
	if (a === '--all') flags.all = true;
	else if (a === '--json') flags.json = true;
	else if (/^--?[a-z-]+$/.test(a) && i + 1 < argv.length) {
		const k = a.replace(/^-+/, '');
		flags[ALIASES[k] ?? k] = argv[++i];
	} else pos.push(a);
}

function detectAgent() {
	if (flags.agent) return flags.agent;
	if (process.env.RHEA_AGENT) return process.env.RHEA_AGENT;
	// walk up the process tree looking for a known agent binary
	let pid = process.ppid;
	for (let depth = 0; depth < 12 && pid > 1; depth++) {
		try {
			// match executable names only (argv[0], or the script for node/bun), never free text in a shell command
			const args = readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0');
			const names = [args[0], args[1] ?? ''].map((a) => a.split('/').pop() ?? '');
			const hit = (re) => names.some((n) => re.test(n));
			if (hit(/^claude$/) || args.slice(0, 2).some((a) => a.includes('claude-code'))) return 'claude';
			if (hit(/^codex(\.js)?$/)) return 'codex';
			if (hit(/^(agy|antigravity)$/i)) return 'antigravity';
			if (hit(/^gemini$/)) return 'gemini';
			const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
			pid = Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]);
		} catch {
			break;
		}
	}
	return process.env.CLAUDECODE ? 'claude' : 'human';
}

async function api(path, init) {
	let r;
	try {
		r = await fetch(URL_BASE + path, init);
	} catch {
		console.error('rhea: server not reachable — run `rhea start`');
		process.exit(3);
	}
	if (!r.ok) {
		console.error(`rhea: ${r.status} ${await r.text()}`);
		process.exit(1);
	}
	return r;
}

const qs = (o) =>
	new URLSearchParams(Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== false && v !== ''))).toString();
const day = (s) => (s ?? '').slice(0, 10);
const line = (n) =>
	`${n.id}  [${n.kind}${n.status !== 'active' ? ' · ' + n.status : ''}] ${n.title}  (${n.project}, ${n.agent}, ${day(n.updated)})`;

async function readStdin() {
	if (process.stdin.isTTY) return '';
	const chunks = [];
	for await (const c of process.stdin) chunks.push(c);
	return Buffer.concat(chunks).toString('utf8');
}

const cwd = process.cwd();
const listOpts = () => ({ project: flags.project, kind: flags.kind, limit: flags.limit, all: flags.all ? '1' : undefined });
const show = (notes) => {
	if (flags.json) return console.log(JSON.stringify(notes, null, 1));
	if (!notes.length) return console.log('(no matching notes)');
	for (const n of notes) {
		console.log(line(n));
		const first = n.body.split('\n').find((l) => l.trim());
		if (first) console.log('    ' + first.slice(0, 220));
	}
};

switch (cmd) {
	case 'context': {
		const r = await api(`/api/mem/context?${qs({ project: flags.project, cwd })}`);
		console.log(await r.text());
		break;
	}
	case 'search': {
		const q = pos.join(' ');
		if (!q) {
			console.error('usage: rhea mem search "words"');
			process.exit(2);
		}
		// search defaults to all projects unless -p given; current project is ranked by the user via -p
		const r = await api(`/api/mem/search?${qs({ q, ...listOpts() })}`);
		show((await r.json()).notes);
		break;
	}
	case 'add': {
		const title = flags.title ?? '';
		const body = flags.body ?? (pos.join(' ') || (await readStdin()));
		if (!title) {
			console.error('usage: rhea mem add -k KIND -t "TITLE" [BODY]');
			process.exit(2);
		}
		const kind = flags.kind ?? 'fact';
		if (!KINDS.includes(kind)) {
			console.error(`kind must be one of: ${KINDS.join(', ')}`);
			process.exit(2);
		}
		const split = (s) => (s ? String(s).split(',').map((x) => x.trim()).filter(Boolean) : []);
		const r = await api('/api/mem', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				title,
				body,
				kind,
				project: flags.project,
				cwd,
				agent: detectAgent(),
				tags: split(flags.tags),
				paths: split(flags.paths),
				supersedes: flags.supersedes
			})
		});
		const n = await r.json();
		console.log(`saved ${n.id} → ${n.project}${n.supersedes ? ` (supersedes ${n.supersedes})` : ''}`);
		break;
	}
	case 'get': {
		const r = await api(`/api/mem/note?${qs({ id: pos[0] })}`);
		const n = await r.json();
		if (flags.json) console.log(JSON.stringify(n, null, 1));
		else {
			console.log(line(n));
			if (n.tags.length) console.log(`tags: ${n.tags.join(', ')}`);
			if (n.paths.length) console.log(`paths: ${n.paths.join(', ')}`);
			if (n.supersedes) console.log(`supersedes: ${n.supersedes}`);
			if (n.superseded_by) console.log(`superseded by: ${n.superseded_by}`);
			console.log(`file: ${n.file}\n\n${n.body}`);
		}
		break;
	}
	case 'list': {
		const r = await api(`/api/mem?${qs({ ...listOpts(), limit: flags.limit ?? 20 })}`);
		show((await r.json()).notes);
		break;
	}
	case 'retire': {
		const r = await api('/api/mem/retire', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ id: pos[0], by: flags.by, agent: detectAgent() })
		});
		const n = await r.json();
		console.log(`${n.id} → ${n.status}`);
		break;
	}
	case 'projects': {
		const r = await api(`/api/mem/projects?${qs({ cwd })}`);
		const j = await r.json();
		console.log(`this folder → project "${j.current}"\n`);
		for (const p of j.projects) console.log(`${p.project.padEnd(30)} ${String(p.notes).padStart(4)} notes   last ${day(p.updated)}`);
		break;
	}
	case 'hook-context': {
		// Claude Code SessionStart hook: stdin is hook JSON with cwd; stdout becomes context
		let hookCwd = cwd;
		try {
			hookCwd = JSON.parse(await readStdin()).cwd ?? cwd;
		} catch {
			/* no stdin */
		}
		try {
			const r = await fetch(`${URL_BASE}/api/mem/context?${qs({ cwd: hookCwd })}`);
			if (r.ok) console.log(await r.text());
		} catch {
			/* server down: stay silent, never block the session */
		}
		break;
	}
	default:
		console.log(HELP);
}
