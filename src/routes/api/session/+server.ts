import { error, json } from '@sveltejs/kit';
import { hub } from '#lib/server/hub.ts';

export const GET = ({ url }) => {
	const events = hub.events(url.searchParams.get('key') ?? '');
	if (!events) error(404, 'no such session');
	return json({ events });
};
