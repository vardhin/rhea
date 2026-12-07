#!/usr/bin/env bash
# Claude Code status line for Rhea.
# Claude Code pipes its status JSON (model, cwd, rate_limits…) to stdin on every update.
# We save it for Rhea's usage meters and print a short status line back.
state="${RHEA_STATE_DIR:-$HOME/.local/state/rhea}"
mkdir -p "$state"
json=$(cat)
tmp=$(mktemp "$state/.cls.XXXXXX") && printf '%s' "$json" >"$tmp" && mv -f "$tmp" "$state/claude-statusline.json"
printf '%s' "$json" | jq -r '
  def pct(x): if x == null then "–" else ((x.used_percentage // x.utilization // 0) | floor | tostring) + "%" end;
  [ (.model.display_name // "claude"),
    ("5h " + pct(.rate_limits.five_hour)),
    ("wk " + pct(.rate_limits.seven_day)) ] | join(" · ")' 2>/dev/null || echo claude
