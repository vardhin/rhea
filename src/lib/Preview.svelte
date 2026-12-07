<script lang="ts">
	import { marked } from 'marked';
	import DOMPurify from 'dompurify';
	import hljs from 'highlight.js/lib/common';
	import Icon from './Icon.svelte';
	import { KIND_COLOR, ago, rhea, shortPath, type PreviewItem } from '#lib/state.svelte.ts';
	import type { MemNote } from '#lib/types.ts';

	const IMG = /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i;
	const MEDIA = /\.(pdf|mp4|webm|mp3|wav|ogg)$/i;
	const LANG: Record<string, string> = {
		py: 'python', ts: 'typescript', js: 'javascript', mjs: 'javascript', svelte: 'xml', html: 'xml', xml: 'xml',
		sh: 'bash', zsh: 'bash', bash: 'bash', json: 'json', jsonl: 'json', toml: 'ini', ini: 'ini', yml: 'yaml', yaml: 'yaml',
		css: 'css', rs: 'rust', go: 'go', c: 'c', h: 'c', cpp: 'cpp', java: 'java', tex: 'latex', bib: 'latex', sql: 'sql',
		r: 'r', jl: 'julia', diff: 'diff', md: 'markdown'
	};

	type View =
		| { t: 'img'; src: string }
		| { t: 'media'; src: string; ext: string }
		| { t: 'md'; html: string }
		| { t: 'code'; html: string; lines: number; lang: string }
		| { t: 'note'; note: MemNote; html: string }
		| { t: 'web'; url: string }
		| { t: 'msg'; text: string };

	let view = $state<View | null>(null);
	let meta = $state('');
	let zoom = $state(false);

	const md = (t: string) => DOMPurify.sanitize(marked.parse(t, { async: false, breaks: false, gfm: true }) as string);

	async function render(it: PreviewItem | null) {
		view = null;
		meta = '';
		zoom = false;
		if (!it) return;
		if (it.text != null) return void (view = { t: 'md', html: md(it.text) });
		if (it.src) return void (view = { t: 'img', src: it.src });
		if (it.noteId) {
			const r = await fetch(`/api/mem/note?id=${encodeURIComponent(it.noteId)}`);
			if (!r.ok) return void (view = { t: 'msg', text: 'Note not found.' });
			const note: MemNote = await r.json();
			return void (view = { t: 'note', note, html: md(note.body) });
		}
		if (it.url) return void (view = IMG.test(it.url) ? { t: 'img', src: it.url } : { t: 'web', url: it.url });
		if (!it.path) return;
		const p = it.path;
		const ext = p.split('.').pop()!.toLowerCase();
		if (IMG.test(p)) return void (view = { t: 'img', src: `/api/file?path=${encodeURIComponent(p)}` });
		if (MEDIA.test(p)) return void (view = { t: 'media', src: `/api/fs/raw?path=${encodeURIComponent(p)}`, ext });
		const r = await fetch(`/api/fs/read?path=${encodeURIComponent(p)}`);
		if (!r.ok) return void (view = { t: 'msg', text: r.status === 403 ? 'This file is not shown (outside home or looks like a secret).' : 'Cannot open file.' });
		const j = await r.json();
		meta = `${(j.size / 1024).toFixed(1)} KB${j.mtime ? ` · modified ${ago(j.mtime, Date.now())} ago` : ''}${j.truncated ? ' · truncated' : ''}`;
		if (j.binary) return void (view = { t: 'msg', text: 'Binary file — no preview.' });
		if (ext === 'md' || ext === 'markdown') return void (view = { t: 'md', html: md(j.text) });
		const lang = LANG[ext];
		let html: string;
		try {
			html = lang ? hljs.highlight(j.text, { language: lang, ignoreIllegals: true }).value : hljs.highlightAuto(j.text.slice(0, 200_000)).value;
		} catch {
			html = j.text.replace(/[&<>]/g, (c: string) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
		}
		view = { t: 'code', html, lines: j.text.split('\n').length, lang: lang ?? 'text' };
	}

	$effect(() => {
		render(rhea.current);
	});

	// resize handle
	function drag(e: PointerEvent) {
		const startX = e.clientX;
		const startW = rhea.previewWidth;
		const move = (ev: PointerEvent) => {
			rhea.previewWidth = Math.min(Math.max(300, startW + (startX - ev.clientX)), window.innerWidth * 0.7);
		};
		const up = () => {
			window.removeEventListener('pointermove', move);
			window.removeEventListener('pointerup', up);
			rhea.saveUi();
		};
		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', up);
	}

	const it = $derived(rhea.current);
	const close = () => {
		rhea.previewOpen = false;
		rhea.saveUi();
	};
	const copyPath = () => it?.path && navigator.clipboard.writeText(it.path);
</script>

<aside class="preview">
	<div class="handle" onpointerdown={drag} role="separator" aria-orientation="vertical"></div>
	<header>
		<Icon name="preview" size={15} />
		<div class="ttl">
			<div class="label" title={it?.path ?? it?.url ?? it?.label}>{it?.label ?? 'Preview'}</div>
			{#if it}
				<div class="sub">
					{#if it.path}{shortPath(it.path)}{:else if it.url}{it.url}{:else if it.from}from {it.from}{/if}
					{#if meta} · {meta}{/if}
				</div>
			{/if}
		</div>
		{#if it?.path}<button title="copy path" onclick={copyPath}><Icon name="copy" size={14} /></button>{/if}
		{#if it?.url}<a href={it.url} target="_blank" rel="noreferrer" title="open in browser"><Icon name="ext" size={14} /></a>{/if}
		<button title="hide preview" onclick={close}><Icon name="close" size={14} /></button>
	</header>

	<div class="stage" class:checker={view?.t === 'img'} class:zoom>
		{#if !it}
			<div class="empty">
				<div class="big"><Icon name="preview" size={30} /></div>
				<p>Click an image in a chat, a file in <b>Files</b> or a note in <b>Memory</b>.</p>
				<p>Agents (or you) can push anything here:</p>
				<code>rhea show plot.png "label"</code>
			</div>
		{:else if !view}
			<div class="empty">loading…</div>
		{:else if view.t === 'img'}
			<button class="imgbtn" onclick={() => (zoom = !zoom)} title="click: fit / actual size">
				<img src={view.src} alt={it.label} />
			</button>
		{:else if view.t === 'media'}
			{#if view.ext === 'pdf'}
				<iframe src={view.src} title={it.label}></iframe>
			{:else if ['mp4', 'webm'].includes(view.ext)}
				<!-- svelte-ignore a11y_media_has_caption -->
				<video src={view.src} controls></video>
			{:else}
				<audio src={view.src} controls></audio>
			{/if}
		{:else if view.t === 'md'}
			<article class="doc md">{@html view.html}</article>
		{:else if view.t === 'code'}
			<pre class="code"><code class="hljs">{@html view.html}</code></pre>
		{:else if view.t === 'note'}
			{@const note = view.note}
			<article class="doc">
				<div class="nhead">
					<span class="k" style:--k={KIND_COLOR[view.note.kind]}>{view.note.kind}</span>
					{#if view.note.status !== 'active'}<span class="st">{view.note.status}</span>{/if}
				</div>
				<h1>{view.note.title}</h1>
				<div class="nmeta">
					{view.note.project} · by {view.note.agent} · {new Date(view.note.updated).toLocaleString()}
				</div>
				<div class="md">{@html view.html}</div>
				{#if view.note.paths.length}
					<div class="paths">
						{#each view.note.paths as p (p)}<button onclick={() => rhea.openFile(p, 'memory')}>{shortPath(p)}</button>{/each}
					</div>
				{/if}
				{#if view.note.tags.length}<div class="tags">{#each view.note.tags as t (t)}<span>#{t}</span>{/each}</div>{/if}
				{#if view.note.superseded_by}
					<button class="link" onclick={() => rhea.openNote(note.superseded_by!, 'newer note')}>→ superseded by newer note</button>
				{/if}
				{#if view.note.supersedes}
					<button class="link" onclick={() => rhea.openNote(note.supersedes!, 'older note')}>← replaces an older note</button>
				{/if}
				<div class="id">{view.note.id}</div>
			</article>
		{:else if view.t === 'web'}
			<iframe src={view.url} title={it.label} sandbox="allow-scripts allow-popups"></iframe>
		{:else}
			<div class="empty">{view.text}</div>
		{/if}
	</div>

	{#if rhea.shows.length > 1}
		<div class="strip">
			{#each [...rhea.shows].reverse() as s (s.id)}
				<button class:sel={s.id === it?.id} onclick={() => (rhea.current = s)} title={s.label}>
					{#if s.src || (s.path && IMG.test(s.path))}
						<img src={s.src ?? `/api/file?path=${encodeURIComponent(s.path!)}`} alt={s.label} loading="lazy" />
					{:else}
						<span>{s.noteId ? '◆ ' : ''}{s.label}</span>
					{/if}
				</button>
			{/each}
		</div>
	{/if}
</aside>

<style>
	.preview {
		position: relative;
		display: flex;
		flex-direction: column;
		min-height: 0;
		min-width: 0;
		background: var(--panel);
		border-left: 1px solid var(--line);
	}
	.handle {
		position: absolute;
		left: -3px;
		top: 0;
		bottom: 0;
		width: 6px;
		cursor: col-resize;
		z-index: 2;
	}
	.handle:hover {
		background: color-mix(in srgb, var(--accent) 40%, transparent);
	}
	header {
		display: flex;
		align-items: center;
		gap: 9px;
		padding: 10px 12px;
		border-bottom: 1px solid var(--line);
		color: var(--muted);
		min-height: 52px;
	}
	.ttl {
		flex: 1;
		min-width: 0;
	}
	.label {
		color: var(--fg);
		font-weight: 600;
		font-size: 13px;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.sub {
		font-size: 10.5px;
		color: var(--dim);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		direction: rtl;
		text-align: left;
	}
	header button,
	header a {
		display: flex;
		padding: 5px;
		color: var(--muted);
		background: none;
		border: none;
		border-radius: 6px;
		cursor: pointer;
	}
	header button:hover,
	header a:hover {
		background: var(--hover);
		color: var(--fg);
	}
	.stage {
		flex: 1;
		min-height: 0;
		overflow: auto;
		display: flex;
		flex-direction: column;
	}
	.stage.checker {
		align-items: center;
		justify-content: center;
		background: repeating-conic-gradient(#14161b 0 25%, #191c22 0 50%) 0 0 / 18px 18px;
		padding: 14px;
	}
	.stage.checker.zoom {
		align-items: flex-start;
		justify-content: flex-start;
	}
	.imgbtn {
		display: contents;
	}
	.stage img {
		max-width: 100%;
		max-height: 100%;
		object-fit: contain;
		cursor: zoom-in;
		border-radius: 4px;
		box-shadow: 0 8px 30px rgba(0, 0, 0, 0.45);
	}
	.stage.zoom img {
		max-width: none;
		max-height: none;
		cursor: zoom-out;
	}
	iframe {
		flex: 1;
		border: none;
		width: 100%;
		background: #fff;
	}
	video,
	audio {
		width: 100%;
		margin: auto 0;
	}
	.empty {
		margin: auto;
		color: var(--dim);
		text-align: center;
		font-size: 12.5px;
		line-height: 1.7;
		max-width: 280px;
		padding: 20px;
	}
	.empty .big {
		color: var(--line);
		margin-bottom: 6px;
	}
	.empty p {
		margin: 0 0 4px;
	}
	.empty code {
		display: inline-block;
		margin-top: 8px;
		font-family: var(--mono);
		font-size: 11.5px;
		color: var(--muted);
		background: var(--bg);
		border: 1px solid var(--line);
		border-radius: 6px;
		padding: 4px 8px;
	}
	.doc {
		padding: 18px 22px 40px;
		font-size: 13.5px;
		line-height: 1.65;
		max-width: 780px;
	}
	.code {
		margin: 0;
		padding: 14px 16px 40px;
		font-family: var(--mono);
		font-size: 12px;
		line-height: 1.55;
		tab-size: 4;
		white-space: pre;
	}
	.code code {
		background: none;
		padding: 0;
	}
	.nhead {
		display: flex;
		gap: 8px;
		align-items: center;
	}
	.k {
		font-size: 10px;
		text-transform: uppercase;
		letter-spacing: 0.07em;
		color: var(--k);
		border: 1px solid color-mix(in srgb, var(--k) 45%, transparent);
		background: color-mix(in srgb, var(--k) 10%, transparent);
		border-radius: 5px;
		padding: 2px 8px;
	}
	.st {
		font-size: 10.5px;
		color: var(--warn);
	}
	h1 {
		font-size: 18px;
		line-height: 1.35;
		margin: 10px 0 4px;
	}
	.nmeta {
		font-size: 11.5px;
		color: var(--dim);
		margin-bottom: 14px;
	}
	.paths,
	.tags {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin-top: 14px;
	}
	.paths button {
		font-family: var(--mono);
		font-size: 11px;
		color: var(--accent);
		background: var(--bg);
		border: 1px solid var(--line);
		border-radius: 6px;
		padding: 3px 8px;
		cursor: pointer;
	}
	.tags span {
		font-size: 11px;
		color: var(--dim);
	}
	.link {
		display: block;
		margin-top: 12px;
		font: inherit;
		font-size: 12px;
		color: var(--accent);
		background: none;
		border: none;
		padding: 0;
		cursor: pointer;
	}
	.id {
		margin-top: 22px;
		font-family: var(--mono);
		font-size: 10.5px;
		color: var(--dim);
	}
	.strip {
		display: flex;
		gap: 6px;
		padding: 8px 10px;
		overflow-x: auto;
		border-top: 1px solid var(--line);
		background: var(--bg);
	}
	.strip button {
		flex: none;
		width: 76px;
		height: 50px;
		border-radius: 6px;
		overflow: hidden;
		border: 1px solid var(--line);
		background: var(--panel);
		color: var(--muted);
		cursor: pointer;
		padding: 0;
		font: inherit;
		font-size: 9.5px;
		line-height: 1.25;
	}
	.strip button span {
		display: -webkit-box;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		-webkit-box-orient: vertical;
		overflow: hidden;
		padding: 3px 5px;
		text-align: left;
		word-break: break-all;
	}
	.strip button.sel {
		border-color: var(--accent);
		box-shadow: 0 0 0 1px var(--accent);
	}
	.strip img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
</style>
