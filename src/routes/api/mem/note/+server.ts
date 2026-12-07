import { error, json } from '@sveltejs/kit';
import { memory } from '#lib/server/memory.ts';

export const GET = ({ url }) => {
	const n = memory.notes.get(url.searchParams.get('id') ?? '');
	if (!n) error(404, 'no such note');
	return json(n);
};
