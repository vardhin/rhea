import { error } from '@sveltejs/kit';
import { getBlob } from '#lib/server/util.ts';

export const GET = ({ params }) => {
	const b = getBlob(params.hash);
	if (!b) error(404, 'gone');
	return new Response(new Uint8Array(b.data), { headers: { 'content-type': b.mime, 'cache-control': 'max-age=86400' } });
};
