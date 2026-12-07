import { error, json } from '@sveltejs/kit';
import { KINDS, memory, projectForCwd } from '#lib/server/memory.ts';
import type { MemKind } from '#lib/types.ts';

/** GET: list notes (?project&kind&all&limit). POST: add a note. */
export const GET = ({ url }) => {
	const q = url.searchParams;
	return json({
		notes: memory.list({
			project: q.get('project') ?? undefined,
			kind: q.get('kind') ?? undefined,
			all: q.get('all') === '1',
			limit: Number(q.get('limit') ?? 50)
		})
	});
};

export const POST = async ({ request }) => {
	const b = await request.json().catch(() => null);
	if (!b || typeof b.title !== 'string' || !b.title.trim()) error(400, 'title required');
	const kind = (b.kind ?? 'fact') as MemKind;
	if (!KINDS.includes(kind)) error(400, `kind must be one of ${KINDS.join(', ')}`);
	if (b.supersedes && !memory.notes.has(b.supersedes)) error(404, `no note ${b.supersedes}`);
	const project = b.project || (b.cwd ? projectForCwd(b.cwd) : 'global');
	const note = memory.add({
		title: b.title,
		body: String(b.body ?? ''),
		project,
		kind,
		agent: String(b.agent ?? 'unknown').slice(0, 40),
		tags: Array.isArray(b.tags) ? b.tags.map(String) : [],
		paths: Array.isArray(b.paths) ? b.paths.map(String) : [],
		supersedes: b.supersedes
	});
	return json(note);
};
