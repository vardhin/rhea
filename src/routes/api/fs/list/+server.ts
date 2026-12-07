import { error, json } from '@sveltejs/kit';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { isBlocked, safePath } from '#lib/server/fs.ts';
import { HOME } from '#lib/server/util.ts';
import type { FsEntry } from '#lib/types.ts';

const SKIP = new Set(['node_modules', '.git', '__pycache__', '.venv', '.svelte-kit', '.cache', '.mypy_cache', '.pytest_cache']);

export const GET = ({ url }) => {
	const dir = safePath(url.searchParams.get('path') ?? HOME);
	if (!dir) error(403, 'not allowed');
	const hidden = url.searchParams.get('hidden') === '1';
	let names: string[];
	try {
		names = readdirSync(dir);
	} catch {
		error(404, 'cannot read directory');
	}
	const entries: FsEntry[] = [];
	for (const name of names) {
		if (!hidden && (name.startsWith('.') || SKIP.has(name))) continue;
		const path = join(dir, name);
		try {
			const st = statSync(path);
			entries.push({ name, path, dir: st.isDirectory(), size: st.size, mtime: st.mtimeMs, blocked: isBlocked(path) || undefined });
		} catch {
			/* broken link */
		}
	}
	entries.sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name, undefined, { numeric: true }) : a.dir ? -1 : 1));
	return json({ path: dir, parent: dir === HOME ? null : join(dir, '..'), entries });
};
