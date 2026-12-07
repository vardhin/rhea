import { json } from '@sveltejs/kit';
import { memory, projectForCwd } from '#lib/server/memory.ts';

export const GET = ({ url }) => {
	const cwd = url.searchParams.get('cwd');
	return json({ projects: memory.projects(), current: cwd ? projectForCwd(cwd) : undefined });
};
