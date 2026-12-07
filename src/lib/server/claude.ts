import type { ChatEvent, ImgRef } from '#lib/types.ts';
import { blobRef, cleanUserText, clip, fileRef, isImagePath, summarizeInput } from './util';

export interface ClaudeMeta {
	title?: string;
	cwd?: string;
	model?: string;
	firstPrompt?: string;
}

type Block = Record<string, any>;

function imagesFrom(blocks: Block[], label: string): ImgRef[] {
	const out: ImgRef[] = [];
	for (const b of blocks) {
		if (b?.type === 'image' && b.source?.type === 'base64' && b.source.data) {
			out.push(blobRef(b.source.data, b.source.media_type ?? 'image/png', label));
		}
	}
	return out;
}

function textOf(content: unknown): string {
	if (typeof content === 'string') return content;
	if (Array.isArray(content))
		return content
			.filter((b) => b?.type === 'text')
			.map((b) => b.text)
			.join('\n');
	return '';
}

/** Parse one Claude Code transcript line into zero or more chat events. */
export function parseClaudeLine(line: string, meta: ClaudeMeta): ChatEvent[] {
	let r: Record<string, any>;
	try {
		r = JSON.parse(line);
	} catch {
		return [];
	}
	if (r.type === 'ai-title' && r.aiTitle) meta.title = r.aiTitle;
	if (r.type === 'summary' && r.summary && !meta.title) meta.title = r.summary;
	if (r.cwd) meta.cwd = r.cwd;
	if (r.type !== 'user' && r.type !== 'assistant') return [];
	if (r.isMeta) return [];

	const ts: string = r.timestamp ?? '';
	const base = r.uuid ?? `${ts}-${Math.random()}`;
	const msg = r.message ?? {};
	if (r.type === 'assistant' && msg.model && msg.model !== '<synthetic>') meta.model = msg.model;
	const content: Block[] = typeof msg.content === 'string' ? [{ type: 'text', text: msg.content }] : (msg.content ?? []);
	const events: ChatEvent[] = [];

	content.forEach((b, i) => {
		const id = `${base}:${i}`;
		if (r.type === 'user') {
			if (b.type === 'text') {
				const text = cleanUserText(b.text ?? '');
				if (text) {
					events.push({ id, ts, kind: 'user', text });
					if (!meta.firstPrompt) meta.firstPrompt = text.slice(0, 120);
				}
			} else if (b.type === 'image') {
				events.push({ id, ts, kind: 'user', text: '', images: imagesFrom([b], 'pasted image') });
			} else if (b.type === 'tool_result') {
				const inner: Block[] = Array.isArray(b.content) ? b.content : [];
				const images = imagesFrom(inner, 'tool result');
				events.push({
					id,
					ts,
					kind: 'result',
					text: clip(textOf(b.content), 3000),
					error: !!b.is_error,
					images: images.length ? images : undefined
				});
			}
		} else {
			if (b.type === 'text' && b.text?.trim()) events.push({ id, ts, kind: 'assistant', text: b.text });
			else if (b.type === 'thinking' && b.thinking?.trim())
				events.push({ id, ts, kind: 'thinking', text: b.thinking });
			else if (b.type === 'tool_use') {
				const input = b.input ?? {};
				const p = input.file_path ?? input.path;
				const images = typeof p === 'string' && isImagePath(p) ? [fileRef(p)] : undefined;
				events.push({ id, ts, kind: 'tool', tool: b.name, text: summarizeInput(input), images });
			}
		}
	});
	return events;
}
