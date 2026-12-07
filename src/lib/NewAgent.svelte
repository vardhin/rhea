<script lang="ts">
	import { AGENT_NAME, rhea, shortPath } from '#lib/state.svelte.ts';

	const AGENTS = ['claude', 'codex', 'antigravity'] as const;
	const MODES = [
		{ v: 'plan', label: 'Read-only', hint: 'can read and plan, cannot change files' },
		{ v: 'edit', label: 'Edit files', hint: 'may edit files in the folder; other actions denied' },
		{ v: 'auto', label: 'Auto', hint: "the CLI's own auto-approval mode" }
	];
	let agent = $state<(typeof AGENTS)[number]>('claude');
	let cwd = $state(rhea.sessions.find((s) => !s.parent)?.cwd ?? '');
	let mode = $state('edit');
	let prompt = $state('');
	let err = $state('');
	let busy = $state(false);
	const dirs = $derived([...new Set(rhea.sessions.map((s) => s.cwd).filter(Boolean))].slice(0, 10));

	async function go() {
		if (!prompt.trim() || busy) return;
		busy = true;
		err = '';
		try {
			await rhea.spawn({ agent, cwd: cwd.trim(), prompt, mode });
			rhea.newAgentOpen = false;
		} catch (e) {
			err = (e as Error).message;
		} finally {
			busy = false;
		}
	}
	const close = () => (rhea.newAgentOpen = false);
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="scrim" onclick={close}>
	<div class="dlg" onclick={(e) => e.stopPropagation()}>
		<h3>New agent</h3>
		<div class="agents">
			{#each AGENTS as a (a)}
				<button data-agent={a} class:on={agent === a} onclick={() => (agent = a)}><span></span>{AGENT_NAME[a]}</button>
			{/each}
		</div>
		<label for="na-cwd">Folder</label>
		<input id="na-cwd" bind:value={cwd} list="na-dirs" spellcheck="false" placeholder="/home/…/project" />
		<datalist id="na-dirs">{#each dirs as d (d)}<option value={d}>{shortPath(d)}</option>{/each}</datalist>
		<span class="lbl">Permissions</span>
		<div class="modes">
			{#each MODES as m (m.v)}
				<button class:on={mode === m.v} onclick={() => (mode = m.v)} title={m.hint}>{m.label}</button>
			{/each}
		</div>
		<div class="hint">{MODES.find((m) => m.v === mode)?.hint}. Agents may always run <code>rhea</code> commands (memory, show, agents).</div>
		<label for="na-prompt">Task</label>
		<!-- svelte-ignore a11y_autofocus -->
		<textarea id="na-prompt" bind:value={prompt} rows="5" autofocus placeholder="What should this agent do?"
			onkeydown={(e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && go()}></textarea>
		{#if err}<div class="err">{err}</div>{/if}
		<div class="row">
			<span class="hint">Runs through the agent's own CLI in headless mode · Ctrl+Enter to start</span>
			<button class="cancel" onclick={close}>Cancel</button>
			<button class="go" data-agent={agent} onclick={go} disabled={!prompt.trim() || busy}>{busy ? 'Starting…' : 'Start'}</button>
		</div>
	</div>
</div>

<style>
	.scrim {
		position: fixed;
		inset: 0;
		background: rgba(5, 6, 9, 0.6);
		z-index: 40;
		display: grid;
		place-items: center;
	}
	.dlg {
		width: min(560px, 92vw);
		background: var(--panel);
		border: 1px solid var(--line);
		border-radius: 14px;
		padding: 18px 20px;
		box-shadow: 0 30px 80px rgba(0, 0, 0, 0.6);
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	h3 {
		margin: 0 0 4px;
		font-size: 15px;
	}
	label,
	.lbl {
		font-size: 11px;
		color: var(--dim);
		text-transform: uppercase;
		letter-spacing: 0.07em;
		margin-top: 6px;
	}
	.agents,
	.modes {
		display: flex;
		gap: 6px;
	}
	.agents button,
	.modes button {
		flex: 1;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 7px;
		font: inherit;
		font-size: 12.5px;
		color: var(--muted);
		background: var(--bg);
		border: 1px solid var(--line);
		border-radius: 9px;
		padding: 8px;
		cursor: pointer;
	}
	.agents button span {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--agent);
	}
	.agents button.on {
		color: var(--fg);
		border-color: var(--agent);
		background: color-mix(in srgb, var(--agent) 12%, var(--bg));
	}
	.modes button.on {
		color: var(--fg);
		border-color: var(--accent);
		background: color-mix(in srgb, var(--accent) 12%, var(--bg));
	}
	input,
	textarea {
		font: inherit;
		font-size: 13px;
		color: var(--fg);
		background: var(--bg);
		border: 1px solid var(--line);
		border-radius: 9px;
		padding: 8px 10px;
		outline: none;
		resize: vertical;
	}
	input {
		font-family: var(--mono);
		font-size: 12px;
	}
	.hint {
		font-size: 11px;
		color: var(--dim);
	}
	.hint code {
		font-family: var(--mono);
	}
	.err {
		color: var(--crit);
		font-size: 12px;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-top: 8px;
	}
	.row .hint {
		flex: 1;
	}
	.row button {
		font: inherit;
		font-size: 12.5px;
		border-radius: 9px;
		padding: 7px 16px;
		cursor: pointer;
		border: 1px solid var(--line);
	}
	.cancel {
		color: var(--muted);
		background: none;
	}
	.go {
		color: #0b0c10;
		font-weight: 600;
		background: var(--agent);
		border-color: var(--agent) !important;
	}
	.go:disabled {
		opacity: 0.4;
	}
</style>
