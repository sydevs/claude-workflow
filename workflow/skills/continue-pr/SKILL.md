---
name: continue-pr
description: Pick up a pull request that is already open. Runs it on your machine with links to what it changes, then works on what you ask.
argument-hint: '[PR link, or nothing for this branch]'
disable-model-invocation: true
allowed-tools: Bash(git fetch:*), Bash(git worktree add:*), Bash(git worktree list:*), Bash(git status:*), Bash(git log:*), Bash(git diff:*), Bash(gh pr view:*), Bash(gh pr diff:*), Bash(gh pr list:*), Bash(bash *lib/dev-server.sh*), Read, Grep, Glob, Task, Skill, AskUserQuestion, EnterWorktree
---

# Continue a pull request

Read `/workflow:shared-local-session` first. It says how you ask, build, show and push.

## 1. Get the current branch

- **Stop if the PR carries `labels.lock`** from `loop-config.json` (`bot:working`): a loop session is
  pushing to it. Say so, and offer to show what is there.
- **Fetch before anything else, and again before each push.** The loop pushes to PR branches, so a
  local copy goes stale in minutes. Work in the branch's worktree, or make one from
  `origin/<branch>`. Merge the remote in when it moved. Never force-push.
- **Name what the loop added that nobody asked for.** Read its commits since the person last looked.
- Read the PR body, its unresolved threads and the ticket it closes.

## 2. Show it

Start it and link to what the PR changes. Then say in a few lines: what it does, whether it is a draft
(the loop's turn) or ready (a person's turn), and what it waits on.

**Then stop.** Opening a PR is not a request to change it.

## 3. Do what they ask, and only that

| Asked for | Do |
| --- | --- |
| A change | Build it and show it. |
| Failing CI | Read the failing log, reproduce it, fix the cause. Never re-run a red check in hope. |
| Conflicts | Merge the base. Keep what both sides meant, and ask where they contradict. |
| Review threads | Take each one: fix it, or say with evidence why not. Ask about a real choice. |
| A review | Give a fresh `Task` agent the diff and the checks in `${CLAUDE_PLUGIN_ROOT:-<claude-workflow>/workflow}/skills/loop-review-pr/SKILL.md`, and nothing of this conversation. It posts nothing. Fix the clear findings and ask about the rest. |

- **Reply to each thread you settled and resolve it.** A reply from a person left open reads as work
  for the loop. (why: docs/why.md#draft-is-the-prs-baton)
- **Check what merged since the PR opened.** If `main` now does something another way, follow it.
- **The person wants the loop to stay off it** → `@sydevs-bot hold` adds the `paused` label. Offer it,
  and post it only on their yes.

## 4. Push

`/workflow:finalize-pr` merges the base, shows a visible change again, pushes, and rewrites the title
and body to match what the PR now does.
