<script lang="ts">
	import Icon from './Icon.svelte';
	import type { ChatEvent } from '#lib/types.ts';
	import { AGENT_NAME, ago, md, rhea, shortPath } from '#lib/state.svelte.ts';

	let { key }: { key: string } = $props();

	const s = $derived(rhea.session(key));
	const events = $derived(rhea.events[key] ?? []);
	let body: HTMLDivElement | undefined = $state();
	let stick = $state(true);
	let showThinking = $state(false);
	let showResults = $state(false);

	let limit = $state(150);
	const filtered = $derived(
		events.filter((e) => (e.kind !== 'thinking' || showThinking) && (e.kind !== 'result' || showResults || e.images?.length || e.error))
	);
	// render only the tail of long transcripts (big DOMs are what make the page slow)
	const visible = $derived(filtered.length > limit ? filtered.slice(-limit) : filtered);
	const hidden = $derived(filtered.length - visible.length);
	const time = (ts: string) => (ts ? new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '');
	const max = $derived(rhea.maximized === key);
	// latest activity line for the header while the agent works
	const lastTool = $derived.by(() => {
		for (let i = events.length - 1; i >= 0; i--) if (events[i].kind === 'tool') return events[i];
	});
	const run = $derived(rhea.runFor(key));
	const busy = $derived(run?.status === 'running');

	// composer
	let draft = $state('');
	let sending = $state(false);
	let sendErr = $state('');
	async function send() {
		const text = draft.trim();
		if (!text || sending) return;
		sending = true;
		sendErr = '';
		try {
			await rhea.send(key, text);
			draft = '';
			stick = true;
		} catch (e) {
			sendErr = (e as Error).message;
		} finally {
			sending = false;
		}
	}
	function composerKey(e: KeyboardEvent) {
		if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
			e.preventDefault();
			send();
		}
	}
	const stopRun = () => run && fetch('/api/agent/stop', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: run.id }) });

	function onScroll() {
		if (!body) return;
		stick = body.scrollHeight - body.scrollTop - body.clientHeight < 60;
	}
	$effect(() => {
		void visible.length;
		if (stick && body) requestAnimationFrame(() => body && (body.scrollTop = body.scrollHeight));
	});

	const firstLine = (e: ChatEvent) => e.text.split('\n')[0].slice(0, 200);
	// split a tool argument into text + clickable absolute paths
	const PATH_RE = /(\/(?:home|tmp)\/[^\s"'`:,;)]+)/g;
	const parts = (t: string) => t.split(PATH_RE).map((p, i) => ({ p, path: i % 2 === 1 }));

	// clicking a link/path inside rendered markdown
	function mdClick(e: MouseEvent) {
		const a = (e.target as HTMLElement).closest('a');
		if (!a) return;
		const href = a.getAttribute('href') ?? '';
		e.preventDefault();
		if (/^https?:\/\//.test(href)) window.open(href, '_blank', 'noreferrer');
		else if (href.startsWith('/')) rhea.openFile(decodeURI(href), s?.title);
		else if (s?.cwd && href && !href.startsWith('#')) rhea.openFile(`${s.cwd}/${decodeURI(href)}`.replace(/\/\.\//g, '/'), s?.title);
	}
</script>

<section class="panel" class:max data-agent={s?.agent}>
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<header ondblclick={() => (rhea.maximized = max ? null : key)}>
		<div class="avatar">{s ? AGENT_NAME[s.agent][0] : '?'}{#if s?.live}<i></i>{/if}</div>
		<div class="meta">
			<div class="title" title={s?.title}>{s?.title ?? key}</div>
			<div class="sub">
				{#if s?.live && lastTool}<span class="now">{lastTool.tool}</span> {firstLine(lastTool)}{:else}
					{s?.model ?? (s ? AGENT_NAME[s.agent] : '')}{#if s?.cwd} · {shortPath(s.cwd)}{/if}{#if s} · {ago(s.mtime, rhea.now)} ago{/if}
				{/if}
			</div>
		</div>
		<div class="tools">
			<button class="ic" class:on={showThinking} onclick={() => (showThinking = !showThinking)} title="show reasoning"><Icon name="think" size={14} /></button>
			<button class="ic" class:on={showResults} onclick={() => (showResults = !showResults)} title="show tool output"><Icon name="term" size={14} /></button>
			<button class="ic" onclick={() => (rhea.maximized = max ? null : key)} title={max ? 'restore' : 'maximize'}><Icon name={max ? 'min' : 'max'} size={14} /></button>
			<button class="ic x" onclick={() => rhea.closePanel(key)} title="close"><Icon name="close" size={14} /></button>
		</div>
	</header>

	<div class="body" bind:this={body} onscroll={onScroll}>
		{#if hidden > 0}
			<button class="earlier" onclick={() => (limit += 300)}>Show {Math.min(hidden, 300)} earlier ({hidden} hidden)</button>
		{/if}
		{#each visible as e (e.id)}
			<div class="ev {e.kind}" class:error={e.error}>
				{#if e.kind === 'user'}
					<div class="bubble">
						<div class="who">You · {time(e.ts)}</div>
						<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
						<div class="md" onclick={mdClick}>{@html md(e.text)}</div>
					</div>
				{:else if e.kind === 'assistant'}
					<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
					<div class="md" onclick={mdClick}>{@html md(e.text)}</div>
				{:else if e.kind === 'thinking'}
					<details class="think"><summary>Thinking</summary><div class="pre">{e.text}</div></details>
				{:else if e.kind === 'tool'}
					<div class="toolline">
						<span class="tname">{e.tool}</span>
						<span class="targ">
							{#each parts(firstLine(e)) as x, i (i)}{#if x.path}<button class="plink" onclick={() => rhea.openFile(x.p, s?.title)}>{shortPath(x.p)}</button>{:else}{x.p}{/if}{/each}
						</span>
					</div>
				{:else if e.kind === 'result'}
					{#if e.text}
						<details class="out"><summary>{e.error ? 'error' : 'output'} · {firstLine(e)}</summary><div class="pre">{e.text}</div></details>
					{/if}
				{/if}
				{#if e.images?.length}
					<div class="thumbs">
						{#each e.images as img (img.src)}
							<button class="thumb" onclick={() => rhea.preview({ src: img.src, label: img.label, from: s?.title })} title={img.label}>
								<img src={img.src} alt={img.label} loading="lazy" />
							</button>
						{/each}
					</div>
				{/if}
			</div>
		{/each}
		{#if !visible.length}<div class="empty">No messages yet.</div>{/if}
	</div>
	{#if !stick}
		<button class="jump" onclick={() => body && (body.scrollTop = body.scrollHeight)}>↓ Latest</button>
	{/if}

	{#if !s?.parent}
		<div class="composer" class:busy>
			{#if busy || run?.queued || run?.status === 'error' || sendErr || (s?.live && !run)}
				<div class="cstatus">
					{#if busy}<span class="spin"></span> working{#if run?.queued} · {run.queued} queued{/if}
						<button onclick={stopRun}>stop</button>
					{:else if run?.status === 'error'}<span class="err">⚠ {run.lastError?.split('\n')[0] ?? 'error'}</span>
					{:else if s?.live && !run}<span class="warn">Open in a terminal too: your message runs as a separate headless turn of this conversation.</span>
					{/if}
					{#if sendErr}<span class="err">{sendErr}</span>{/if}
				</div>
			{/if}
			<div class="cin">
				<textarea
					bind:value={draft}
					onkeydown={composerKey}
					rows="1"
					placeholder={busy ? 'Queue a message…' : `Message ${s ? AGENT_NAME[s.agent] : 'agent'}…  (Enter to send, Shift+Enter for newline)`}
				></textarea>
				<button class="send" onclick={send} disabled={!draft.trim() || sending} title="send"><Icon name="send" size={15} /></button>
			</div>
			{#if run}<div class="cmeta">mode: {run.mode}{run.parent ? ` · started by ${run.parent.split('@')[0].split(':')[0]}` : ''}</div>{/if}
		</div>
	{/if}
</section>

<style>
	.panel {
		position: relative;
		display: flex;
		flex-direction: column;
		min-height: 0;
		min-width: 0;
		background: var(--panel);
		border: 1px solid var(--line);
		border-radius: 12px;
		overflow: hidden;
		box-shadow: 0 1px 0 rgba(255, 255, 255, 0.02) inset;
	}
	.panel.max {
		grid-column: 1 / -1;
		grid-row: 1 / -1;
		z-index: 3;
	}
	header {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 9px 10px 9px 12px;
		border-bottom: 1px solid var(--line);
		background: linear-gradient(180deg, color-mix(in srgb, var(--agent) 7%, transparent), transparent);
		user-select: none;
	}
	.avatar {
		position: relative;
		flex: none;
		width: 26px;
		height: 26px;
		border-radius: 8px;
		display: grid;
		place-items: center;
		font-weight: 700;
		font-size: 12px;
		color: var(--agent);
		background: color-mix(in srgb, var(--agent) 16%, transparent);
		border: 1px solid color-mix(in srgb, var(--agent) 35%, transparent);
	}
	.avatar i {
		position: absolute;
		right: -3px;
		bottom: -3px;
		width: 9px;
		height: 9px;
		border-radius: 50%;
		background: #5fd0a0;
		border: 2px solid var(--panel);
		animation: blink 2s ease-in-out infinite;
		will-change: opacity;
	}
	@keyframes blink {
		50% {
			opacity: 0.35;
		}
	}
	.meta {
		flex: 1;
		min-width: 0;
	}
	.title {
		font-weight: 600;
		font-size: 13px;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.sub {
		font-size: 11px;
		color: var(--dim);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		font-variant-numeric: tabular-nums;
	}
	.now {
		color: var(--agent);
		font-family: var(--mono);
		font-size: 10.5px;
	}
	.tools {
		flex: none;
		display: flex;
		gap: 1px;
		align-items: center;
	}
	.tools button {
		font: inherit;
		font-size: 10.5px;
		color: var(--dim);
		background: none;
		border: 1px solid transparent;
		border-radius: 6px;
		padding: 2px 7px;
		cursor: pointer;
	}
	.tools button:hover {
		color: var(--fg);
		background: var(--hover);
	}
	.tools button.on {
		color: var(--fg);
		border-color: color-mix(in srgb, var(--agent) 50%, transparent);
		background: color-mix(in srgb, var(--agent) 10%, transparent);
	}
	.tools .ic {
		display: flex;
		padding: 4px;
	}
	.tools .x:hover {
		color: var(--crit);
	}
	.body {
		flex: 1;
		overflow-y: auto;
		overflow-x: hidden;
		overflow-wrap: anywhere;
		padding: 12px 14px 28px;
		font-size: 13px;
		line-height: 1.55;
	}
	.ev {
		margin: 0 0 8px;
		content-visibility: auto;
		contain-intrinsic-size: auto 48px;
	}
	.ev.user {
		margin: 18px 0 12px;
	}
	.bubble {
		background: var(--user);
		border: 1px solid color-mix(in srgb, var(--accent) 14%, var(--line));
		border-radius: 10px 10px 10px 3px;
		padding: 7px 11px;
	}
	.who {
		font-size: 10px;
		color: var(--dim);
		text-transform: uppercase;
		letter-spacing: 0.06em;
		margin-bottom: 1px;
	}
	.md :global(p) {
		margin: 0.3em 0;
	}
	.md :global(:is(h1, h2, h3, h4)) {
		font-size: 13.5px;
		margin: 0.8em 0 0.3em;
	}
	.md :global(ul),
	.md :global(ol) {
		padding-left: 1.3em;
		margin: 0.3em 0;
	}
	.md :global(pre) {
		background: var(--bg);
		border: 1px solid var(--line);
		padding: 9px 10px;
		border-radius: 8px;
		overflow-x: auto;
		font-size: 12px;
	}
	.md :global(code) {
		font-family: var(--mono);
		font-size: 0.9em;
		background: color-mix(in srgb, var(--fg) 7%, transparent);
		border-radius: 4px;
		padding: 0.05em 0.3em;
	}
	.md :global(pre code) {
		background: none;
		padding: 0;
	}
	.md :global(table) {
		border-collapse: collapse;
		font-size: 12px;
		display: block;
		overflow-x: auto;
	}
	.md :global(td),
	.md :global(th) {
		border: 1px solid var(--line);
		padding: 3px 7px;
	}
	.md :global(a) {
		color: var(--agent);
		text-decoration: none;
		border-bottom: 1px dotted;
	}
	.md :global(blockquote) {
		margin: 0.4em 0;
		padding-left: 10px;
		border-left: 2px solid var(--line);
		color: var(--muted);
	}
	.toolline {
		display: flex;
		gap: 8px;
		align-items: baseline;
		font-family: var(--mono);
		font-size: 11.5px;
		color: var(--muted);
		min-width: 0;
		padding: 2px 0 2px 8px;
		border-left: 2px solid color-mix(in srgb, var(--agent) 40%, transparent);
	}
	.tname {
		flex: none;
		color: var(--agent);
		font-weight: 500;
	}
	.targ {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.plink {
		font: inherit;
		color: var(--fg);
		background: none;
		border: none;
		padding: 0;
		cursor: pointer;
		border-bottom: 1px dotted var(--dim);
	}
	.plink:hover {
		color: var(--agent);
	}
	details {
		font-size: 11.5px;
		color: var(--dim);
	}
	details summary {
		cursor: pointer;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		font-family: var(--mono);
		list-style: none;
	}
	details summary::before {
		content: '▸ ';
	}
	details[open] summary::before {
		content: '▾ ';
	}
	.think summary {
		font-family: inherit;
		font-style: italic;
	}
	.error summary {
		color: var(--crit);
	}
	.pre {
		white-space: pre-wrap;
		word-break: break-word;
		font-family: var(--mono);
		font-size: 11.5px;
		max-height: 340px;
		overflow: auto;
		background: var(--bg);
		border: 1px solid var(--line);
		padding: 7px 9px;
		border-radius: 8px;
		margin-top: 4px;
		color: var(--muted);
	}
	.think .pre {
		font-family: inherit;
		font-style: italic;
	}
	.thumbs {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin-top: 5px;
	}
	.thumb {
		padding: 0;
		border-radius: 8px;
		overflow: hidden;
		width: 110px;
		height: 78px;
		background: var(--bg);
		border: 1px solid var(--line);
		cursor: zoom-in;
		transition: transform 0.12s, border-color 0.12s;
	}
	.thumb:hover {
		border-color: var(--agent);
		transform: translateY(-1px);
	}
	.thumb img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.empty {
		color: var(--dim);
		text-align: center;
		margin-top: 40px;
	}
	.earlier {
		display: block;
		margin: 0 auto 12px;
		font: inherit;
		font-size: 11px;
		color: var(--muted);
		background: var(--panel2);
		border: 1px solid var(--line);
		border-radius: 99px;
		padding: 3px 12px;
		cursor: pointer;
	}
	.composer {
		border-top: 1px solid var(--line);
		padding: 8px 10px 8px;
		background: var(--panel);
	}
	.cstatus {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 11px;
		color: var(--muted);
		margin-bottom: 6px;
	}
	.cstatus button {
		font: inherit;
		font-size: 10.5px;
		color: var(--crit);
		background: none;
		border: 1px solid color-mix(in srgb, var(--crit) 40%, transparent);
		border-radius: 5px;
		padding: 0 6px;
		cursor: pointer;
		margin-left: auto;
	}
	.err {
		color: var(--crit);
	}
	.warn {
		color: var(--warn);
	}
	.spin {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		border: 2px solid var(--agent);
		border-right-color: transparent;
		animation: rot 0.8s linear infinite;
	}
	@keyframes rot {
		to {
			transform: rotate(360deg);
		}
	}
	.cin {
		display: flex;
		align-items: flex-end;
		gap: 6px;
		background: var(--bg);
		border: 1px solid var(--line);
		border-radius: 10px;
		padding: 5px 5px 5px 10px;
	}
	.cin:focus-within {
		border-color: color-mix(in srgb, var(--agent) 55%, var(--line));
	}
	textarea {
		flex: 1;
		resize: none;
		font: inherit;
		font-size: 12.5px;
		line-height: 1.45;
		color: var(--fg);
		background: none;
		border: none;
		outline: none;
		max-height: 160px;
		field-sizing: content;
		padding: 3px 0;
	}
	.send {
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		border-radius: 8px;
		border: none;
		color: var(--bg);
		background: var(--agent);
		cursor: pointer;
	}
	.send:disabled {
		opacity: 0.3;
		cursor: default;
	}
	.cmeta {
		font-size: 10px;
		color: var(--dim);
		margin-top: 4px;
	}
	.jump {
		position: absolute;
		bottom: 86px;
		left: 50%;
		transform: translateX(-50%);
		font: inherit;
		font-size: 11.5px;
		color: var(--fg);
		background: var(--panel2);
		border: 1px solid var(--line);
		border-radius: 99px;
		padding: 4px 12px;
		cursor: pointer;
		box-shadow: 0 6px 20px rgba(0, 0, 0, 0.4);
	}
</style>
