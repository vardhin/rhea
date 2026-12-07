<script lang="ts">
	import { AGENT_NAME, ago, rhea, shortPath } from '#lib/state.svelte.ts';
	import type { AgentKind, SessionInfo } from '#lib/types.ts';

	let filter = $state<AgentKind | 'all'>('all');
	let liveOnly = $state(false);
	let showSubs = $state(false);
	let q = $state('');

	const list = $derived(
		rhea.sessions.filter(
			(s) =>
				(filter === 'all' || s.agent === filter) &&
				(!liveOnly || s.live) &&
				(showSubs || !s.parent) &&
				(!q || `${s.title} ${s.cwd}`.toLowerCase().includes(q.toLowerCase()))
		)
	);
	const groups = $derived.by(() => {
		const out: { label: string; items: SessionInfo[] }[] = [];
		const live = list.filter((s) => s.live);
		const today = list.filter((s) => !s.live && rhea.now - s.mtime < 86400e3);
		const older = list.filter((s) => !s.live && rhea.now - s.mtime >= 86400e3);
		if (live.length) out.push({ label: 'Live', items: live });
		if (today.length) out.push({ label: 'Last 24 hours', items: today });
		if (older.length) out.push({ label: 'Earlier', items: older });
		return out;
	});
	const counts = $derived({
		all: rhea.sessions.filter((s) => !s.parent).length,
		claude: rhea.sessions.filter((s) => s.agent === 'claude' && !s.parent).length,
		codex: rhea.sessions.filter((s) => s.agent === 'codex').length,
		antigravity: rhea.sessions.filter((s) => s.agent === 'antigravity').length
	});
</script>

<div class="pane">
	<div class="head">
		<h2>Agents <button class="newbtn" onclick={() => (rhea.newAgentOpen = true)} title="start an agent (Ctrl+Alt+N)">+ New</button></h2>
		<input class="search" placeholder="Filter sessions…" bind:value={q} />
		<div class="seg">
			{#each ['all', 'claude', 'codex', 'antigravity'] as const as f (f)}
				<button class:on={filter === f} data-agent={f} onclick={() => (filter = f)}>
					{f === 'all' ? 'All' : AGENT_NAME[f]}<span>{counts[f]}</span>
				</button>
			{/each}
		</div>
		<div class="toggles">
			<label><input type="checkbox" bind:checked={liveOnly} /> live only</label>
			<label><input type="checkbox" bind:checked={showSubs} /> subagents</label>
		</div>
	</div>
	<div class="list">
		{#each groups as g (g.label)}
			<div class="glabel">{g.label}</div>
			{#each g.items as s (s.key)}
				<button class="sess" class:open={rhea.open.includes(s.key)} class:sub={s.parent} data-agent={s.agent} onclick={() => rhea.toggle(s.key)}>
					<span class="dot" class:live={s.live}></span>
					<span class="st">
						<span class="stitle">{s.title || s.id.slice(0, 8)}</span>
						<span class="ssub">{AGENT_NAME[s.agent]} · {shortPath(s.cwd).split('/').slice(-2).join('/')} · {ago(s.mtime, rhea.now)}</span>
					</span>
				</button>
			{/each}
		{/each}
		{#if !list.length}<div class="none">No sessions match.</div>{/if}
	</div>
</div>

<style>
	.newbtn {
		margin-left: auto;
		font: inherit;
		font-size: 11px;
		letter-spacing: 0;
		text-transform: none;
		color: var(--fg);
		background: color-mix(in srgb, var(--accent) 18%, var(--panel2));
		border: 1px solid color-mix(in srgb, var(--accent) 40%, var(--line));
		border-radius: 7px;
		padding: 2px 10px;
		cursor: pointer;
	}
	.seg {
		display: flex;
		gap: 2px;
		background: var(--bg);
		border: 1px solid var(--line);
		border-radius: 8px;
		padding: 2px;
	}
	.seg button {
		flex: 1;
		font: inherit;
		font-size: 11px;
		color: var(--dim);
		background: none;
		border: none;
		border-radius: 6px;
		padding: 4px 2px;
		cursor: pointer;
		display: flex;
		justify-content: center;
		gap: 4px;
	}
	.seg button span {
		opacity: 0.6;
		font-variant-numeric: tabular-nums;
	}
	.seg button.on {
		background: var(--panel2);
		color: var(--fg);
		box-shadow: inset 0 -2px 0 var(--agent, var(--accent));
	}
	.toggles {
		display: flex;
		gap: 14px;
		font-size: 11.5px;
		color: var(--dim);
	}
	.toggles label {
		display: flex;
		align-items: center;
		gap: 5px;
		cursor: pointer;
	}
	.toggles input {
		accent-color: var(--accent);
		margin: 0;
	}
	.sess {
		display: flex;
		gap: 10px;
		align-items: center;
		width: 100%;
		text-align: left;
		font: inherit;
		color: var(--fg);
		background: none;
		border: none;
		border-radius: 8px;
		padding: 7px 9px;
		cursor: pointer;
		position: relative;
	}
	.sess.sub {
		padding-left: 22px;
	}
	.sess:hover {
		background: var(--hover);
	}
	.sess.open {
		background: color-mix(in srgb, var(--agent) 10%, var(--panel2));
	}
	.sess.open::before {
		content: '';
		position: absolute;
		left: 0;
		top: 8px;
		bottom: 8px;
		width: 2px;
		border-radius: 2px;
		background: var(--agent);
	}
	.dot {
		flex: none;
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: color-mix(in srgb, var(--agent) 35%, var(--line));
	}
	.dot.live {
		background: var(--agent);
		animation: blink 2s ease-in-out infinite;
		will-change: opacity;
	}
	@keyframes blink {
		50% {
			opacity: 0.35;
		}
	}
	.st {
		display: flex;
		flex-direction: column;
		min-width: 0;
		gap: 1px;
	}
	.stitle,
	.ssub {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.stitle {
		font-size: 12.5px;
	}
	.ssub {
		font-size: 10.5px;
		color: var(--dim);
	}
</style>
