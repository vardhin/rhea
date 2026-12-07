<script lang="ts">
	import { AGENT_NAME, ago, rhea, shortPath } from '#lib/state.svelte.ts';
	import type { AgentKind } from '#lib/types.ts';

	type N = {
		id: string;
		label: string;
		agent: AgentKind | 'human';
		group: string;
		status: 'live' | 'running' | 'idle' | 'error' | 'old' | 'external';
		session: boolean;
		mtime: number;
		parent?: string;
		model?: string;
		x: number;
		y: number;
	};
	let showAll = $state(false);

	const W = 236,
		H = 50,
		DX = 290,
		DY = 64,
		PAD = 26;

	const layout = $derived.by(() => {
		const nodes = new Map<string, N>();
		const runByKey = new Map(rhea.runs.filter((r) => r.key).map((r) => [r.key!, r]));
		const cutoff = rhea.now - 24 * 3600e3;
		const groupOf = (cwd: string) => (cwd ? cwd.replace(/^\/home\/[^/]+/, '~').split('/').slice(-1)[0] || '~' : 'other');

		for (const s of rhea.sessions) {
			const run = runByKey.get(s.key);
			const keep = showAll || s.mtime > cutoff || run;
			if (!keep) continue;
			nodes.set(s.key, {
				id: s.key,
				label: run?.label || s.title || s.id.slice(0, 8),
				agent: s.agent,
				group: groupOf(s.cwd),
				status: run?.status === 'running' ? 'running' : run?.status === 'error' ? 'error' : s.live ? 'live' : s.mtime > cutoff ? 'idle' : 'old',
				session: true,
				mtime: s.mtime,
				parent: s.parent ?? run?.parent,
				model: s.model,
				x: 0,
				y: 0
			});
		}
		// runs whose transcript hasn't appeared yet
		for (const r of rhea.runs) {
			const id = r.key ?? `run:${r.id}`;
			if (nodes.has(id) || (!showAll && r.updatedAt < cutoff)) continue;
			nodes.set(id, { id, label: r.label, agent: r.agent, group: groupOf(r.cwd), status: r.status === 'running' ? 'running' : r.status === 'error' ? 'error' : 'idle', session: false, mtime: r.updatedAt, parent: r.parent, x: 0, y: 0 });
		}
		// external orchestrators (e.g. "codex@/path", "human@rhea") become their own nodes
		for (const n of [...nodes.values()]) {
			if (!n.parent || nodes.has(n.parent)) continue;
			const [who, where] = n.parent.split('@');
			const agent = (['claude', 'codex', 'antigravity'].includes(who.split(':')[0]) ? who.split(':')[0] : 'human') as N['agent'];
			nodes.set(n.parent, {
				id: n.parent,
				label: who === 'human' ? (where === 'rhea' ? 'You (Rhea)' : 'You (terminal)') : `${AGENT_NAME[agent as AgentKind] ?? who} orchestrator`,
				agent,
				group: where && where !== 'rhea' ? groupOf(where) : n.group,
				status: 'external',
				session: false,
				mtime: n.mtime,
				x: 0,
				y: 0
			});
		}
		const kids = new Map<string, N[]>();
		for (const n of nodes.values()) if (n.parent && nodes.has(n.parent)) kids.set(n.parent, [...(kids.get(n.parent) ?? []), n]);
		const groups = new Map<string, N[]>();
		for (const n of nodes.values()) if (!n.parent || !nodes.has(n.parent)) groups.set(n.group, [...(groups.get(n.group) ?? []), n]);

		const lanes: { name: string; y: number; h: number }[] = [];
		let y = PAD;
		let maxDepth = 0;
		const sortedGroups = [...groups.entries()].sort(
			(a, b) => Math.max(...b[1].map((n) => n.mtime)) - Math.max(...a[1].map((n) => n.mtime))
		);
		for (const [name, roots] of sortedGroups) {
			const top = y;
			y += 30;
			let row = 0;
			const place = (n: N, depth: number) => {
				n.x = PAD + depth * DX;
				n.y = y + row * DY;
				maxDepth = Math.max(maxDepth, depth);
				const ch = (kids.get(n.id) ?? []).sort((a, b) => a.mtime - b.mtime);
				if (!ch.length) row++;
				for (const c of ch) place(c, depth + 1);
			};
			for (const r of roots.sort((a, b) => b.mtime - a.mtime)) place(r, 0);
			y += row * DY + 16;
			lanes.push({ name, y: top, h: y - top - 8 });
			y += 8;
		}
		const edges = [...nodes.values()].filter((n) => n.parent && nodes.has(n.parent)).map((n) => ({ from: nodes.get(n.parent!)!, to: n }));
		return { nodes: [...nodes.values()], edges, lanes, width: PAD * 2 + (maxDepth + 1) * DX, height: y + PAD };
	});

	function open(n: N) {
		if (!n.session) return;
		rhea.openPanel(n.id);
		rhea.view = 'panels';
		rhea.saveUi();
	}
	const path = (a: N, b: N) => {
		const x1 = a.x + W,
			y1 = a.y + H / 2,
			x2 = b.x,
			y2 = b.y + H / 2,
			mx = (x1 + x2) / 2;
		return `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`;
	};
	const counts = $derived({
		running: rhea.runs.filter((r) => r.status === 'running').length,
		live: rhea.sessions.filter((s) => s.live).length
	});
</script>

<div class="map">
	<div class="bar">
		<h2>Agent map</h2>
		<span class="stat"><i class="d live"></i>{counts.live} live</span>
		<span class="stat"><i class="d running"></i>{counts.running} running via Rhea</span>
		<label><input type="checkbox" bind:checked={showAll} /> older sessions</label>
		<button class="new" onclick={() => (rhea.newAgentOpen = true)}>+ New agent</button>
	</div>
	<div class="canvas">
		{#if !layout.nodes.length}
			<div class="empty">No agents in the last 24 hours.</div>
		{:else}
			<svg width={layout.width} height={layout.height}>
				{#each layout.lanes as l (l.name)}
					<rect class="lane" x="8" y={l.y} width={layout.width - 16} height={l.h} rx="12" />
					<text class="lanet" x="22" y={l.y + 19}>{l.name}</text>
				{/each}
				{#each layout.edges as e (e.to.id)}
					<path class="edge" class:flow={e.to.status === 'running'} d={path(e.from, e.to)} />
				{/each}
				{#each layout.nodes as n (n.id)}
					<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
					<g class="node {n.status}" class:click={n.session} data-agent={n.agent} transform="translate({n.x},{n.y})" onclick={() => open(n)}>
						<title>{n.label}{n.model ? `\n${n.model}` : ''}\n{n.id}</title>
						<rect width={W} height={H} rx="10" />
						<rect class="bar" width="4" height={H - 16} x="7" y="8" rx="2" />
						<circle class="st" cx={W - 14} cy="14" r="4" />
						<text class="t" x="20" y="21">{n.label.length > 30 ? n.label.slice(0, 29) + '…' : n.label}</text>
						<text class="s" x="20" y="38">{n.agent === 'human' ? 'orchestrator' : AGENT_NAME[n.agent as AgentKind]} · {n.status === 'external' ? 'outside Rhea' : n.status} · {ago(n.mtime, rhea.now)}</text>
					</g>
				{/each}
			</svg>
		{/if}
	</div>
	<div class="legend">
		Arrows go from the agent (or you) that started a session to the session it started: Claude subagents, and agents started with <code>rhea agent spawn</code> or the “New agent” button. Click a node to open its chat.
	</div>
</div>

<style>
	.map {
		height: 100%;
		display: flex;
		flex-direction: column;
		background: var(--panel);
		border: 1px solid var(--line);
		border-radius: 12px;
		overflow: hidden;
	}
	.bar {
		display: flex;
		align-items: center;
		gap: 16px;
		padding: 10px 14px;
		border-bottom: 1px solid var(--line);
		font-size: 12px;
		color: var(--muted);
	}
	h2 {
		margin: 0;
		font-size: 13px;
		color: var(--fg);
	}
	.stat {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.d {
		width: 7px;
		height: 7px;
		border-radius: 50%;
	}
	.d.live {
		background: #5fd0a0;
	}
	.d.running {
		background: var(--accent);
	}
	label {
		display: flex;
		align-items: center;
		gap: 5px;
		margin-left: auto;
	}
	label input {
		accent-color: var(--accent);
		margin: 0;
	}
	.new {
		font: inherit;
		font-size: 12px;
		color: var(--fg);
		background: color-mix(in srgb, var(--accent) 20%, var(--panel2));
		border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--line));
		border-radius: 8px;
		padding: 5px 12px;
		cursor: pointer;
	}
	.canvas {
		flex: 1;
		overflow: auto;
		background:
			radial-gradient(circle at 1px 1px, #1d212b 1px, transparent 0) 0 0 / 22px 22px,
			var(--bg);
	}
	.empty {
		color: var(--dim);
		text-align: center;
		margin-top: 80px;
	}
	.lane {
		fill: color-mix(in srgb, var(--panel) 60%, transparent);
		stroke: var(--line);
	}
	.lanet {
		fill: var(--dim);
		font-size: 10.5px;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}
	.edge {
		fill: none;
		stroke: #3a4050;
		stroke-width: 1.6;
	}
	.edge.flow {
		stroke: var(--accent);
		stroke-dasharray: 6 5;
		animation: flow 0.9s linear infinite;
	}
	@keyframes flow {
		to {
			stroke-dashoffset: -11;
		}
	}
	.node rect:first-of-type {
		fill: var(--panel2);
		stroke: color-mix(in srgb, var(--agent, #8890a0) 35%, var(--line));
	}
	.node[data-agent='human'] {
		--agent: #c9cfdc;
	}
	.node.click {
		cursor: pointer;
	}
	.node.click:hover rect:first-of-type {
		stroke: var(--agent);
	}
	.node.external rect:first-of-type {
		stroke-dasharray: 4 3;
		fill: transparent;
	}
	.node .bar {
		fill: var(--agent, #8890a0);
	}
	.node .st {
		fill: var(--line);
	}
	.node.live .st {
		fill: #5fd0a0;
	}
	.node.running .st {
		fill: var(--accent);
		animation: blink 1.2s ease-in-out infinite;
	}
	.node.error .st {
		fill: var(--crit);
	}
	.node.old {
		opacity: 0.55;
	}
	@keyframes blink {
		50% {
			opacity: 0.3;
		}
	}
	.t {
		fill: var(--fg);
		font-size: 12.5px;
		font-weight: 500;
	}
	.s {
		fill: var(--dim);
		font-size: 10.5px;
	}
	.legend {
		font-size: 11px;
		color: var(--dim);
		padding: 8px 14px;
		border-top: 1px solid var(--line);
	}
	.legend code {
		font-family: var(--mono);
	}
</style>
