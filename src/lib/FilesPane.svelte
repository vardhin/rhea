<script lang="ts">
	import FileTree from './FileTree.svelte';
	import Icon from './Icon.svelte';
	import { rhea, shortPath } from '#lib/state.svelte.ts';

	let root = $state('');
	let hidden = $state(false);
	let filter = $state('');
	let home = $state('');
	let pathInput = $state('');

	$effect(() => {
		fetch('/api/fs/list').then(async (r) => {
			const j = await r.json();
			home = j.path;
			if (!root) root = rhea.sessions.find((s) => s.live)?.cwd || j.path;
			pathInput = shortPath(root);
		});
	});

	// quick roots: project folders from recent agent sessions
	const roots = $derived([...new Set(rhea.sessions.map((s) => s.cwd).filter(Boolean))].slice(0, 8));

	function go(p: string) {
		root = p;
		pathInput = shortPath(p);
	}
	function submit(e: Event) {
		e.preventDefault();
		const p = pathInput.trim().replace(/^~/, home);
		if (p.startsWith('/')) root = p;
	}
	const up = () => go(root.split('/').slice(0, -1).join('/') || '/');
</script>

<div class="pane">
	<div class="head">
		<h2>Files</h2>
		<form class="pathbar" onsubmit={submit}>
			<button type="button" title="home" onclick={() => go(home)}><Icon name="home" size={14} /></button>
			<button type="button" title="up" onclick={up} disabled={root === home}><Icon name="up" size={14} /></button>
			<input bind:value={pathInput} spellcheck="false" />
		</form>
		<input class="search" placeholder="Filter by name…" bind:value={filter} />
		<div class="chips">
			{#each roots as r (r)}
				<button class:on={r === root} onclick={() => go(r)} title={r}>{r.split('/').pop()}</button>
			{/each}
			<label><input type="checkbox" bind:checked={hidden} /> hidden</label>
		</div>
	</div>
	<div class="list tree">
		{#if root}
			{#key root}<FileTree path={root} {hidden} {filter} />{/key}
		{/if}
	</div>
</div>

<style>
	.pathbar {
		display: flex;
		gap: 4px;
		align-items: center;
	}
	.pathbar button {
		display: flex;
		padding: 6px;
		color: var(--muted);
		background: var(--bg);
		border: 1px solid var(--line);
		border-radius: 7px;
		cursor: pointer;
	}
	.pathbar button:disabled {
		opacity: 0.4;
	}
	.pathbar input {
		flex: 1;
		min-width: 0;
		font-family: var(--mono);
		font-size: 11.5px;
		color: var(--fg);
		background: var(--bg);
		border: 1px solid var(--line);
		border-radius: 7px;
		padding: 6px 8px;
		outline: none;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		align-items: center;
	}
	.chips button {
		font: inherit;
		font-size: 11px;
		color: var(--muted);
		background: var(--bg);
		border: 1px solid var(--line);
		border-radius: 99px;
		padding: 2px 9px;
		cursor: pointer;
		max-width: 140px;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.chips button.on {
		color: var(--fg);
		border-color: var(--accent);
	}
	.chips label {
		font-size: 11px;
		color: var(--dim);
		display: flex;
		gap: 4px;
		align-items: center;
		margin-left: auto;
	}
	.chips input {
		margin: 0;
		accent-color: var(--accent);
	}
	.tree {
		padding: 6px 4px;
	}
</style>
