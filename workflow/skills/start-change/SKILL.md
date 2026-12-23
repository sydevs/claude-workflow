---
name: start-change
description: Start a small change or fix a bug, from a few words or a ticket link. You see it running before anything is pushed.
argument-hint: '[what to change, or a ticket link]'
disable-model-invocation: true
allowed-tools: Bash(git fetch:*), Bash(git worktree add:*), Bash(git status:*), Bash(git log:*), Bash(git diff:*), Bash(gh issue view:*), Bash(gh pr list:*), Bash(gh pr view:*), Bash(bash *lib/dev-server.sh*), Read, Grep, Glob, Skill, AskUserQuestion, EnterWorktree
---

# Start a change

Read `/workflow:shared-local-session` first. It says how you ask, build, show and push.

## 1. Understand it

- **A ticket link**: read it and its thread. If an open PR already closes it, say so and stop. Its PR
  body closes it with `Closes #N`.
- **Anything else**: the words are the request. Search open and recently merged PRs for the same work.
- Read the code it touches before you say anything about it.

## 2. Ask only if it hides a choice

A choice is a trade-off, a side effect they may not expect, a change to stored data, or a second repo.

- **One or more** → say in a few bullets what will change, then ask. Build on the answers.
- **None** → build now. State what you assumed when you show the links.
- **Larger than it looked** (several open decisions, or a design to agree) → say why, and suggest
  `/workflow:start-feature`. Carry on here if they prefer.

## 3. A bug: find the cause before the fix

1. Look for it in Sentry when the Sentry tools are available: how often, since when, which release.
   Without them, say it was not checked.
2. Reproduce it. **If you cannot, stop**: say what you tried and ask for what is missing. Never guess
   at a fix.
3. State the cause in one sentence that explains every symptom.
4. Write a test that fails because of it, then fix it.
5. Look for the same mistake elsewhere, and fix those too.

## 4. Build, show, adjust, push

Build it, run the checks for what you touched, and ship it as `/workflow:shared-local-session`'s *How
it ships* says. **Nothing visible changed → `/workflow:finalize-pr` now, with no question.**
