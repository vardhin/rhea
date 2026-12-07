import { error, json } from '@sveltejs/kit';
import { openSync, readSync, closeSync, statSync } from 'node:fs';
import { safePath } from '#lib/server/fs.ts';

const MAX = 1_500_000;

/** Text preview of a file (refuses binaries and secrets). */
export const GET = ({ url }) => {
	const p = safePath(url.searchParams.get('path'));
	if (!p) error(403, 'not allowed');
	const st = statSync(p);
	if (st.isDirectory()) error(400, 'is a directory');
	const len = Math.min(st.size, MAX);
	const buf = Buffer.alloc(len);
	const fd = openSync(p, 'r');
	try {
		readSync(fd, buf, 0, len, 0);
	} finally {
		closeSync(fd);
	}
	if (buf.subarray(0, 8000).includes(0)) return json({ path: p, size: st.size, binary: true, text: '' });
	return json({ path: p, size: st.size, mtime: st.mtimeMs, truncated: st.size > MAX, binary: false, text: buf.toString('utf8') });
};
