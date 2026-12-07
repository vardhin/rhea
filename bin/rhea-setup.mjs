#!/usr/bin/env node
// rhea setup: write the shared agent instructions into each agent's global instruction file,
// enable Claude usage (status line) and the Claude SessionStart memory hook. Idempotent.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';

const HOME = homedir();
const DIR = dirname(dirname(new URL(import.meta.url).pathname));
const BEGIN = '<!-- rhea:begin — managed by `rhea setup`; edit bin/agent-instructions.md in the rhea repo instead -->';
const END = '<!-- rhea:end -->';
const block = `${BEGIN}\n${readFileSync(join(DIR, 'bin/agent-instructions.md'), 'utf8').trim()}\n${END}`;

function upsert(file) {
	mkdirSync(dirname(file), { recursive: true });
	const old = existsSync(file) ? readFileSync(file, 'utf8') : '';
	const re = /<!-- rhea:begin[\s\S]*?<!-- rhea:end -->/;
	const next = re.test(old) ? old.replace(re, block) : (old.trim() ? old.trimEnd() + '\n\n' : '') + block + '\n';
	if (next === old) return console.log(`  unchanged  ${file}`);
	if (old) copyFileSync(file, file + '.rhea-backup');
	writeFileSync(file, next);
	console.log(`  ${old ? 'updated' : 'created'}    ${file}`);
}

console.log('agent instructions:');
for (const f of [join(HOME, '.claude/CLAUDE.md'), join(HOME, '.codex/AGENTS.md'), join(HOME, '.gemini/GEMINI.md')]) upsert(f);

// Claude Code settings: status line (usage) + SessionStart hook (memory context)
const sfile = join(HOME, '.claude/settings.json');
const s = existsSync(sfile) ? JSON.parse(readFileSync(sfile, 'utf8')) : {};
const before = JSON.stringify(s);
const statusCmd = join(DIR, 'bin/claude-statusline.sh');
if (!s.statusLine) s.statusLine = { type: 'command', command: statusCmd };
else if (!String(s.statusLine.command ?? '').includes('claude-statusline.sh'))
	console.log(`  note: Claude already has a statusLine; to feed Rhea, pipe its input through ${statusCmd}`);
const hookCmd = `${join(DIR, 'bin/rhea')} mem hook-context`;
s.hooks ??= {};
s.hooks.SessionStart ??= [];
const has = s.hooks.SessionStart.some((g) => (g.hooks ?? []).some((h) => String(h.command ?? '').includes('mem hook-context')));
if (!has) s.hooks.SessionStart.push({ hooks: [{ type: 'command', command: hookCmd, timeout: 10 }] });
if (JSON.stringify(s) !== before) {
	if (existsSync(sfile)) copyFileSync(sfile, sfile + '.rhea-backup');
	writeFileSync(sfile, JSON.stringify(s, null, 2) + '\n');
	console.log(`claude settings: status line + SessionStart memory hook → ${sfile}`);
} else console.log('claude settings: already set up');
