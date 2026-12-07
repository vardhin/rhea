<script lang="ts">
	import { onMount } from 'svelte';
	import AgentMap from '#lib/AgentMap.svelte';
	import ChatPanel from '#lib/ChatPanel.svelte';
	import NewAgent from '#lib/NewAgent.svelte';
	import FilesPane from '#lib/FilesPane.svelte';
	import Icon from '#lib/Icon.svelte';
	import MemoryPane from '#lib/MemoryPane.svelte';
	import Palette from '#lib/Palette.svelte';
	import Preview from '#lib/Preview.svelte';
	import SessionsPane from '#lib/SessionsPane.svelte';
	import Usage from '#lib/Usage.svelte';
	import { rhea, type Tab } from '#lib/state.svelte.ts';

	onMount(() => {
		rhea.init();
	});

	function setTab(t: Tab) {
		if (rhea.tab === t && rhea.sideOpen) rhea.sideOpen = false;
		else {
			rhea.tab = t;
			rhea.sideOpen = true;
		}
		rhea.saveUi();
	}

	function keys(e: KeyboardEvent) {
		const mod = e.ctrlKey || e.metaKey;
		if (mod && e.key.toLowerCase() === 'k') {
			e.preventDefault();
			rhea.paletteOpen = !rhea.paletteOpen;
		} else if (mod && e.key === '1') (e.preventDefault(), setTab('agents'));
		else if (mod && e.key === '2') (e.preventDefault(), setTab('files'));
		else if (mod && e.key === '3') (e.preventDefault(), setTab('memory'));
		else if (mod && e.key.toLowerCase() === 'p') {
			e.preventDefault();
			rhea.previewOpen = !rhea.previewOpen;
			rhea.saveUi();
		} else if (mod && e.altKey && e.key.toLowerCase() === 'm') {
			e.preventDefault();
			rhea.view = rhea.view === 'map' ? 'panels' : 'map';
			rhea.saveUi();
		} else if (mod && e.altKey && e.key.toLowerCase() === 'n') {
			e.preventDefault();
			rhea.newAgentOpen = true;
		} else if (e.key === 'Escape' && rhea.newAgentOpen) rhea.newAgentOpen = false;
		else if (e.key === 'Escape' && rhea.maximized && !rhea.paletteOpen) rhea.maximized = null;
	}

	const live = $derived(rhea.sessions.filter((s) => s.live).length);
	const cols = $derived(rhea.open.length <= 1 ? 1 : rhea.open.length <= 4 ? 2 : 3);
	const RAIL: { t: Tab; icon: string; label: string; key: string }[] = [
		{ t: 'agents', icon: 'chat', label: 'Agents', key: '1' },
		{ t: 'files', icon: 'files', label: 'Files', key: '2' },
		{ t: 'memory', icon: 'memory', label: 'Memory', key: '3' }
	];
</script>

<svelte:window onkeydown={keys} />

<div
	class="app"
	style:--side={rhea.sideOpen ? '300px' : '0px'}
	style:--pw={rhea.previewOpen ? `${rhea.previewWidth}px` : '0px'}
>
	<nav class="rail">
		<div class="logo" title="rhea"><span></span></div>
		{#each RAIL as r (r.t)}
			<button class:on={rhea.sideOpen && rhea.tab === r.t} onclick={() => setTab(r.t)} title="{r.label}  (Ctrl+{r.key})">
				<Icon name={r.icon} size={19} />
				{#if r.t === 'agents' && live}<b>{live}</b>{/if}
			</button>
		{/each}
		<div class="sep"></div>
		<button class:on={rhea.view === 'map'} onclick={() => { rhea.view = rhea.view === 'map' ? 'panels' : 'map'; rhea.saveUi(); }} title="Agent map  (Ctrl+Alt+M)">
			<Icon name="map" size={19} />
		</button>
		<button onclick={() => (rhea.newAgentOpen = true)} title="New agent  (Ctrl+Alt+N)"><Icon name="plus" size={19} /></button>
		<div class="grow"></div>
		<button onclick={() => (rhea.paletteOpen = true)} title="Search  (Ctrl+K)"><Icon name="search" size={18} /></button>
		<button class:on={rhea.previewOpen} onclick={() => { rhea.previewOpen = !rhea.previewOpen; rhea.saveUi(); }} title="Preview  (Ctrl+P)"><Icon name="preview" size={18} /></button>
		<div class="conn" class:on={rhea.connected} title={rhea.connected ? 'live' : 'reconnecting…'}></div>
	</nav>

	<header class="top">
		<div class="brand">rhea</div>
		<div class="usage">
			{#each rhea.usage as u (u.agent)}<Usage {u} />{/each}
		</div>
		<button class="cmdk" onclick={() => (rhea.paletteOpen = true)}>
			<Icon name="search" size={14} /> Search <kbd>Ctrl K</kbd>
		</button>
	</header>

	<aside class="side" class:hidden={!rhea.sideOpen}>
		{#if rhea.tab === 'agents'}<SessionsPane />{:else if rhea.tab === 'files'}<FilesPane />{:else}<MemoryPane />{/if}
	</aside>

	<main class="work">
		{#if rhea.view === 'map'}<AgentMap />{:else}
		<div class="grid" class:maxed={rhea.maximized} style:grid-template-columns="repeat({cols}, minmax(0, 1fr))">
			{#each rhea.open as key (key)}
				<ChatPanel {key} />
			{:else}
				<div class="welcome">
					<div class="ring"></div>
					<h1>Nothing open</h1>
					<p>Pick a session in <b>Agents</b> to watch it live, or start one.</p>
					<p><button class="start" onclick={() => (rhea.newAgentOpen = true)}>+ New agent</button></p>
					<p class="hint"><kbd>Ctrl K</kbd> search · <kbd>Ctrl 1–3</kbd> panes · <kbd>Ctrl P</kbd> preview · <kbd>Ctrl Alt M</kbd> map · double-click a panel header to maximize</p>
				</div>
			{/each}
		</div>
		{/if}
	</main>

	{#if rhea.previewOpen}<div class="pv"><Preview /></div>{/if}
</div>

{#if rhea.paletteOpen}<Palette />{/if}
{#if rhea.newAgentOpen}<NewAgent />{/if}

<style>
	.app {
		display: grid;
		grid-template-columns: 56px var(--side) minmax(0, 1fr) var(--pw);
		grid-template-rows: 56px minmax(0, 1fr);
		grid-template-areas: 'rail top top top' 'rail side work pv';
		height: 100vh;
	}
	.rail {
		grid-area: rail;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		padding: 10px 0 12px;
		background: var(--bg);
		border-right: 1px solid var(--line);
	}
	.logo {
		width: 34px;
		height: 34px;
		display: grid;
		place-items: center;
		margin-bottom: 10px;
	}
	.logo span {
		width: 20px;
		height: 20px;
		border-radius: 50%;
		border: 3.5px solid var(--accent);
		box-shadow: 0 0 18px color-mix(in srgb, var(--accent) 45%, transparent);
	}
	.rail button {
		position: relative;
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		color: var(--dim);
		background: none;
		border: none;
		border-radius: 10px;
		cursor: pointer;
		transition: background 0.12s, color 0.12s;
	}
	.rail button:hover {
		color: var(--fg);
		background: var(--hover);
	}
	.rail button.on {
		color: var(--fg);
		background: color-mix(in srgb, var(--accent) 16%, var(--panel2));
	}
	.rail button.on::before {
		content: '';
		position: absolute;
		left: -8px;
		top: 10px;
		bottom: 10px;
		width: 3px;
		border-radius: 0 3px 3px 0;
		background: var(--accent);
	}
	.rail b {
		position: absolute;
		top: 4px;
		right: 3px;
		min-width: 15px;
		height: 15px;
		border-radius: 8px;
		background: #5fd0a0;
		color: #08110c;
		font-size: 9.5px;
		display: grid;
		place-items: center;
		padding: 0 3px;
	}
	.grow {
		flex: 1;
	}
	.sep {
		width: 24px;
		height: 1px;
		background: var(--line);
		margin: 6px 0;
	}
	.start {
		font: inherit;
		font-size: 12.5px;
		color: var(--fg);
		background: color-mix(in srgb, var(--accent) 20%, var(--panel2));
		border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--line));
		border-radius: 9px;
		padding: 7px 16px;
		margin-top: 10px;
		cursor: pointer;
	}
	.conn {
		width: 7px;
		height: 7px;
		margin-top: 8px;
		border-radius: 50%;
		background: var(--crit);
	}
	.conn.on {
		background: #5fd0a0;
	}
	.top {
		grid-area: top;
		display: flex;
		align-items: center;
		gap: 4px;
		padding: 0 14px 0 18px;
		border-bottom: 1px solid var(--line);
		background: var(--bg);
		min-width: 0;
	}
	.brand {
		font-family: 'Inter Display', Inter, sans-serif;
		font-weight: 700;
		font-size: 17px;
		letter-spacing: 0.01em;
		margin-right: 10px;
	}
	.usage {
		flex: 1;
		display: flex;
		align-items: center;
		height: 36px;
		min-width: 0;
		overflow-x: auto;
		scrollbar-width: none;
	}
	.cmdk {
		display: flex;
		align-items: center;
		gap: 7px;
		font: inherit;
		font-size: 12px;
		color: var(--dim);
		background: var(--panel);
		border: 1px solid var(--line);
		border-radius: 9px;
		padding: 6px 8px 6px 10px;
		cursor: pointer;
		white-space: nowrap;
	}
	.cmdk:hover {
		color: var(--fg);
	}
	kbd {
		font-family: var(--mono);
		font-size: 10px;
		color: var(--muted);
		border: 1px solid var(--line);
		border-bottom-width: 2px;
		border-radius: 5px;
		padding: 0 5px;
	}
	.side {
		grid-area: side;
		min-height: 0;
		overflow: hidden;
		background: var(--panel);
		border-right: 1px solid var(--line);
	}
	.side.hidden {
		border: none;
	}
	.work {
		grid-area: work;
		min-height: 0;
		min-width: 0;
		padding: 10px;
		background: var(--bg);
	}
	.grid {
		height: 100%;
		display: grid;
		grid-auto-rows: minmax(0, 1fr);
		gap: 10px;
		position: relative;
	}
	.grid.maxed > :global(.panel:not(.max)) {
		visibility: hidden;
	}
	.pv {
		grid-area: pv;
		min-height: 0;
		min-width: 0;
		display: flex;
	}
	.pv > :global(*) {
		flex: 1;
	}
	.welcome {
		grid-column: 1 / -1;
		margin: auto;
		text-align: center;
		color: var(--dim);
	}
	.welcome .ring {
		width: 46px;
		height: 46px;
		border-radius: 50%;
		border: 6px solid color-mix(in srgb, var(--accent) 50%, var(--line));
		margin: 0 auto 16px;
	}
	.welcome h1 {
		font-size: 17px;
		color: var(--fg);
		margin: 0 0 6px;
	}
	.welcome p {
		margin: 4px 0;
	}
	.welcome .hint {
		margin-top: 18px;
		font-size: 11.5px;
	}
</style>
