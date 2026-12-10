---
name: sync-english
description: Weekly chore — move each English override an editor saved in SahajCloud into the declaring repo's schema default, one PR per repo. Run by run-audit from auditCalendar.chores.
disable-model-invocation: true
allowed-tools: Bash(*), Read, Edit, Write, Grep, Glob, Task
---

# Sync English

An editor may reword English in SahajCloud's admin. The override wins at once, in English and in
every locale that falls back to it, but machine translation and review read the schema's
`default`. This chore moves the override there. Once that PR merges and the schema syncs back, the
override equals the default, and SahajCloud's prune drops it.
(why: docs/why.md#english-flows-back-to-the-repo-that-declares-it)

## Do, for each entry of `englishSync.globals`

1. **Skip a global whose PR is still open**, on a branch `claude/chore-english-<global>-<date>`:
   journal its number, and go on.
2. **Read production, read-only**, with the key `englishSync.keyEnv` names. Never print it:
   ```bash
   curl -fsS -H "Authorization: clients API-Key $(printenv <keyEnv>)" \
     "<englishSync.api>/<global>?locale=en&merge=false&depth=0" > overrides.json
   ```
   A 401 or 403: the key cannot read this global. Journal it under `⚠️ Failed`, and go on.
3. **Decide with the script**, in the declaring repo's checkout, on a fresh `origin/main`. The
   schema is the entry's `schema`, or, where it names none, the `path` of the
   `contractSync.consumers.SahajCloud.sources` row whose `producer` is that repo:
   ```bash
   node <claude-workflow>/workflow/skills/sync-english/english.mjs --schema <schema> < overrides.json
   ```
   No `changes` and no `handWork`: nothing to move.
4. **Otherwise move them**, on that branch with today's date: run it again with `--write`, and
   write each `handWork` override into its key's `default` as the Markdown the schema already
   uses. In a repo whose `translationOnly` rules name machine files, the English change owes
   machine text: run `pnpm translations:machine` `prune`, `todo`, `apply` and `check` on the
   branch, translating as `translate-sync` says.
5. **`/workflow:finalize-pr`.** The body lists each key as its default → the override. Say there
   that an override can be older than a default since reworded, so the reviewer judges each.

Name each global's outcome in the journal: the PR and how many keys it moves, nothing to move, or
why it failed.

## Hard rules

- **Read production with that key only, and never write to it.** The stored override stays for
  the prune.
