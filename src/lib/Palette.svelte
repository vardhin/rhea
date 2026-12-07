<script lang="ts">
	import Icon from './Icon.svelte';
	import { AGENT_NAME, KIND_COLOR, rhea, shortPath } from '#lib/state.svelte.ts';
	import type { MemNote } from '#lib/types.ts';

	type Item = { id: string; group: string; label: string; hint?: string; color?: string; run: () => void };

	let q = $state('');
	let sel = $state(0);
	let notes = $state<MemNote[]>([]);
	let input: HTMLInputElement | undefined = $state();
	let timer: ReturnType<typeof setTimeout>;

	$effect(() => {
		input?.focus();
	});
	$effect(() => {
		const query = q.trim();
		clearTimeout(timer);
		if (!query) return void (notes = []);
		timer = setTimeout(async () => {
			notes = (await fetch(`/api/mem/search?q=${encodeURIComponent(query)}&limit=6`).then((r) => r.json())).notes;
		}, 120);
	});

	const close = () => (rhea.paletteOpen = false);
	const tab = (t: typeof rhea.tab) => () => {
		rhea.tab = t;
		rhea.sideOpen = true;
		rhea.saveUi();
	};

	const items = $derived.by((): Item[] => {
		const ql = q.toLowerCase().trim();
		const match = (s: string) => !ql || s.toLowerCase().includes(ql);
		const actions: Item[] = [
			{ id: 'a:agents', group: 'Go to', label: 'Agents', run: tab('agents') },
			{ id: 'a:files', group: 'Go to', label: 'Files', run: tab('files') },
			{ id: 'a:memory', group: 'Go to', label: 'Memory', run: tab('memory') },
			{ id: 'a:new', group: 'Go to', label: 'New agent…', run: () => (rhea.newAgentOpen = true) },
			{ id: 'a:map', group: 'Go to', label: 'Agent map', run: () => (rhea.view = 'map') },
			{ id: 'a:panels', group: 'Go to', label: 'Chat panels', run: () => (rhea.view = 'panels') },
			{ id: 'a:preview', group: 'Go to', label: rhea.previewOpen ? 'Hide preview' : 'Show preview', run: () => (rhea.previewOpen = !rhea.previewOpen) },
			{ id: 'a:closeall', group: 'Go to', label: 'Close all panels', run: () => [...rhea.open].forEach((k) => rhea.closePanel(k)) }
		].filter((a) => match(a.label));
		const sessions: Item[] = rhea.sessions
			.filter((s) => match(`${s.title} ${s.cwd} ${s.agent}`))
			.slice(0, 8)
			.map((s) => ({
				id: s.key,
				group: 'Sessions',
				label: s.title || s.id,
				hint: `${AGENT_NAME[s.agent]} · ${shortPath(s.cwd)}${s.live ? ' · live' : ''}`,
				color: `var(--${s.agent})`,
				run: () => rhea.openPanel(s.key)
			}));
		const mem: Item[] = notes.map((n) => ({
			id: n.id,
			group: 'Memory',
			label: n.title,
			hint: `${n.kind} · ${n.project}`,
			color: KIND_COLOR[n.kind],
			run: () => rhea.openNote(n.id, n.title)
		}));
		return [...sessions, ...mem, ...actions];
	});

	$effect(() => {
		void items.length;
		sel = 0;
	});

	function key(e: KeyboardEvent) {
		if (e.key === 'Escape') close();
		else if (e.key === 'ArrowDown') {
			sel = Math.min(sel + 1, items.length - 1);
			e.preventDefault();
		} else if (e.key === 'ArrowUp') {
			sel = Math.max(sel - 1, 0);
			e.preventDefault();
		} else if (e.key === 'Enter' && items[sel]) {
			items[sel].run();
			close();
		}
	}
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="scrim" onclick={close}>
	<div class="pal" onclick={(e) => e.stopPropagation()}>
		<div class="in">
			<Icon name="search" size={16} />
			<input bind:this={input} bind:value={q} onkeydown={key} placeholder="Search sessions, memory, actions…" spellcheck="false" />
			<kbd>esc</kbd>
		</div>
		<div class="res">
			{#each items as it, i (it.id)}
				{#if i === 0 || items[i - 1].group !== it.group}<div class="g">{it.group}</div>{/if}
				<button class:sel={i === sel} onmouseenter={() => (sel = i)} onclick={() => { it.run(); close(); }}>
					<span class="sw" style:background={it.color ?? 'var(--dim)'}></span>
					<span class="lb">{it.label}</span>
					{#if it.hint}<span class="hn">{it.hint}</span>{/if}
				</button>
			{:else}
				<div class="g">No results</div>
			{/each}
		</div>
	</div>
</div>

<style>
	.scrim {
		position: fixed;
		inset: 0;
		background: rgba(5, 6, 9, 0.55);
		backdrop-filter: blur(3px);
		z-index: 50;
		display: flex;
		justify-content: center;
		align-items: flex-start;
		padding-top: 12vh;
	}
	.pal {
		width: min(640px, 92vw);
		background: var(--panel);
		border: 1px solid var(--line);
		border-radius: 14px;
		box-shadow: 0 30px 80px rgba(0, 0, 0, 0.6);
		overflow: hidden;
	}
	.in {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 13px 16px;
		border-bottom: 1px solid var(--line);
		color: var(--dim);
	}
	.in input {
		flex: 1;
		font: inherit;
		font-size: 15px;
		color: var(--fg);
		background: none;
		border: none;
		outline: none;
	}
	kbd {
		font-family: var(--mono);
		font-size: 10px;
		border: 1px solid var(--line);
		border-radius: 4px;
		padding: 1px 5px;
	}
	.res {
		max-height: 56vh;
		overflow-y: auto;
		padding: 6px;
	}
	.g {
		font-size: 10px;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--dim);
		padding: 8px 10px 4px;
	}
	.res button {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		font: inherit;
		color: var(--fg);
		background: none;
		border: none;
		border-radius: 8px;
		padding: 8px 10px;
		cursor: pointer;
		text-align: left;
	}
	.res button.sel {
		background: var(--hover);
	}
	.sw {
		flex: none;
		width: 8px;
		height: 8px;
		border-radius: 3px;
	}
	.lb {
		flex: 1;
		min-width: 0;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		font-size: 13px;
	}
	.hn {
		font-size: 11px;
		color: var(--dim);
		white-space: nowrap;
		max-width: 45%;
		overflow: hidden;
		text-overflow: ellipsis;
	}
</style>
