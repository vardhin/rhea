import type { Handle } from '@sveltejs/kit/hooks';
import '#lib/server/hub.ts'; // start watchers, usage polling and memory at server boot

const OK_HOSTS = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/;

/** Local-only: refuse requests whose Host isn't loopback (blocks DNS-rebinding). */
export const handle: Handle = async ({ event, resolve }) => {
	const host = event.request.headers.get('host') ?? '';
	if (!OK_HOSTS.test(host)) return new Response('forbidden', { status: 403 });
	// Block cross-site requests from web pages (e.g. a site POSTing to /api/show).
	const origin = event.request.headers.get('origin');
	if (origin && !OK_HOSTS.test(origin.replace(/^https?:\/\//, ''))) return new Response('forbidden', { status: 403 });
	return resolve(event);
};
