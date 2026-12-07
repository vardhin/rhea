import { error, json } from '@sveltejs/kit';
import { hub } from '#lib/server/hub.ts';
import { runner } from '#lib/server/runner.ts';

/** GET ?id=<run id or session key> — status plus the agent's latest reply (for `rhea agent wait`). */
export const GET = ({ url }) => {
	const id = url.searchParams.get('id') ?? '';
	const run = runner.runs.get(id) ?? runner.byKey(id);
	if (!run) error(404, 'no such run');
	const events = run.key ? (hub.events(run.key) ?? []) : [];
	const last = [...events].reverse().find((e) => e.kind === 'assistant');
	return json({ run, reply: last?.text ?? null, replyAt: last?.ts ?? null });
};
