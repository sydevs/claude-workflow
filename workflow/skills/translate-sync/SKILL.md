---
name: translate-sync
description: Write the machine translations a contract-sync PR owes as soon as it opens — prune, list what is owed, translate, apply, check, push, end. Fired by the dispatcher once per head the contract sync wrote, in a repo whose translationOnly rules name machine files. Runnable locally against a PR number.
argument-hint: '[owner/repo#N]'
disable-model-invocation: true
effort: max
allowed-tools: Bash(*), Read, Edit, Write, Grep, Glob, Task
---

# Translate a sync

One contract-sync PR. Its copied translation schemas moved, and the repo serves committed machine
text for every key, which its CI fails when a file falls short. This pass writes that text before
CI asks for it. (why: docs/why.md#a-schema-sync-is-translated-as-it-opens)
**Start with `/workflow:start-run` and end with `/workflow:finish-run`.**

The repo's translations guide owns the commands and what a translation must keep. In SahajCloud
it is `src/lib/translations/AGENTS.md`. Read it before your first command.

## Reads

- `mcp__github__pull_request_read method:get`. **If its `head.sha` differs from the record's,
  the contract sync has pushed again, and that head fires its own pass.** Journal it, and stop.

## Do

1. Worktree on the PR's branch: `git fetch origin <branch>`, then
   `git worktree add .claude/worktrees/<slug> origin/<branch> -B <branch>`, then
   `worktreeSetup` from `.claude/workflow.json`.
2. `pnpm translations:machine prune`, then `pnpm translations:machine todo --out <scratch>`.
   No work list and no change from `prune` → nothing is owed. Journal it, push nothing, and stop.
3. Translate every work list. With more than one, give each to its own `Task` subagent. Each
   answers in the file shape `apply` reads, from the entries alone: every placeholder, link, line
   break, plural form and `strict` limit an entry names, and the list's style note and glossary
   terms.
4. `pnpm translations:machine apply <answers…>`. Fix each value it refuses and apply again, at most
   twice. Then leave the rest out, and name them in the journal: CI names them too.
5. `pnpm translations:machine check`, then the lean gate from `.claude/workflow.json`.
6. Commit only files the repo's `translationOnly.repos.<repo>.machine` globs match, as
   `chore(translations): machine text for <the source PR the commit names>`. Any other changed
   file means a step went wrong: leave it out.
7. Push where `flags.push` says (start-run). **Then end.**

## Hard rules

- **Never edit a copy, a schema, a test or the registry by hand.** English you think is wrong
  belongs to the repo that declares it: journal it, and translate what is there.
- **Never read or write production.** Overrides an editor saved are not yours.
- **Never mark the PR ready, re-run CI, or wait for it.** (why: docs/why.md#push-and-end)
- **Never write state** (start-run's list). Touch no label but the lock.
