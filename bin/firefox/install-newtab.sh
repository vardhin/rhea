#!/usr/bin/env bash
# Make Rhea Firefox's new-tab page via Firefox autoconfig.  Run with sudo:
#   sudo ~/Documents/git/rhea/bin/firefox/install-newtab.sh            # install / update
#   sudo ~/Documents/git/rhea/bin/firefox/install-newtab.sh --remove   # undo
# Idempotent: manages only the block between "rhea:begin" and "rhea:end" in config.js.
set -euo pipefail
FF=/usr/lib/firefox
SNIP="$(dirname "$(readlink -f "$0")")/rhea-newtab.js"
PREFS="$FF/defaults/pref/config-prefs.js"
[[ $EUID -eq 0 ]] || { echo "run with sudo" >&2; exit 1; }
[[ -d $FF ]] || { echo "no $FF" >&2; exit 1; }

# autoconfig loader (keep an existing one, e.g. fx-autoconfig's config-prefs.js → config.js)
if [[ -f $PREFS ]]; then
  CFG="$FF/$(sed -n 's/.*general.config.filename", *"\([^"]*\)".*/\1/p' "$PREFS")"
else
  CFG="$FF/config.js"
  printf '%s\n' 'pref("general.config.obscure_value", 0);' 'pref("general.config.filename", "config.js");' \
    'pref("general.config.sandbox_enabled", false);' >"$PREFS"
  echo "created $PREFS"
fi
[[ -f $CFG ]] || printf '// first line is ignored by Firefox\n' >"$CFG"
cp -a "$CFG" "$CFG.rhea-backup"

# drop any previous rhea block, then append the current one (unless removing)
tmp=$(mktemp)
awk '/\/\/ rhea:begin/{skip=1} !skip{print} /\/\/ rhea:end/{skip=0}' "$CFG" >"$tmp"
if [[ "${1:-}" != "--remove" ]]; then printf '\n' >>"$tmp"; cat "$SNIP" >>"$tmp"; fi
install -m 644 "$tmp" "$CFG"; rm -f "$tmp"
echo "${1:-installed}: $CFG (backup: $CFG.rhea-backup). Restart Firefox."
