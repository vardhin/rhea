<script lang="ts">
	import type { AgentUsage } from '#lib/types.ts';
	import { AGENT_NAME, ago, rhea, until } from '#lib/state.svelte.ts';

	let { u }: { u: AgentUsage } = $props();
	const level = (p: number) => (p >= 90 ? 'crit' : p >= 70 ? 'warn' : 'ok');
	const worst = $derived(u.windows.reduce((m, w) => Math.max(m, w.usedPercent), 0));
</script>

<div class="u" data-agent={u.agent} title={u.updatedAt ? `updated ${ago(u.updatedAt, rhea.now)} ago` : ''}>
	<div class="name">
		<span class="dot {u.status === 'ok' ? level(worst) : 'off'}"></span>
		{AGENT_NAME[u.agent]}
		{#if u.plan}<span class="plan">{u.plan}</span>{/if}
	</div>
	{#if u.status === 'ok'}
		<div class="wins">
			{#each u.windows as w (w.label)}
				<div class="w" title="{w.label}: {w.usedPercent}% used{w.resetsAt ? ` · resets ${new Date(w.resetsAt * 1000).toLocaleString()}` : ''}">
					<div class="lbl">{w.label}</div>
					<div class="bar"><span class="fill {level(w.usedPercent)}" style:width="{Math.max(2, Math.min(100, w.usedPercent))}%"></span></div>
					<div class="num"><b>{Math.round(w.usedPercent)}%</b><span>{until(w.resetsAt, rhea.now)}</span></div>
				</div>
			{/each}
		</div>
	{:else}
		<div class="note">{u.note}</div>
	{/if}
</div>

<style>
	.u {
		display: flex;
		align-items: center;
		gap: 14px;
		padding: 0 16px;
		border-left: 1px solid var(--line);
		min-width: 0;
	}
	.name {
		display: flex;
		align-items: center;
		gap: 7px;
		font-weight: 600;
		font-size: 12.5px;
		white-space: nowrap;
	}
	.plan {
		font-weight: 500;
		font-size: 10px;
		color: var(--dim);
		text-transform: uppercase;
		letter-spacing: 0.06em;
	}
	.dot {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--agent);
		box-shadow: 0 0 10px color-mix(in srgb, var(--agent) 60%, transparent);
	}
	.dot.warn {
		background: var(--warn);
	}
	.dot.crit {
		background: var(--crit);
	}
	.dot.off {
		background: var(--dim);
		box-shadow: none;
	}
	.wins {
		display: flex;
		gap: 14px;
	}
	.w {
		width: 92px;
	}
	.lbl {
		font-size: 10px;
		color: var(--dim);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		letter-spacing: 0.02em;
	}
	.bar {
		height: 4px;
		background: var(--line);
		border-radius: 2px;
		margin: 3px 0 2px;
		overflow: hidden;
	}
	.fill {
		display: block;
		height: 100%;
		border-radius: 2px;
		background: var(--agent);
		transition: width 0.6s ease;
	}
	.fill.warn {
		background: var(--warn);
	}
	.fill.crit {
		background: var(--crit);
	}
	.num {
		display: flex;
		justify-content: space-between;
		font-size: 10.5px;
		font-variant-numeric: tabular-nums;
		color: var(--dim);
	}
	.num b {
		color: var(--fg);
		font-weight: 600;
	}
	.note {
		font-size: 11px;
		color: var(--dim);
		max-width: 200px;
	}
</style>
