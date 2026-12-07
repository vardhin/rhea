<script lang="ts">
	import FileTree from './FileTree.svelte';
	import Icon from './Icon.svelte';
	import { rhea } from '#lib/state.svelte.ts';
	import type { FsEntry } from '#lib/types.ts';

	let {
		path,
		depth = 0,
		hidden,
		filter
	}: { path: string; depth?: number; hidden: boolean; filter: string } = $props();

	let entries = $state<FsEntry[] | null>(null);
	let err = $state('');
	let expanded = $state<Record<string, boolean>>({});

	async function load() {
		err = '';
		const r = await fetch(`/api/fs/list?path=${encodeURIComponent(path)}${hidden ? '&hidden=1' : ''}`);
		if (!r.ok) {
			err = r.status === 403 ? 'not allowed' : 'cannot open';
			entries = [];
			return;
		}
		entries = (await r.json()).entries;
	}
	$effect(() => {
		void hidden;
		void path;
		load();
	});

	const IMG = /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i;
	const shown = $derived((entries ?? []).filter((e) => !filter || e.dir || e.name.toLowerCase().includes(filter.toLowerCase())));
	const size = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} K` : `${(n / 1048576).toFixed(1)} M`);
</script>

{#if entries === null}
	<div class="msg" style:padding-left="{depth * 14 + 26}px">…</div>
{:else if err}
	<div class="msg" style:padding-left="{depth * 14 + 26}px">{err}</div>
{:else}
	{#each shown as e (e.path)}
		{#if e.dir}
			<button class="row" style:padding-left="{depth * 14 + 8}px" onclick={() => (expanded[e.path] = !expanded[e.path])} disabled={e.blocked}>
				<span class="chev" class:open={expanded[e.path]}><Icon name="chev" size={12} /></span>
				<span class="ico dir"><Icon name="folder" size={14} /></span>
				<span class="nm">{e.name}</span>
			</button>
			{#if expanded[e.path]}
				<FileTree path={e.path} depth={depth + 1} {hidden} {filter} />
			{/if}
		{:else}
			<button
				class="row"
				class:sel={rhea.current?.path === e.path}
				style:padding-left="{depth * 14 + 26}px"
				disabled={e.blocked}
				title={e.blocked ? 'hidden: looks like a secret' : e.path}
				onclick={() => rhea.openFile(e.path, 'files')}
			>
				<span class="ico"><Icon name={IMG.test(e.name) ? 'image' : 'file'} size={14} /></span>
				<span class="nm">{e.name}</span>
				<span class="sz">{e.blocked ? '🔒' : size(e.size)}</span>
			</button>
		{/if}
	{/each}
	{#if !shown.length}<div class="msg" style:padding-left="{depth * 14 + 26}px">empty</div>{/if}
{/if}

<style>
	.row {
		display: flex;
		align-items: center;
		gap: 6px;
		width: 100%;
		font: inherit;
		font-size: 12.5px;
		color: var(--fg);
		background: none;
		border: none;
		border-radius: 6px;
		padding-top: 3px;
		padding-bottom: 3px;
		padding-right: 8px;
		cursor: pointer;
		text-align: left;
	}
	.row:hover {
		background: var(--hover);
	}
	.row.sel {
		background: color-mix(in srgb, var(--accent) 14%, transparent);
	}
	.row:disabled {
		color: var(--dim);
		cursor: default;
	}
	.chev {
		display: flex;
		color: var(--dim);
		transition: transform 0.12s;
	}
	.chev.open {
		transform: rotate(90deg);
	}
	.ico {
		display: flex;
		color: var(--dim);
	}
	.ico.dir {
		color: color-mix(in srgb, var(--accent) 70%, var(--muted));
	}
	.nm {
		flex: 1;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.sz {
		font-size: 10.5px;
		color: var(--dim);
		font-variant-numeric: tabular-nums;
	}
	.msg {
		font-size: 11.5px;
		color: var(--dim);
		padding-top: 3px;
		padding-bottom: 3px;
	}
</style>
