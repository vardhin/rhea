import { error } from '@sveltejs/kit';
import { readFile } from 'node:fs/promises';
import { safePath } from '#lib/server/fs.ts';

const MIME: Record<string, string> = { pdf: 'application/pdf', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg' };

/** Raw bytes for previewable media (pdf/video/audio) the browser renders itself. */
export const GET = async ({ url }) => {
	const p = safePath(url.searchParams.get('path'));
	if (!p) error(403, 'not allowed');
	const ext = p.split('.').pop()!.toLowerCase();
	if (!MIME[ext]) error(415, 'not a previewable media type');
	return new Response(new Uint8Array(await readFile(p)), { headers: { 'content-type': MIME[ext], 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:" } });
};
