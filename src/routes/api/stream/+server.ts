import { hub } from '#lib/server/hub.ts';
import type { StreamMsg } from '#lib/types.ts';

/** Server-sent events: live session list, new chat events, usage, show-panel pushes. */
export const GET = ({ request }) => {
	let unsub = () => {};
	let ping: ReturnType<typeof setInterval>;
	const stream = new ReadableStream({
		start(ctrl) {
			const enc = new TextEncoder();
			const send = (m: StreamMsg) => ctrl.enqueue(enc.encode(`data: ${JSON.stringify(m)}\n\n`));
			ctrl.enqueue(enc.encode(': hello\n\n'));
			unsub = hub.subscribe(send);
			ping = setInterval(() => ctrl.enqueue(enc.encode(': ping\n\n')), 20_000);
			request.signal.addEventListener('abort', () => {
				unsub();
				clearInterval(ping);
				try { ctrl.close(); } catch { /* already closed */ }
			});
		},
		cancel() {
			unsub();
			clearInterval(ping);
		}
	});
	return new Response(stream, {
		headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' }
	});
};
