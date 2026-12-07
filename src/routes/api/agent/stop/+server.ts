import { error, json } from '@sveltejs/kit';
import { runner } from '#lib/server/runner.ts';

export const POST = async ({ request }) => {
	const b = await request.json().catch(() => ({}));
	const run = runner.runs.get(String(b.id)) ?? runner.byKey(String(b.id));
	if (!run) error(404, 'no such run');
	runner.stop(run.id);
	return json(run);
};
