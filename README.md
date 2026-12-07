# rhea

A local dashboard for every coding agent on this laptop: Claude Code, Codex and Antigravity.

- **Usage meters**: 5-hour and weekly limits for each agent, with reset countdowns.
- **Chat panels**: a live, read-only view of every recent session, including subagents. Thinking and tool output can be toggled.
- **Files**: browse your home folder. Secrets (keys, `.env`, auth files, browser profiles) are hidden.
- **Memory**: shared notes for every agent in `~/agent-memory/` (git-versioned markdown, one note per file), with search and project briefings.
- **Preview**: images, PDFs, markdown, syntax-highlighted code and memory notes. Agents push items with `rhea show`.
- **Talk to agents**: every chat panel has a message box. Messages run as a headless turn of that conversation through the agent's own CLI (`claude -p --resume`, `codex exec resume`, `agy -p --conversation`).
- **New agent / orchestration**: start agents from the UI or with `rhea agent spawn|ask|send|wait|list|stop`. Any agent can orchestrate others, and the **agent map** shows who started whom.
- **Ctrl+K** palette · **Ctrl+1/2/3** panes · **Ctrl+P** preview · **Ctrl+Alt+M** map · **Ctrl+Alt+N** new agent · double-click a panel header to maximise it.

```
rhea              # start the server (builds if needed) and open the app window
rhea show FILE    # put a file or URL on the preview pane (agents run this too)
rhea mem --help   # shared memory: context, search, add, get, list, retire, projects
rhea agent --help # start / message / wait for agents (orchestration)
rhea start | stop | restart | status
rhea setup        # link into ~/.local/bin, write agent instructions, enable Claude usage + memory hook
```

The server listens on 127.0.0.1:7477 only and rejects any other Host or Origin.

## How it stays within each provider's terms

Rhea never touches credentials, never calls private APIs, and never proxies, shares or switches accounts. It only reads what the official CLIs already write locally, or runs their own commands:

| Agent | Chat panels | Usage |
|---|---|---|
| Claude Code | `~/.claude/projects/**.jsonl` (+ `subagents/`) | Claude Code's own status-line JSON, saved by `bin/claude-statusline.sh` |
| Codex | `~/.codex/sessions/YYYY/MM/DD/*.jsonl` | `rate_limits` records in the same logs |
| Antigravity | `~/.gemini/antigravity-cli/conversations/*.db` (read-only SQLite) | `agy usage --json`, every 3 min |

## Development
`bun run dev` (port 7478) · `bun run check` · `bun run build`. Settings: `RHEA_PORT`, `RHEA_RECENT_HOURS` (72), `RHEA_MAX_SESSIONS` (80), `RHEA_STATE_DIR`.

## Agent instructions
`bin/agent-instructions.md` is the single source of truth. `rhea setup` writes it, between `rhea:begin`/`rhea:end` markers, into `~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md` and `~/.gemini/GEMINI.md`. Claude Code also gets a SessionStart hook (`rhea mem hook-context`) that injects the project briefing. Re-run `rhea setup` after editing the instructions.

## Firefox new tab and starting at login
```
rhea service enable                                       # systemd user service: Rhea starts at login
sudo ~/Documents/git/rhea/bin/firefox/install-newtab.sh   # Rhea as Firefox's new-tab page (restart Firefox)
sudo ~/Documents/git/rhea/bin/firefox/install-newtab.sh --remove   # undo
```
The installer adds a marked block to Firefox's autoconfig script (`/usr/lib/firefox/config.js`, which fx-autoconfig already uses) and keeps a backup. Rhea counts as an "initial page", so the address bar stays empty and focused in a new tab.
