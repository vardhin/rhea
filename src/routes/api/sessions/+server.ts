import { json } from '@sveltejs/kit';
import { hub } from '#lib/server/hub.ts';

export const GET = () => json({ sessions: hub.list(), usage: hub.usage, shows: hub.shows });
