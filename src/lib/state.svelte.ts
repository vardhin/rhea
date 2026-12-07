import type { AgentUsage, ChatEvent, SessionInfo, ShowItem, StreamMsg } from '#lib/types.ts';

const LS = {
	open: 'rhea.open',
	ui: 'rhea.ui'
};

export type Tab = 'agents' | 'files' | 'memory';
/** A preview item; `text` is client-only inline markdown (e.g. a memory briefing). */
export type PreviewItem = ShowItem & { text?: string };

class RheaState {
	sessions = $state<SessionInfo[]>([]);
	usage = $state<AgentUsage[]>([]);
	open = $state<string[]>([]);
	events = $state<Record<string, ChatEvent[]>>({});
	shows = $state<PreviewItem[]>([]);
	current = $state<PreviewItem | null>(null);
	connected = $state(false);
	now = $state(Date.now());

	// ui
	tab = $state<Tab>('agents');
	sideOpen = $state(true);
	previewOpen = $state(true);
	previewWidth = $state(460);
	maximized = $state<string | null>(null);
	paletteOpen = $state(false);
	memVersion = $state(0);

	async init() {
		try {
			const ui = JSON.parse(localStorage.getItem(LS.ui) ?? '{}');
			if (ui.tab) this.tab = ui.tab;
			if (typeof ui.previewWidth === 'number') this.previewWidth = ui.previewWidth;
			if (typeof ui.previewOpen === 'boolean') this.previewOpen = ui.previewOpen;
			if (typeof ui.sideOpen === 'boolean') this.sideOpen = ui.sideOpen;
		} catch {
			/* fresh */
		}
		const r = await fetch('/api/sessions').then((r) => r.json());
		this.sessions = r.sessions;
		this.usage = r.usage;
		this.shows = r.shows;
		this.current = r.shows.at(-1) ?? null;
		const saved: string[] = JSON.parse(localStorage.getItem(LS.open) ?? 'null') ?? [];
		const known = new Set(this.sessions.map((s) => s.key));
		const start = saved.filter((k) => known.has(k));
		if (!start.length) start.push(...this.sessions.filter((s) => s.live && !s.parent).slice(0, 4).map((s) => s.key));
		for (const k of start) await this.openPanel(k);
		this.connect();
		setInterval(() => (this.now = Date.now()), 1000);
	}

	saveUi() {
		localStorage.setItem(
			LS.ui,
			JSON.stringify({ tab: this.tab, previewWidth: this.previewWidth, previewOpen: this.previewOpen, sideOpen: this.sideOpen })
		);
	}

	connect() {
		const es = new EventSource('/api/stream');
		es.onopen = () => (this.connected = true);
		es.onerror = () => (this.connected = false);
		es.onmessage = (e) => {
			this.connected = true;
			this.handle(JSON.parse(e.data) as StreamMsg);
		};
	}

	handle(m: StreamMsg) {
		switch (m.type) {
			case 'sessions':
				this.sessions = m.sessions;
				break;
			case 'usage':
				this.usage = m.usage;
				break;
			case 'events':
				if (this.events[m.key]) {
					const seen = new Set(this.events[m.key].map((e) => e.id));
					this.events[m.key].push(...m.events.filter((e) => !seen.has(e.id)));
				}
				break;
			case 'show':
				this.pushPreview(m.item);
				break;
			case 'memory':
				this.memVersion++;
				break;
		}
	}

	// ---- panels ----
	async openPanel(key: string) {
		if (!this.open.includes(key)) this.open.push(key);
		this.persist();
		if (!this.events[key]) {
			const r = await fetch(`/api/session?key=${encodeURIComponent(key)}`);
			this.events[key] = r.ok ? (await r.json()).events : [];
		}
	}

	closePanel(key: string) {
		this.open = this.open.filter((k) => k !== key);
		delete this.events[key];
		if (this.maximized === key) this.maximized = null;
		this.persist();
	}

	toggle(key: string) {
		if (this.open.includes(key)) this.closePanel(key);
		else this.openPanel(key);
	}

	session(key: string) {
		return this.sessions.find((s) => s.key === key);
	}

	private persist() {
		localStorage.setItem(LS.open, JSON.stringify(this.open));
	}

	// ---- preview ----
	pushPreview(item: PreviewItem) {
		const same = (s: PreviewItem) =>
			(item.path && s.path === item.path) || (item.src && s.src === item.src) || (item.noteId && s.noteId === item.noteId);
		this.shows = this.shows.filter((s) => !same(s));
		this.shows.push(item);
		if (this.shows.length > 40) this.shows.shift();
		this.current = item;
		this.previewOpen = true;
	}

	preview(p: Omit<PreviewItem, 'id' | 'ts'>) {
		this.pushPreview({ id: crypto.randomUUID(), ts: Date.now(), ...p });
	}

	openFile(path: string, from?: string) {
		this.preview({ path, label: path.split('/').pop() ?? path, from });
	}

	openNote(id: string, title: string) {
		this.preview({ noteId: id, label: title, from: 'memory' });
	}
}

export const rhea = new RheaState();

export function ago(ms: number, now: number): string {
	const s = Math.max(0, Math.round((now - ms) / 1000));
	if (s < 60) return `${s}s`;
	if (s < 3600) return `${Math.floor(s / 60)}m`;
	if (s < 86400) return `${Math.floor(s / 3600)}h`;
	return `${Math.floor(s / 86400)}d`;
}

export function until(sec: number | undefined, now: number): string {
	if (!sec) return '';
	const s = Math.round(sec - now / 1000);
	if (s <= 0) return 'now';
	const d = Math.floor(s / 86400),
		h = Math.floor((s % 86400) / 3600),
		m = Math.floor((s % 3600) / 60);
	return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
}

export const shortPath = (p: string) => p.replace(/^\/home\/[^/]+/, '~');

export const AGENT_NAME = { claude: 'Claude', codex: 'Codex', antigravity: 'Antigravity' } as const;

export const KIND_COLOR: Record<string, string> = {
	status: '#c9a7ff',
	decision: '#7aa7ff',
	fact: '#9aa3b5',
	gotcha: '#f0626a',
	pointer: '#5fd0a0',
	preference: '#e8b04a',
	todo: '#e08a5f',
	log: '#6b7183'
};
