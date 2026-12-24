---
name: land-prs
description: Merge your finished pull requests in the right order, after one yes from you.
argument-hint: '[PR links, or nothing for this session''s PRs]'
disable-model-invocation: true
allowed-tools: Bash(gh pr view:*), Bash(gh pr list:*), Bash(gh pr checks:*), Bash(gh pr merge * --auto), Bash(gh api graphql:*), Bash(node *lib/session-status.mjs*), Read, Grep, Glob, AskUserQuestion
---

# Land pull requests

Turn on auto-merge for PRs that are finished, in an order that breaks nothing. GitHub does the
merging: its rules, then the merge queue. (why: docs/why.md#github-owns-the-merge)

## 1. Find them

The links given, or the open PR of every branch this session has, which
`node "${CLAUDE_PLUGIN_ROOT:-<claude-workflow>/workflow}/lib/session-status.mjs" "$PWD"` lists, and any
other this session pushed to. Read `org` and `labels` from `loop-config.json`. For each PR read its state, draft flag, labels, review decision, unresolved
threads, failing checks, mergeability and what it closes.

## 2. Work out the order

- **A producer merges before its consumer**, by the contracts in the workspace `CLAUDE.md`, the
  `contractSync` list in `loop-config.json`, and a "merges after" line in a PR body.
- Everything else can go side by side. Say so, so nobody waits for nothing.

## 3. Show it, and ask once

One table: the PR with its link, whether it can go, its place in the order and why. A PR cannot go
when it is:

| State | Who moves it |
| --- | --- |
| labelled `labels.paused` | Whoever paused it. |
| a draft, red, or in conflict | The loop, unless its comment says *handed back*. GitHub refuses auto-merge on a draft. |
| with an open thread | A person where `identity.expectedLogin` spoke last, else the loop. Give its link. |
| missing its approval | The person named. |
| in a repo missing from `loop-config.json` → `repos` | A person, by hand: auto-merge is off there. |

Then ask for one yes covering every PR that can go.

## 4. Turn on auto-merge

`gh pr merge <n> --repo <org>/<repo> --auto` for each PR. Leave the merge method to the queue.

- **Wait only between a producer and its consumer**, and only for that merge. Check about once a
  minute, for thirty minutes at most, then say where it stands and stop.
- **A contract sync**: the consumer's re-sync has to land on its PR first. Say so, and leave it to
  the loop.
- **Something goes red, or the queue drops a PR** → stop at that PR, say why, and leave it to the
  loop. Carry on with the ones that do not depend on it.

## 5. Report

What merged, what is queued, what did not go and who moves it. Then what is still to do by hand: a
deploy to confirm, a setting, a plugin update.

## Hard rules

- **Never `--admin`**, unless the person asks for it in this run and names the PR. It skips the queue
  that tests the merge. Even then, only once every required check has passed on the head, pinned with
  `--match-head-commit <sha>`.
- **Never mark a draft ready, approve, dismiss a review or resolve a thread** to make a PR fit.
- **Never fix anything here.** That is `/workflow:continue-pr`.
