import { error, json } from '@sveltejs/kit';
import { hub } from '#lib/server/hub.ts';
import { runner } from '#lib/server/runner.ts';

/** POST {target, text} — target is a run id or a session key (any Claude/Codex/Antigravity session). */
export const POST = async ({ request }) => {
	const b = await request.json().catch(() => ({}));
	const target = String(b.target ?? '');
	if (typeof b.text !== 'string' || !b.text.trim()) error(400, 'text required');
	let run = runner.runs.get(target) ?? runner.byKey(target);
	if (!run) {
		const s = hub.list().find((x) => x.key === target);
		if (!s) error(404, `no run or session ${target}`);
		if (s.parent) error(400, 'subagent transcripts cannot be resumed; message the parent session instead');
		run = runner.attach({ agent: s.agent, sessionId: s.id, cwd: s.cwd, title: s.title });
	}
	try {
		runner.send(run.id, b.text);
	} catch (e) {
		error(400, (e as Error).message);
	}
	return json(run);
};
