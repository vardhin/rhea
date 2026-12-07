import { error, json } from '@sveltejs/kit';
import { memory } from '#lib/server/memory.ts';

/** POST {id, agent, by?} — mark a note superseded/stale (never deletes). */
export const POST = async ({ request }) => {
	const b = await request.json().catch(() => ({}));
	const n = memory.retire(String(b.id ?? ''), String(b.agent ?? 'unknown'), b.by);
	if (!n) error(404, 'no such note');
	return json(n);
};
