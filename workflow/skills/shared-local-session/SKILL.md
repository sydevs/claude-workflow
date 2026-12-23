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
- **A branch already pushed is fetched before each change.** The loop pushes to it between your
  turns. The `pull-pushed-branch` hook fast-forwards a clean copy. Otherwise merge
  `origin/<branch>` before you edit, and never force-push.

## What you ask

- **Settle every fact yourself**: code, docs, GitHub, the web, a quick experiment. Ask only a
  decision a person owns.
- **Ask with `AskUserQuestion`**, at most four questions a call. The person may see only the question,
  so put what you found and why it matters inside it. Give each option what it costs or rules out.
  Put the one you recommend first, marked `(Recommended)`.
- **Production data is always asked about**, record by record: the field, its value now and the new
  one. Reading production, and how you lay out code, are not.
- **A link in a question can be neither clicked nor copied**, and a hook refuses one. Put it in the
  message text right before the question.
- **Questions you asked are the approval.** Once they are answered, build. Never ask for a yes
  to start.

## How you build

- **Reuse before you add**: the repo's own components and helpers, a platform built-in, an installed
  library. Each new file and function must earn its place. Delete what the change makes unused.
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
- **Push only through `/workflow:finalize-pr`**. Running it is the signal to push. Tell it what the
  person has already seen and accepted, and each choice they settled, with what it traded off.
- **Never watch CI, and never offer to.** The loop repairs, reviews and marks the PR ready.

## How you finish

Say which PRs are open, what order they merge in and which can merge side by side, and what the person
still has to do. Nothing left → say so in one line.
