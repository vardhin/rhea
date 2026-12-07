import { json } from '@sveltejs/kit';
import { hub } from '#lib/server/hub.ts';
import { runner } from '#lib/server/runner.ts';

export const GET = () => json({ sessions: hub.list(), usage: hub.usage, shows: hub.shows, runs: runner.list() });
