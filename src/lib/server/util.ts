import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import type { ImgRef } from '#lib/types.ts';

export const HOME = homedir();
export const STATE_DIR = process.env.RHEA_STATE_DIR ?? `${HOME}/.local/state/rhea`;

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i;
export const isImagePath = (p: string) => IMAGE_EXT.test(p);

/** In-memory store for base64 images found inside transcripts. */
const blobs = new Map<string, { mime: string; data: Buffer }>();
const MAX_BLOBS = 400;

export function storeBlob(b64: string, mime: string): string {
	const hash = createHash('sha1').update(b64).digest('hex').slice(0, 20);
	if (!blobs.has(hash)) {
		blobs.set(hash, { mime, data: Buffer.from(b64, 'base64') });
		if (blobs.size > MAX_BLOBS) blobs.delete(blobs.keys().next().value!);
	}
	return hash;
}

export const getBlob = (hash: string) => blobs.get(hash);

export function blobRef(b64: string, mime: string, label: string): ImgRef {
	return { src: `/api/blob/${storeBlob(b64, mime)}`, label };
}

export function fileRef(path: string): ImgRef {
	return { src: `/api/file?path=${encodeURIComponent(path)}`, label: path.split('/').pop() ?? path };
}

export function dataUrlRef(url: string, label: string): ImgRef | null {
	const m = /^data:([^;]+);base64,(.*)$/s.exec(url);
	return m ? blobRef(m[2], m[1], label) : null;
}

/** Strip harness-injected blocks so the panel shows what a human would care about. */
export function cleanUserText(t: string): string {
	return t
		.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '')
		.replace(/<(local-command-stdout|command-message|command-args)>[\s\S]*?<\/\1>/g, '')
		.replace(/<command-name>([\s\S]*?)<\/command-name>/g, '$1')
		.trim();
}

export function clip(s: string, n = 4000): string {
	return s.length > n ? s.slice(0, n) + `\n… (${s.length - n} more chars)` : s;
}

/** One-line summary of a tool's input for the chat panel. */
export function summarizeInput(input: unknown): string {
	if (input == null) return '';
	if (typeof input === 'string') return clip(input, 1500);
	const o = input as Record<string, unknown>;
	for (const k of ['command', 'cmd', 'file_path', 'path', 'pattern', 'url', 'query', 'description', 'prompt']) {
		if (typeof o[k] === 'string') {
			const extra = k === 'command' && typeof o.description === 'string' ? `  # ${o.description}` : '';
			return clip(String(o[k]) + extra, 1500);
		}
	}
	return clip(JSON.stringify(o), 1500);
}
