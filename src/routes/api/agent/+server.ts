import { error, json } from '@sveltejs/kit';
import { runner } from '#lib/server/runner.ts';
import { HOME } from '#lib/server/util.ts';
import type { AgentKind, RunMode } from '#lib/types.ts';

const AGENTS: AgentKind[] = ['claude', 'codex', 'antigravity'];
const MODES: RunMode[] = ['plan', 'edit', 'auto'];

export const GET = () => json({ runs: runner.list() });

/** POST {agent, cwd, prompt, mode?, parent?, label?} — start a new agent conversation. */
export const POST = async ({ request }) => {
	const b = await request.json().catch(() => ({}));
	if (!AGENTS.includes(b.agent)) error(400, `agent must be one of ${AGENTS.join(', ')}`);
	if (b.mode && !MODES.includes(b.mode)) error(400, `mode must be one of ${MODES.join(', ')}`);
	if (typeof b.prompt !== 'string' || !b.prompt.trim()) error(400, 'prompt required');
	let cwd = typeof b.cwd === 'string' ? b.cwd.trim() : '';
	if (cwd === '~' || cwd.startsWith('~/')) cwd = HOME + cwd.slice(1);
	if (!cwd.startsWith('/')) cwd = HOME;
	if (!(cwd === HOME || cwd.startsWith(HOME + '/') || cwd.startsWith('/tmp/'))) error(403, 'folder must be under your home');
	try {
		// an orchestrator that is itself a Rhea run passes its run id; link to its session key
		const pr = b.parentRun ? runner.runs.get(String(b.parentRun)) : undefined;
		const parent = pr ? (pr.key ?? `run:${pr.id}`) : typeof b.parent === 'string' ? b.parent.slice(0, 200) : undefined;
		return json(runner.spawn({ agent: b.agent, cwd, prompt: b.prompt, mode: b.mode, parent, label: b.label }));
	} catch (e) {
		error(400, (e as Error).message);
	}
};
