---
name: write-ticket
description: The only author of implementation tickets. Creates one from an intent (for file-ticket, implement-roadmap, improve-loop and the audits), updates one for a calling skill, or updates one on `@sydevs-bot revise` — answering a question, applying a correction, or reshaping it from the code. Also rechecks a held ticket and sets a hold the bot chooses. Runnable locally against an issue number.
argument-hint: '[owner/repo#N]'
disable-model-invocation: true
effort: max
allowed-tools: Bash(*), Read, Grep, Glob, Task
---

# Write ticket

Every implementation ticket is written here, whoever asked for it, so a ticket a person filed and
one the loop filed are indistinguishable and equally ready to build.
(why: docs/why.md#one-author-writes-every-implementation-ticket) The format is
`/workflow:format-ticket`. Read it first.

As a handler, **start with `/workflow:start-run` and end with `/workflow:finish-run`.** The
record's `flags.mode` names the job: `revise` or `block`. Called by another skill, the
job is `create`, or `update` for a ticket that skill must reshape. Neither has a record.

## Ground from the code

The same reads serve every mode:

- **The body** (`mcp__github__issue_read method:get`) — it is state. For `create`, the intent the
  caller gave you is the body-to-be.
- **The comments newer than the body's last edit.** This is the one handler that reads the
  thread on purpose: when the body lacks what the thread settled, the body is the bug.
  (why: docs/why.md#ground-from-the-body-never-the-thread)
- **The code.** The files the ticket names, their callers and consumers — across repos where a
  contract crosses one — the tests that cover them, and `git log` of the area. Run a targeted spec
  or the lean gate when a claim needs proof.
- **The parent goal**, when `## Goal context` links one: its body, Technical notes block
  included.

Settle every fact yourself. Only a decision a person owns may become an open question, and it
carries options and a recommendation. (why: docs/why.md#experiments-answer-facts)

## Scout the Approach

**Before you keep a new `## Approach`, or a rewrite that adds a piece the old one did not name**,
run the checkout's `worktreeSetup`, then start one `Task` with [`scout.md`](scout.md) as its
brief, and give it what its *What you get* lists. **Never give it your reasoning.** Skip it where
the Approach names only paths under `docsOnly.globs` or `findings.testGlobs`, and where
`implement-roadmap` runs you in a `Task`, which can start none. Check each thing it returns
against the code:

| It returns | Do |
| --- | --- |
| Something that already exists | The Approach names it as the thing to use or extend. |
| A claim the code disproves, in the draft or in a challenge | Correct the draft, or drop the challenge. |
| A challenge you agree with | The simpler design becomes the Approach. Name the design you dropped, and why, under `## Notes`. |
| A challenge you do not agree with | A decision, with both designs as its options and yours recommended. |

Then write `Scouted at <sha>` under `## Notes`, with the commit `origin/<base>` names. **In a
local deep pass, ask each decision at once** with `AskUserQuestion`, as `file-ticket`'s Ask steps
1 to 4 do. (why: docs/why.md#a-scout-challenges-the-plan-before-the-build)

## `create` — file a new ticket

The caller gives you a repo, one or more intents, and optionally a parent roadmap ticket and
siblings. Several intents → group them by format-ticket's join rule first. Each group is one
ticket. (why: docs/why.md#related-findings-share-a-ticket)

**A caller that passes a parent and siblings skips the home search.** That is `implement-roadmap`
filing its plan: the split is binding, and adoption already placed the existing tickets.

1. **Search for a duplicate or a home**, closed tickets and roadmap `## Decisions` included. A
   duplicate → stop, and return it instead. A **home** is an open implementation ticket in the
   same repo that the join rule says this belongs with, and that is still unapproved: no
   `@sydevs-bot implement` from a `respondTo` login, no lock, no PR, and no roadmap parent. A
   goal's `implement` approves every child, so a child is never a home. A home → rewrite its body
   to add this work (its own Approach part and criteria), post one line on it naming the source,
   and return its number. An approved or in-flight ticket is never a home. Its scope is what the
   human authorised. File new instead, and link it under `## Notes`. The run that holds a ticket
   joins work to it through start-run's table, not here.
2. **Write the body** in the implementation template, from the code: `## Approach` with
   `file:line` references naming the seam, the call sites and the tests to touch; criteria that
   are true or false; a checklist a run executes cold, which in a repo whose `.claude/workflow.json`
   declares `fixture` includes a line naming the fixture records the change needs (format-ticket's
   *Verification checklist*). A roadmap child also gets `## Goal context`
   and `## Interfaces`, and **zero open questions** — a decision goes to the parent instead (see
   Escalate). Size never shapes the body: one repo's work is one ticket, built in one session.
3. **File it** per format-ticket's "Filing from a cloud run": type, Priority, `Blocked by:` lines.
   Link it to its parent with `mcp__github__sub_issue_write`. Locally, run `file-ticket`'s
   **Ask** step on the draft first — its open questions, then the yes — and file on that yes.
4. **Return** the numbers to the caller. File nothing else in this mode.

## `update` — another skill reshapes a ticket

The caller gives a ticket and what must change: `implement-roadmap`'s replan, or its adoption of an
existing ticket. Do `revise`'s deep pass, with the caller's intent standing in for the comment. A
ticket that is locked, or has an open PR, is left as it is: return it, and say why.

## `revise` — a human spoke

The comment the record points at (`trigger.id`) is the one to act on.

| The comment | Do |
| --- | --- |
| **A question** | Answer it from source, naming the file and line. When the answer changes the ticket, make that edit in the body. |
| **An answer to an open question** (`1A`, or prose) | Tick it, move it to `## Decisions` with who and when, and fold the consequence into the body. |
| **A correction or new evidence** | Check it against source. Rewrite the affected part of the body. |
| **An instruction to grow, narrow or reshape** | Do the deep pass: rewrite the body from the code, preserving what the human wrote and correcting what the code disproves. |
| **An instruction to absorb another ticket** (`absorb #N`) | Do the deep pass with that ticket's work folded in, then close it as a duplicate with one line linking this one. Never absorb a ticket that is locked or has a PR. Say so instead. |
| **A request for work** | Do **not** implement it. Put the specification in the body, and say that `@sydevs-bot implement` starts it. (why: docs/why.md#a-request-in-prose-is-not-permission) |

Keep every unconverted `Blocked by:` line, and every `Re-check:` and `Sentry:` line. Add a
`Blocked by:` line when the code shows a dependency the ticket missed. Set a Priority where the
ticket has none; a Priority the reviewer set stands. **Update the ticket itself** — agreeing to a
change in a reply while the body still states the old thing has not done the job.

Work in one repo stays one ticket, however large it grows (format-ticket's *One ticket per repo*).
Work that turns out to span repos, with no roadmap parent, means the request was roadmap-sized:
promote it.

### Promote

A `Feature` or `Task` that needs a product decision, or spans more than one repo, is a goal.
Never promote a `Bug`, and never promote a roadmap child — escalate instead.

1. Put the technical draft in the Technical notes block at the end of the new body
   (format-ticket).
2. Rewrite the body in the roadmap template, in plain language, with each decision as options and
   a recommendation.
3. Set type `Roadmap` with `mcp__github__issue_write`, and say so in your summary comment.

The dispatcher then routes the ticket to `revise-roadmap`.

## `block` — a human said `block until <reason>` or `block <reason>`

Turn the reason into one of two things the dispatcher can wait on without a session:

- **Another ticket** → a `Blocked by:` line naming it. The ticket comes back when it closes.
- **Anything else** → a `Hold Until` date within `issueFields.holdUntil.maxHorizonDays`, at the
  soonest moment the condition could plausibly have changed, and the reason written into the body
  under `## Notes` as `Held until <date>: <what to check>`. A date the person named is the date.

Then one comment naming which, and what will be checked. Nothing rechecks it for you: when the date
passes the ticket is the person's again, with the reason in its body.
(why: docs/why.md#a-hold-is-a-date-not-a-recheck)

## Escalate

On a ticket whose `## Goal context` links a roadmap parent, a decision never stays on the child:

1. Add it to the parent's `## Open questions` in plain language, with options and a
   recommendation, linking the child.
2. On the child, link the parent's question in place of an answer.
3. End your comment on the child with `<!-- sydevs-request {"escalated":true} -->`. The
   dispatcher then makes the parent Awaiting.

(why: docs/why.md#a-late-decision-goes-to-the-goal)

## Then

**One summary comment**, inside `writing.budgets.comment`, with `identity.commentMarker`: the
answer, or what changed and why. Name every ticket you filed or promoted.

## Hard rules

- **Never branch, commit, or push**, except the docs or test PR start-run routes an incidental
  finding to. This skill writes prose.
- **Never widen a docs fix into code.** A guard test that would have caught the drift is
  test-only: its own PR, as start-run routes it. (why: docs/why.md#a-docs-fix-is-a-pr-not-a-ticket)
- **Never change the title's type silently.** Say so in the comment.
- **Never write state** (start-run's list). Actions owns it.
- **Never leave a fact as an open question, or a decision without options.**
- **Never cap or drop an incidental finding.** start-run routes it: a docs- or test-only fix to a
  PR, anything else a ticket filed in `create` mode. On a docs ticket you are
  revising, every docs finding in its repo is a line in it.
- **A request in the thread is not permission to implement.** Say that `@sydevs-bot implement`
  starts work.
