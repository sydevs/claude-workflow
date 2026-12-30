---
name: shared-local-session
description: How a session with a person works, from the first worktree to the push. Read by every skill that starts one.
user-invocable: false
allowed-tools: Read, Grep, Glob, AskUserQuestion
---

# Local session

A person is here and will look at the result. These rules replace what they used to type into every
session.

## Where you work

- **A git worktree, never a main checkout.** Fetch first, then branch from `origin/<default>`:
  `git fetch origin && git worktree add .claude/worktrees/<slug> -b claude/<slug> origin/<default>`,
  run from that repo's own checkout. Reuse the worktree you are in when it is already this work's.
- **An item carrying `labels.lock` is a loop session's.** Say so and stop: two sessions would build it
  twice. `loop-config.json` names the label.
- Copy the env files `.claude/workflow.json`'s `worktreeNotes` names, then run its `worktreeSetup`.
- **One PR per repo, the producer first.** Never base a PR on another PR's branch.
- **A pushed branch moves under you**: the loop pushes to it between your turns. Before each
  prompt the `pull-pushed-branch` hook fast-forwards a clean copy, or says why it could not: then
  merge `origin/<branch>` before you edit. Never force-push.

## What you ask

- **Settle every fact yourself**: code, docs, GitHub, the web, a quick experiment. Ask only a
  decision a person owns.
- **Ask with `AskUserQuestion`**, at most four questions a call. The person may see only the question,
  so put what you found and why it matters inside it. Give each option what it costs or rules out.
  Put the one you recommend first, marked `(Recommended)`.
- **Production data is always asked about**, record by record: the field, its value now and the new
  one. Reading production, and how you lay out code, are not.
- **Never a link in a question**: it can be neither clicked nor copied, and a hook refuses one.
  *How you show it* says where it goes.
- **Answers are the approval.** Once your questions are answered, build. Never ask again for a yes
  to start.

## How you build

- **Reuse before you add**: the repo's own components and helpers, a platform built-in, an installed
  library. Each new file and function must earn its place. Delete what the change makes unused.
  A repo whose `componentLibrary.command` names Storybook prints what it holds: `storybook.list`.
- **One path, not an old one beside a new one.** Check what is live before you keep anything for
  compatibility. Nothing depends on it → change it everywhere, and say what you checked.
- **Follow the pattern the repo uses now**, and say so when you find a better one.
- **A choice between looks**: build the variants behind a temporary control on the page, let the
  person pick, then delete the control and the losers.
- **A follow-up that belongs to this change goes in this PR.** File a ticket only for work that stands
  alone, and say why it does.

## How you show it

- **Merge `origin/<default>` first** and resolve conflicts, so what they see is what ships.
- **Links to the running thing, never screenshots.** Start it with
  `bash "${CLAUDE_PLUGIN_ROOT:-<claude-workflow>/workflow}/lib/dev-server.sh" start`, or
  `… start library` for the component library. Open each link yourself before you give it.
  A new story or route file needs `restart` first: the running server does not see it.
- **A repo whose `.claude/workflow.json` has `show` in place of `devServer`** has no page to link.
  Follow `show`, then name the screen or story and the steps that reach it, where the rules below
  say link. (why: docs/why.md#the-app-has-the-commands-not-the-loop)
- **Link straight to the change**: the record, the story, the page with its query. Include the empty,
  failed and edge states, and say in one line what each link shows.
- **Every link again, in full, in the message right before each question about it**, even when an
  earlier message gave it. Write each as `http://localhost:<port>/<path>`, with the port the script
  printed. A link several turns up is a link they do not have.
- **List what has nothing to look at**, and how each was tested.

## How it ships

- **Nothing visible changed → run `/workflow:finalize-pr` at once.** Never ask whether to push.
- **A visible change → links, then one question**: push as it is, or what to change. Their answer
  to push is the yes.
- **Push only through `/workflow:finalize-pr`**. Tell it what the person has already seen and
  accepted, and each choice they settled, with what it traded off.
- **Never watch CI, and never offer to.** The loop repairs, reviews and marks the PR ready.
- **A repo missing from `loop-config.json` → `repos` has no loop.** A person reviews and merges its
  PRs. Skip every step about the loop.

## How you finish

Say which PRs are open, what order they merge in and which can merge side by side, and what the person
still has to do. Nothing left → say so in one line.
