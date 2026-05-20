#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo_dir="$(cd "$script_dir/.." && pwd)"

exec /usr/bin/uv --project "$repo_dir" run python "$repo_dir/terminal_client.py" "$@"
