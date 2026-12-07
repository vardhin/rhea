import type { ChatEvent, ImgRef, UsageWindow } from '#lib/types.ts';
import { clip, dataUrlRef, fileRef, isImagePath, summarizeInput } from './util';

export interface CodexMeta {
	title?: string;
	cwd?: string;
	model?: string;
	firstPrompt?: string;
}

export interface CodexRateLimits {
	ts: number; // unix ms of the record
	plan?: string;
	limits: Record<string, UsageWindow[]>; // keyed by limit_id
}

/** Latest rate-limit snapshot seen in any Codex log (shared across sessions). */
export let codexRates: CodexRateLimits | null = null;

const HARNESS_PREFIXES = ['<environment_context', '<user_instructions', '# AGENTS.md', '<permissions', '<turn_aborted'];

function label(mins: number): string {
	if (mins === 300) return '5h';
	if (mins === 10080) return 'week';
	return mins % 1440 === 0 ? `${mins / 1440}d` : mins % 60 === 0 ? `${mins / 60}h` : `${mins}m`;
}

function recordRates(rl: any, ts: number) {
	if (!rl || typeof rl !== 'object') return;
	if (codexRates && codexRates.ts > ts) return;
	const windows: UsageWindow[] = [];
	for (const k of ['primary', 'secondary']) {
		const w = rl[k];
		if (w && typeof w.used_percent === 'number')
			windows.push({ label: label(w.window_minutes ?? 0), usedPercent: w.used_percent, resetsAt: w.resets_at });
	}
	if (!windows.length) return;
	const id = rl.limit_id ?? 'codex';
	const limits = codexRates && codexRates.ts > ts - 6 * 3600e3 ? { ...codexRates.limits } : {};
	limits[id] = windows;
	codexRates = { ts, plan: rl.plan_type ?? codexRates?.plan, limits };
}

function contentText(content: unknown): { text: string; images: ImgRef[] } {
	const images: ImgRef[] = [];
	if (typeof content === 'string') {
		// outputs are sometimes JSON-encoded block arrays
		try {
			const parsed = JSON.parse(content);
			if (Array.isArray(parsed)) return contentText(parsed);
		} catch {
			/* plain text */
		}
		return { text: content, images };
	}
	if (!Array.isArray(content)) return { text: '', images };
	const parts: string[] = [];
	for (const b of content) {
		if (typeof b?.text === 'string') parts.push(b.text);
		if (b?.type === 'input_image' && typeof b.image_url === 'string') {
			const ref = dataUrlRef(b.image_url, 'image');
			if (ref) images.push(ref);
			else if (isImagePath(b.image_url)) images.push(fileRef(b.image_url));
		}
	}
	return { text: parts.join('\n'), images };
}

export function parseCodexLine(line: string, meta: CodexMeta): ChatEvent[] {
	let r: Record<string, any>;
	try {
		r = JSON.parse(line);
	} catch {
		return [];
	}
	const p = r.payload ?? {};
	const ts: string = r.timestamp ?? '';
	const id = p.id ?? p.call_id ?? `${ts}-${Math.random()}`;

	if (r.type === 'session_meta') {
		meta.cwd = p.cwd;
		return [];
	}
	if (r.type === 'turn_context') {
		if (p.model) meta.model = p.model;
		return [];
	}
	if (r.type === 'event_msg') {
		if (p.type === 'token_count' && p.rate_limits) recordRates(p.rate_limits, Date.parse(ts) || Date.now());
		return [];
	}
	if (r.type !== 'response_item') return [];

	switch (p.type) {
		case 'message': {
			if (p.role !== 'user' && p.role !== 'assistant') return [];
			const { text, images } = contentText(p.content);
			if (p.role === 'user' && HARNESS_PREFIXES.some((x) => text.trimStart().startsWith(x))) return [];
			if (!text.trim() && !images.length) return [];
			if (p.role === 'user' && !meta.firstPrompt) meta.firstPrompt = text.slice(0, 120);
			return [{ id, ts, kind: p.role, text, images: images.length ? images : undefined }];
		}
		case 'reasoning': {
			const text = (p.summary ?? []).map((s: any) => s.text ?? '').join('\n').trim();
			return text ? [{ id, ts, kind: 'thinking', text }] : [];
		}
		case 'function_call':
		case 'custom_tool_call':
		case 'local_shell_call': {
			let input: unknown = p.input ?? p.arguments ?? p.action;
			if (typeof input === 'string') {
				try {
					input = JSON.parse(input);
				} catch {
					/* keep string */
				}
			}
			const path = (input as any)?.path;
			const images = typeof path === 'string' && isImagePath(path) ? [fileRef(path)] : undefined;
			// Codex's `exec` tool wraps shell commands in JS: tools.exec_command({cmd:"…"}) — show the commands
			if (typeof input === 'string') {
				const cmds = [...input.matchAll(/cmd:\s*"((?:[^"\\]|\\.)*)"/g)].map((m) => {
					try {
						return JSON.parse(`"${m[1]}"`) as string;
					} catch {
						return m[1];
					}
				});
				if (cmds.length) return [{ id, ts, kind: 'tool', tool: 'shell', text: clip(cmds.join('\n'), 1500), images }];
			}
			return [{ id, ts, kind: 'tool', tool: p.name ?? 'shell', text: summarizeInput(input), images }];
		}
		case 'function_call_output':
		case 'custom_tool_call_output':
		case 'local_shell_call_output': {
			const raw = typeof p.output === 'object' && p.output?.content ? p.output.content : p.output;
			const { text, images } = contentText(raw);
			return [{ id, ts, kind: 'result', text: clip(text, 3000), images: images.length ? images : undefined }];
		}
		default:
			return [];
	}
}
