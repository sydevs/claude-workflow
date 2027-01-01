---
name: start-feature
description: Plan something larger with deep questioning, then build it here or file a ticket.
argument-hint: '[an idea, a ticket or a goal]'
disable-model-invocation: true
allowed-tools: Bash(git fetch:*), Bash(git worktree add:*), Bash(git status:*), Bash(git log:*), Bash(git diff:*), Bash(gh issue view:*), Bash(gh pr list:*), Bash(gh pr view:*), Bash(gh search:*), Bash(bash *lib/dev-server.sh*), Read, Grep, Glob, Task, WebFetch, WebSearch, Skill, AskUserQuestion, EnterWorktree
---

# Start a feature

Read `/workflow:shared-local-session` first. It says how you ask, build, show and push.

**Write no code until the plan is agreed**: by the answers to your questions, or by a yes to its
outline when you asked none.

## 1. Research before the first question

The request is a proposal, not a specification.

- What exists already: the code, what the platform does on its own, installed libraries.
- What was decided before: merged and closed PRs, tickets, each goal's `## Decisions`, the repo's
  guides, `docs/why.md` in `claude-workflow`.
- Which repos it reaches, by the contracts in the workspace `CLAUDE.md`.

Then say what you found, where the idea is weak, and what simpler thing would give most of it.

## 2. Interview

- **Ask in rounds.** A round holds only questions whose prerequisites are settled, so an answer never
  makes another question in it pointless.
- **Cover what applies**, and leave out the rest: who uses it and what they see; side effects; stored
  data and its migration; the other repos and their merge order; released versions of the mobile app;
  languages; accessibility; empty and failed states; running cost; what is not included.
- **Challenge an answer** that conflicts with the code or with an earlier one, and show the conflict.
- **A question back is a fact to find**, then the same question again with what you learned.
- **Keep going until nothing is open.** Never answer for them, and never take silence as a yes.
- **The last round also asks where it is built** (step 4). With nothing else to ask, that is one
  question: the plan's outline in a few lines, where it is built, and yes or what to change.

## 3. Write the plan

Save it under `.plans/` in the workspace folder, outside every repo: the outcome, what changes in each
repo, the merge order, the decisions with their reasons, what is not included, and how it will be
checked. Show a summary of ten lines at most, then build.

## 4. Where it is built

Recommend one by size and number of repos:

- **Here**, the default: they see it as it grows, and this session stays busy.
- **By the loop**: read `../file-ticket/SKILL.md`, from this skill's base directory, and follow it
  with the plan. Nothing is seen until the previews are up.
  Better for wide work with no look to settle. Never in a repo missing from `loop-config.json` →
  `repos`.

## 5. Build here

Show each part they can look at as soon as it runs, not all at the end. Then ship it as *How it
ships* says.
**When the build shows a decision was wrong, stop and ask.** Update the plan with what changed.
