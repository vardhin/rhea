import { error, json } from '@sveltejs/kit';
import { randomUUID } from 'node:crypto';
import { hub } from '#lib/server/hub.ts';
import { safePath } from '#lib/server/fs.ts';

/** POST {path|url, label?, from?} — put a file (image, markdown, code, pdf…) or web URL on the preview pane. */
export const POST = async ({ request }) => {
	const body = await request.json().catch(() => ({}));
	let item: { path?: string; url?: string; label: string };
	if (typeof body.path === 'string') {
		const p = safePath(body.path);
		if (!p) error(403, 'path not allowed (outside home, missing, or a secret)');
		item = { path: p, label: body.label || p.split('/').pop() };
	} else if (typeof body.url === 'string' && /^https?:\/\//.test(body.url)) {
		item = { url: body.url, label: body.label || body.url };
	} else error(400, 'need path or url');
	const full = { id: randomUUID(), ts: Date.now(), ...item, from: typeof body.from === 'string' ? body.from : undefined };
	hub.show(full);
	return json(full);
};
