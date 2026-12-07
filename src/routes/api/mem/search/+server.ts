import { json } from '@sveltejs/kit';
import { memory } from '#lib/server/memory.ts';

export const GET = ({ url }) => {
	const q = url.searchParams;
	return json({
		notes: memory.search(q.get('q') ?? '', {
			project: q.get('project') ?? undefined,
			kind: q.get('kind') ?? undefined,
			all: q.get('all') === '1',
			limit: Number(q.get('limit') ?? 10)
		})
	});
};
