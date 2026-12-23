# The plugin, for maintainers

How a repo is configured for the `workflow` plugin, and how to work on the plugin itself.

**Per-repo settings** live in each repo's `.claude/workflow.json`: `packageManager`, the
`leanGate` test gate, `contractStep` (its optional `onExit124` says what to do when the command times out), `securityReview` patterns, `generatedFiles` (`"review": "skip"` on an entry also leaves it out of finalize-pr's review),
`prAllowlistGlobs` (where any run's small ticketless fix may open; docs- and test-only fixes have their own route), `previewUrl`, `fixture` (`{ path, link, surfacePaths }`: the committed preview data a PR's links are built from, absent where a repo has none), `worktreeSetup`,
`worktreeNotes`, `deployTarget`, and `devServer` and `componentLibrary`, whose keys are listed at the top of
`workflow/lib/dev-server.sh`. Loop-wide
values live in [`loop-config.json`](../loop-config.json).

**Installing in a repo.** Each repo declares the marketplace in `.claude/settings.json`.
`enabledPlugins` must be an object map — the array form installs the plugin disabled, with no
error. Each person still runs `/plugin install` once.

```json
{
  "extraKnownMarketplaces": {
    "sydevs": { "source": { "source": "github", "repo": "sydevs/claude-workflow" }, "autoUpdate": true }
  },
  "enabledPlugins": { "workflow@sydevs": true }
}
```

The plugin also ships seven hooks: `block-generated-files`, `block-wrong-bash`, `prettier-format`,
`eslint-fix`, `stamp-ownership`, which records the session that created each worktree and
local branch for `/workflow:cleanup`, `ask-without-links`, which refuses a question holding a link,
and `pull-pushed-branch`, which brings in what the loop pushed before each prompt. `status.ts` is a sixth, of another kind: it gathers the facts for the
status row and the commands a new session is offered, answers `/workflow-help`, and sweeps what old sessions left. The second plugin,
`sydevs-status`, draws that row. It is separate because Claude Code shows a row's plugin by name, and
nothing else. It depends on `workflow`, never the other way, so a broken row cannot turn the commands off. Code review, security review and type-checking on edit come from
official plugins instead (`pr-review-toolkit`, `/security-review` with `security-guidance`,
`typescript-lsp` and `php-lsp`).

**Developing this repo.** Read [`AGENTS.md`](../AGENTS.md) first — merging to `main` is the deploy.

```bash
claude --plugin-dir ./workflow --plugin-dir ./sydevs-status    # load without installing
claude plugin validate ./workflow --strict
claude plugin validate ./sydevs-status --strict
claude plugin test ./sydevs-status
node --test workflow/lib/*.test.mjs
node --test dispatcher/test/*.test.mjs
```

**The local skills have evals**, one case each in `workflow/evals/`. They start real sessions on your own
account, about a dollar for all four, so run them by hand after changing one of those skills. They
check only the rules people had to repeat: a worktree, a question before a push, no merge without a
yes. A session there has no `AskUserQuestion`, so it asks in its last message.

```bash
claude plugin eval ./workflow --scaffold --allow-tools Bash Edit Write --ablation none --no-publish -j 4
```

`.github/workflows/ci.yml` runs the same tests on every pull request, validates the plugin, and
fails a change to a skill or hook that leaves `version` in `plugin.json` alone.

## Requirements

On a laptop that runs the skills or their scripts:

- **Node 22** for `workflow/lib`, the hooks and `dispatcher/`, with only `node:*` modules.
- **git** and **gh**: scripts and hooks call `git`, and skills fall back to `gh api` for a search.
- **jq**: skill snippets read `loop-config.json` and `.claude/workflow.json` with it.
- **python3**: `ste-lint.py` and `lib/dev-server.sh`.
- **lsof**, **ps** and **cksum**: `dev-server.sh` and `lib/processes.mjs`, which the cleanup
  skill and the status row share, find servers with them.
- **pnpm**: only where a repo's `workflow.json` names it (the formatting hooks run `pnpm exec`).

No Railway CLI is needed here; `workflow/lib/railway.mjs` only reads Railway URLs. A cloud routine
brings its own toolchain.
