import { memory, projectForCwd } from '#lib/server/memory.ts';

export const GET = ({ url }) => {
	const cwd = url.searchParams.get('cwd');
	const project = url.searchParams.get('project') || (cwd ? projectForCwd(cwd) : 'global');
	return new Response(memory.context(project), { headers: { 'content-type': 'text/markdown; charset=utf-8', 'x-rhea-project': project } });
};
