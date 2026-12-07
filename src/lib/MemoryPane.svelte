<script lang="ts">
	import { KIND_COLOR, ago, rhea } from '#lib/state.svelte.ts';
	import type { MemNote } from '#lib/types.ts';

	const KINDS = ['status', 'todo', 'decision', 'gotcha', 'pointer', 'fact', 'preference', 'log'];
	let projects = $state<{ project: string; notes: number; updated: string }[]>([]);
	let project = $state('');
	let kind = $state('');
	let q = $state('');
	let all = $state(false);
	let notes = $state<MemNote[]>([]);
	let timer: ReturnType<typeof setTimeout>;

	async function loadProjects() {
		projects = (await fetch('/api/mem/projects').then((r) => r.json())).projects;
	}
	async function load() {
		const p = new URLSearchParams();
		if (project) p.set('project', project);
		if (kind) p.set('kind', kind);
		if (all) p.set('all', '1');
		p.set('limit', '200');
		const url = q.trim() ? `/api/mem/search?q=${encodeURIComponent(q)}&${p}` : `/api/mem?${p}`;
		notes = (await fetch(url).then((r) => r.json())).notes;
	}
	$effect(() => {
		void rhea.memVersion;
		loadProjects();
	});
	$effect(() => {
		void [project, kind, all, rhea.memVersion];
		void q;
		clearTimeout(timer);
		timer = setTimeout(load, 150);
	});

	async function briefing() {
		const p = project || 'global';
		const text = await fetch(`/api/mem/context?project=${encodeURIComponent(p)}`).then((r) => r.text());
		rhea.preview({ label: `briefing · ${p}`, text, from: 'memory' });
	}
</script>

<div class="pane">
	<div class="head">
		<h2>Memory <span class="count">{notes.length}</span></h2>
		<input class="search" placeholder="Search all notes…" bind:value={q} />
		<div class="row">
			<select bind:value={project}>
				<option value="">All projects</option>
				{#each projects as p (p.project)}
					<option value={p.project}>{p.project} ({p.notes})</option>
				{/each}
			</select>
			<button class="brief" onclick={briefing} title="what an agent sees at session start">briefing</button>
		</div>
		<div class="kinds">
			{#each KINDS as k (k)}
				<button class:on={kind === k} style:--k={KIND_COLOR[k]} onclick={() => (kind = kind === k ? '' : k)}>{k}</button>
			{/each}
			<label title="include superseded / stale notes"><input type="checkbox" bind:checked={all} /> history</label>
		</div>
	</div>
	<div class="list">
		{#each notes as n (n.id)}
			<button class="note" class:old={n.status !== 'active'} class:sel={rhea.current?.noteId === n.id} onclick={() => rhea.openNote(n.id, n.title)}>
				<span class="k" style:--k={KIND_COLOR[n.kind]}>{n.kind}</span>
				<span class="body">
					<span class="t">{n.title}</span>
					<span class="m">{n.project} · {n.agent} · {ago(Date.parse(n.updated), rhea.now)}{n.status !== 'active' ? ` · ${n.status}` : ''}</span>
				</span>
			</button>
		{:else}
			<div class="none">
				{q ? 'Nothing found.' : 'No notes yet. Agents add them with'}
				{#if !q}<code>rhea mem add</code>{/if}
			</div>
		{/each}
	</div>
</div>

<style>
	.count {
		font-weight: 500;
		color: var(--dim);
	}
	.row {
		display: flex;
		gap: 6px;
	}
	select {
		flex: 1;
		min-width: 0;
		font: inherit;
		font-size: 12px;
		color: var(--fg);
		background: var(--bg);
		border: 1px solid var(--line);
		border-radius: 8px;
		padding: 6px 8px;
		outline: none;
	}
	.brief {
		font: inherit;
		font-size: 11.5px;
		color: var(--fg);
		background: color-mix(in srgb, var(--accent) 18%, var(--panel2));
		border: 1px solid color-mix(in srgb, var(--accent) 40%, var(--line));
		border-radius: 8px;
		padding: 0 10px;
		cursor: pointer;
	}
	.kinds {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		align-items: center;
	}
	.kinds button {
		font: inherit;
		font-size: 10.5px;
		color: var(--muted);
		background: none;
		border: 1px solid var(--line);
		border-radius: 99px;
		padding: 1px 8px;
		cursor: pointer;
	}
	.kinds button.on {
		color: var(--bg);
		background: var(--k);
		border-color: var(--k);
	}
	.kinds label {
		font-size: 10.5px;
		color: var(--dim);
		display: flex;
		gap: 4px;
		align-items: center;
		margin-left: auto;
	}
	.kinds input {
		margin: 0;
		accent-color: var(--accent);
	}
	.note {
		display: flex;
		gap: 9px;
		align-items: flex-start;
		width: 100%;
		text-align: left;
		font: inherit;
		color: var(--fg);
		background: none;
		border: none;
		border-radius: 8px;
		padding: 7px 8px;
		cursor: pointer;
	}
	.note:hover {
		background: var(--hover);
	}
	.note.sel {
		background: color-mix(in srgb, var(--accent) 12%, var(--panel2));
	}
	.note.old {
		opacity: 0.5;
	}
	.k {
		flex: none;
		width: 64px;
		font-size: 9.5px;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--k);
		border: 1px solid color-mix(in srgb, var(--k) 45%, transparent);
		background: color-mix(in srgb, var(--k) 10%, transparent);
		border-radius: 5px;
		padding: 2px 0;
		text-align: center;
		margin-top: 1px;
	}
	.body {
		display: flex;
		flex-direction: column;
		min-width: 0;
		gap: 2px;
	}
	.t {
		font-size: 12.5px;
		line-height: 1.35;
	}
	.m {
		font-size: 10.5px;
		color: var(--dim);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.none code {
		display: block;
		margin-top: 6px;
		font-family: var(--mono);
		color: var(--muted);
	}
</style>
