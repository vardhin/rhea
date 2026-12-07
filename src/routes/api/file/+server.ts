import { error } from '@sveltejs/kit';
import { readFile } from 'node:fs/promises';
import { safePath } from '#lib/server/fs.ts';
import { isImagePath } from '#lib/server/util.ts';

const MIME: Record<string, string> = {
	png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
	bmp: 'image/bmp', svg: 'image/svg+xml', avif: 'image/avif'
};

/** Serves local image files only (by extension), under $HOME or /tmp, never secrets. */
export const GET = async ({ url }) => {
	const real = safePath(url.searchParams.get('path'));
	if (!real || !isImagePath(real)) error(403, 'not an allowed image');
	const ext = real.split('.').pop()!.toLowerCase();
	const headers: Record<string, string> = { 'content-type': MIME[ext] ?? 'application/octet-stream', 'cache-control': 'no-cache' };
	if (ext === 'svg') headers['content-security-policy'] = "default-src 'none'; style-src 'unsafe-inline'";
	return new Response(new Uint8Array(await readFile(real)), { headers });
};
