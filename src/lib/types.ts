export type AgentKind = 'claude' | 'codex' | 'antigravity';

export interface ImgRef {
	/** URL the browser can load (/api/file?path=… or /api/blob/<hash>) */
	src: string;
	label: string;
}

export type EventKind = 'user' | 'assistant' | 'thinking' | 'tool' | 'result' | 'system';

export interface ChatEvent {
	id: string;
	ts: string;
	kind: EventKind;
	text: string;
	tool?: string;
	error?: boolean;
	images?: ImgRef[];
}

export interface SessionInfo {
	key: string;
	agent: AgentKind;
	id: string;
	title: string;
	cwd: string;
	model?: string;
	parent?: string;
	mtime: number;
	live: boolean;
	events: number;
}

export interface UsageWindow {
	label: string;
	usedPercent: number;
	resetsAt?: number; // unix seconds
}

export interface AgentUsage {
	agent: AgentKind;
	status: 'ok' | 'missing' | 'not-installed';
	note?: string;
	plan?: string;
	updatedAt?: number; // unix ms
	windows: UsageWindow[];
}

export interface ShowItem {
	id: string;
	ts: number;
	label: string;
	/** a local file (image, markdown, code, pdf…) */
	path?: string;
	/** an in-memory image blob or http(s) image URL */
	src?: string;
	url?: string;
	/** a memory note to render */
	noteId?: string;
	from?: string;
}

export type StreamMsg =
	| { type: 'sessions'; sessions: SessionInfo[] }
	| { type: 'events'; key: string; events: ChatEvent[] }
	| { type: 'usage'; usage: AgentUsage[] }
	| { type: 'show'; item: ShowItem }
	| { type: 'memory' }
	| { type: 'runs'; runs: AgentRun[] };

export type MemKind = 'status' | 'decision' | 'fact' | 'gotcha' | 'pointer' | 'preference' | 'todo' | 'log';

export interface MemNote {
	id: string;
	title: string;
	body: string;
	project: string;
	kind: MemKind;
	status: 'active' | 'superseded' | 'stale';
	agent: string;
	created: string;
	updated: string;
	tags: string[];
	paths: string[];
	supersedes?: string;
	superseded_by?: string;
	file: string;
}

export interface FsEntry {
	name: string;
	path: string;
	dir: boolean;
	size: number;
	mtime: number;
	blocked?: boolean;
}

export type RunMode = 'plan' | 'edit' | 'auto';

/** An agent conversation driven by Rhea (started by Rhea, or an existing session it sends messages to). */
export interface AgentRun {
	id: string;
	agent: AgentKind;
	cwd: string;
	mode: RunMode;
	label: string;
	/** session key of the agent that started this one (orchestrator), if known */
	parent?: string;
	status: 'idle' | 'running' | 'error' | 'stopped';
	turns: number;
	queued?: number;
	sessionId?: string;
	key?: string;
	attached?: boolean;
	lastError?: string;
	startedAt: number;
	updatedAt: number;
}
