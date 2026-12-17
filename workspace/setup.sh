#!/bin/bash
# Sets up a laptop to work on the sydevs projects. Safe to run again: it only
# adds what is missing. It never changes a checkout, and asks you to move a
# shared file you have changed.
#
#   mkdir WeMeditate && cd WeMeditate
#   gh repo clone sydevs/claude-workflow && ./claude-workflow/workspace/setup.sh
#
# The folder that holds claude-workflow becomes the workspace: every repo is
# cloned beside it, and the shared files are links into it, so pulling
# claude-workflow updates them. Secrets are only ever named here, never held.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
ROOT="$(cd "$HERE/../.." && pwd -P)"
TODO=()

say() { printf '\n\033[1m%s\033[0m\n' "$1"; }
ok() { printf '  ✓ %s\n' "$1"; }
todo() { printf '  ✗ %s\n' "$1"; TODO+=("$1"); }
note() { printf '  · %s\n' "$1"; }
has() { command -v "$1" >/dev/null 2>&1; }

# From a worktree, HERE/../.. is not the workspace, and the links would break
# when the worktree goes.
[ "$(basename "$(dirname "$HERE")")" = claude-workflow ] || {
  echo "setup: run this from the claude-workflow checkout itself, not a worktree" >&2; exit 1; }
echo "Workspace: $ROOT"

say "Tools"
while read -r tool install why; do
  if has "$tool"; then ok "$tool"; else todo "Install $tool, $why: ${install//_/ }"; fi
done <<'LIST'
git xcode-select_--install for everything
gh brew_install_gh for GitHub
jq brew_install_jq for the skills
python3 xcode-select_--install for the dev server script
node brew_install_node for every web project
pnpm brew_install_pnpm for every web project
claude https://claude.com/claude-code for Claude Code
psql brew_install_postgresql@17 for SahajCloud
uvx brew_install_uv for the Payload docs server
railway brew_install_railway for previews and deploys
LIST
if has pg_isready && ! pg_isready -q; then todo "Start Postgres, for SahajCloud: brew services start postgresql@17"; fi

if ! has gh || ! gh auth status >/dev/null 2>&1; then
  todo "Sign in to GitHub, then run this again: gh auth login"
  printf '\nNothing can be cloned before that.\n'; exit 1
fi

say "Repos"
for repo in SahajCloud SahajAtlasWeb WeMeditateWeb SahajAtlasWordpress WeMeditateApp; do
  if [ -d "$ROOT/$repo" ]; then ok "$repo"
  elif gh repo clone "sydevs/$repo" "$ROOT/$repo" -- --quiet 2>/dev/null; then ok "$repo (cloned)"
  else todo "Clone $repo. Ask for access if GitHub says it does not exist."; fi
  want="$(cat "$ROOT/$repo/.node-version" 2>/dev/null)"
  if [ -n "$want" ] && has node && [ "$(node -p 'process.versions.node.split(".")[0]')" != "${want%%.*}" ]; then
    note "$repo wants Node $want, and you have $(node --version)"
  fi
done

say "Shared files"
link() { # <file in workspace/> <name in the workspace folder>
  local from="claude-workflow/workspace/$1" to="$ROOT/$2"
  if [ "$(readlink "$to" 2>/dev/null)" = "$from" ]; then ok "$2"; return; fi
  if [ -e "$to" ] && ! cmp -s "$HERE/$1" "$to"; then
    todo "$2 differs from the shared one. Compare it with $from, move yours away, and run this again."; return
  fi
  ln -sfn "$from" "$to" && ok "$2 (linked)"
}
link CLAUDE.md CLAUDE.md
link WeMeditate.code-workspace WeMeditate.code-workspace
link mcp.json .mcp.json
# Copied, not linked: Claude Code writes your own project settings here.
if [ -e "$ROOT/.claude/settings.json" ]; then ok ".claude/settings.json"
else mkdir -p "$ROOT/.claude" && cp "$HERE/settings.json" "$ROOT/.claude/settings.json" && ok ".claude/settings.json (created)"; fi

if has claude && has jq; then
  say "Our plugins"
  # The status row's plugin depends on workflow, and brings it.
  if ! claude plugin list 2>/dev/null | grep -q 'sydevs-status@sydevs'; then
    claude plugin marketplace add sydevs/claude-workflow >/dev/null 2>&1
    claude plugin marketplace update sydevs >/dev/null 2>&1
    claude plugin install sydevs-status@sydevs >/dev/null 2>&1
  fi
  if claude plugin list 2>/dev/null | grep -q 'sydevs-status@sydevs'; then ok "installed"
  else todo "Install them in Claude Code: /plugin install sydevs-status@sydevs"; fi

  settings="$HOME/.claude/settings.json"
  if jq -e '.extraKnownMarketplaces.sydevs.autoUpdate == true' "$settings" >/dev/null 2>&1; then ok "updates itself"
  elif [ -f "$settings" ] && new="$(jq '.extraKnownMarketplaces.sydevs |= ({source: {source: "github", repo: "sydevs/claude-workflow"}} + . + {autoUpdate: true})' "$settings")"; then
    # Written through, never moved over: this file can be a link.
    printf '%s\n' "$new" >"$settings" && ok "updates itself (turned on in ~/.claude/settings.json)"
  else todo "Turn on updates in Claude Code: /plugin, Marketplaces, sydevs, Enable auto-update"; fi

  newest="$(jq -r .version "$HERE/../workflow/.claude-plugin/plugin.json")"
  while IFS=$'\t' read -r version where; do
    [ -z "$version" ] || [ "$version" = "$newest" ] || note "$where has version $version, and the newest is $newest. In a session there: /plugin, workflow, Update"
  done < <(jq -r '.plugins["workflow@sydevs"][]? | [.version, .projectPath // "Your account"] | @tsv' "$HOME/.claude/plugins/installed_plugins.json" 2>/dev/null | grep -v '/worktrees/')
fi

say "Secrets (names only; ask the owner for the values)"
keys() { # <file> <key>…
  local file="$ROOT/$1" missing=(); shift
  for key in "$@"; do grep -qE "^(export )?$key=.+" "$file" 2>/dev/null || missing+=("$key"); done
  if [ ${#missing[@]} -eq 0 ]; then ok "${file#"$ROOT"/}"; else todo "Add to ${file#"$ROOT"/}: ${missing[*]}"; fi
}
keys .env.claude.local PREVIEW_ADMIN_EMAIL SAHAJCLOUD_API_KEY
[ -d "$ROOT/SahajAtlasWeb" ] && keys SahajAtlasWeb/.env.local VITE_MAPBOX_ACCESSTOKEN VITE_SAHAJCLOUD_API_KEY
[ -d "$ROOT/WeMeditateWeb" ] && keys WeMeditateWeb/.env SAHAJCLOUD_API_KEY PUBLIC__SAHAJ_ATLAS_KEY PUBLIC__MAPBOX_ACCESS_TOKEN

say "Sign-ins"
if has railway; then
  if railway whoami >/dev/null 2>&1; then ok "Railway"; else todo "Sign in to Railway: railway login"; fi
fi
note "Sentry: in Claude Code, type /mcp and sign in to sentry. This script cannot check it."

say "Result"
if [ ${#TODO[@]} -eq 0 ]; then echo "  Ready. Open $ROOT/WeMeditate.code-workspace, and type /workflow-help in Claude Code."
else printf '  %s thing(s) left:\n' "${#TODO[@]}"; printf '  - %s\n' "${TODO[@]}"; echo "  Run this again when they are done."; fi
