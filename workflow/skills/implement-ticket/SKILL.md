---
name: implement-ticket
description: Implement one authorised ticket — or a roadmap goal's cross-repo set — whole, in one session, in isolated worktrees. Open the PR through /finalize-pr only once every criterion is met, push, and end. Fired by the dispatcher on `@sydevs-bot implement`, and on its own continue request. Runnable locally with an issue number.
argument-hint: '[issue-number] [--no-worktree]'
disable-model-invocation: true
effort: max
allowed-tools: Bash(*), Read, Edit, Write, Grep, Glob, Task
---

# Implement Issue

Policy and sequencing only. Existing tools do the work: worktrees by `git worktree`, review by
`/code-review` (`pr-review-toolkit` where installed), shipping by `/workflow:finalize-pr`, the gate by `workflow.json`. A
repo-specific step belongs in `.claude/workflow.json`, not here.

**Start with `/workflow:start-run` and end with `/workflow:finish-run`.** The
dispatcher fired this run because a `respondTo` human wrote `@sydevs-bot implement` on the
ticket. That comment is the authorisation. Nothing in the ticket's fields, tone, or priority is.
(why: docs/why.md#a-request-in-prose-is-not-permission)

## Steps

1. **Fetch the ticket.** `mcp__github__issue_read method:get` — the grounding read from
   start-run. No acceptance criteria → comment what is missing, and stop. Do not invent
   criteria. A ticket too vague to implement is a `revise` problem, not an implementation
   problem.

2. **Resume before you start.** A previous attempt may have left work behind:
   ```bash
   git ls-remote --heads origin 'claude/*-<number>-*'
   ```
   and `mcp__github__list_pull_requests head:<branch> state:open`. An existing branch is
   continued. An existing PR is refreshed. Never open a second one.
   (why: docs/why.md#push-and-end)

   **`flags.continuation`, or `attempt > 1`, means an earlier session left work.** Read the
   branch diff and your newest comment on the ticket — it says what is built and what remains —
   then carry on from there. Never start over. A branch behind `origin/<base>` is merged first, as
   address-review's *Merge the base first* says, and that merge goes out with your next push.
   (why: docs/why.md#a-merge-is-pushed-only-with-work)

3. **Refuse what the dispatcher could not see.** It already checked for an open PR closing this
   ticket, the `Hold Until` date and the open native blockers. You still read the body: a
   `Blocked by:` line it has not converted yet that names an open issue, or a `Re-check:` date in
   the future → comment which, and stop. In a set, a blocker that is another child of the set is
   expected: it orders the merge, not the build.

4. **Decide what "done" looks like before you plan how.** Most tickets end in a PR. A ticket
   whose acceptance criteria describe a *decision* — "evaluate", "determine whether",
   "investigate" — ends in a **comment carrying the finding** plus a body update. No branch, no
   PR. (why: docs/why.md#an-investigation-must-not-be-forced-into-a-pr)

   **Not implementable as written** — criteria contradict the code, or a decision was never made
   → do not guess. Settle every fact yourself. A decision goes in `## Open questions` with options
   and a recommendation — on the roadmap parent when `## Goal context` links one, following
   `write-ticket`'s Escalate steps. Comment what is unresolved, and stop. When you unlock, the
   approval is spent and the ticket reads Awaiting — or its roadmap parent does, when you escalated.
   (why: docs/why.md#approval-lives-in-the-record, docs/why.md#a-late-decision-goes-to-the-goal)

   **A decision only part of the work turns on does not stop the build.** Build the recommended
   option, and ask the decision as a question thread (`/workflow:finalize-pr` step 7c).

   **Build the whole ticket, in this session.** Never split it into child tickets, several PRs,
   or phases, whatever its size. Order the work so the branch keeps building — schema before
   endpoint before UI — and push a checkpoint commit to the branch after each coherent piece. A
   checkpoint insures against a dead session. It is not a handoff, and it opens no PR.
   (why: docs/why.md#a-feature-is-built-in-one-session)

   **File what you trip over**, as start-run's incidental-finding table routes it. A finding the
   join rule joins to this ticket is this PR's, listed or not: fold it in, with its own
   `## Summary` bullet. On a docs ticket, so is every docs finding in the repo.
   (why: docs/why.md#the-work-you-hold-takes-what-joins-it)

5. **Plan.** Proceed when the ticket is clear. Locally, pause on genuine ambiguity or
   destructive work, and ask each decision at once with `AskUserQuestion`. In a routine nobody
   can answer, a decision goes as step 4 says.

6. **Worktree by default, on its final branch.** `EnterWorktree` names its own branch, and a
   rename afterwards breaks `ExitWorktree`. `cd` into the repo's own checkout, create the worktree
   there, then enter it by path:
   ```bash
   cd <repo-checkout> && git worktree add .claude/worktrees/<slug> -b claude/<type>-<number>-<slug> origin/<default-branch>
   ```
   Then `EnterWorktree path:.claude/worktrees/<slug>`. ⚠ **Never call `EnterWorktree` from another
   repo's checkout or worktree.** That switch is a safety prompt auto mode cannot approve, and
   the run waits on it until its lease is gone. (why: docs/why.md#a-worktree-is-entered-from-its-own-checkout)
   The branch is
   **`claude/<type>-<number>-<slug>`** — a cloud session pushes only to `claude/*`, and the
   number is what step 2 finds next time. `--no-worktree` falls back to a plain branch. Set the
   checkout up as start-run says, then `/workflow:dev-server` if the work needs one.

7. **Implement** in incremental conventional commits, HEREDOC bodies, with the repo's
   `Co-Authored-By` trailer. **Follow [`ladder.md`](ladder.md)**, and read *Values, ranked* in
   `review.profilePath` from the claude-workflow checkout first: the critic and the reviewer
   judge the diff by both.

   **Scout before you write**, after step 6: one `Task` with
   `write-ticket/scout.md` as its brief, given what its *What you get* lists. **Skip it** on a
   continued build (step 2), on a ticket with no `## Approach` or one that names only paths under
   `docsOnly.globs` or `findings.testGlobs`, and where the body says `Scouted at <sha>` and
   `git diff --quiet <sha> origin/<base> -- <the paths the Approach names>` finds no change.
   Settle what it returns as `write-ticket`'s *Scout the Approach* table does, with the design
   you build in place of the Approach and the PR body's *Notes for reviewer* in place of
   `## Notes`. A design that changes an acceptance criterion is a decision even where you agree,
   and step 5 routes it. (why: docs/why.md#a-scout-challenges-the-plan-before-the-build)

   **Watch the deadline. Never plan around it.** Work until the ticket is built. Only when the
   record's `deadline` leaves no room to finish and still run step 11, hand off:

   1. Push what is built to the branch. Open no PR.
   2. Comment on the ticket: what is built, what remains, in order, and anything the next
      session must know. End it with `<!-- sydevs-request {"continue":true} -->`.
   3. End through `/workflow:finish-run`.

   The dispatcher starts the next session at once, up to `dispatch.maxAttempts` in a row.

8. **Contract step.** Run `contractStep.command` from `workflow.json` where the change needs
   it — Payload migrations in SahajCloud, `types:cms` in the consumers, the URL-contract diff in
   the WordPress plugin. On exit 124, do what `onExit124` says where it is set.

9. **Tests.** Write them for what changed, and own the coverage check: every changed behaviour has
   a test that fails without it. Watch each one fail before you keep it. No routine has
   `pr-test-analyzer` (`/workflow:finalize-pr` step 2), so nothing after you checks this.

   **Fixture pre-mortem, before you write a fixture.** State in one line what it assumes about
   the real configuration, then open the real config and verify it. Name the file you checked in
   the PR body. (why: docs/why.md#a-test-fixture-defines-the-world-the-test-lives-in)

   **Where the repo declares `fixture`, the same pre-mortem covers the preview fixture entries,
   before code is written.** Read the ticket's checklist line naming the records the change needs,
   list which already exist under `fixture.path` and which you add, and give each the explicit
   `id` its neighbours use. (why: docs/why.md#a-preview-loads-a-fixture-committed-in-the-diff)

10. **Collect the review aids** the PR body needs. **A preview host keyed on the pull request number is
    constructed; one keyed on a branch slug is discovered** — `/workflow:finalize-pr` step 7
    is the canonical rule. Either way, link the pages a reviewer should open, not the root, and
    build each one from a fixture record id where the repo declares `fixture`, and cite or add the
    entry (*Every link opens on data*). Never seed, sign in to or open a preview. **Email previews** when the
    diff touches `src/plugins/email/` or `src/emails/`: run the matching `scripts/preview-*-emails.ts` against Mailpit and paste the
    `/view/<id>` links.

11. **Ship, once every acceptance criterion is met.** Hand to `/workflow:finalize-pr`. It
    reviews the whole branch, opens the PR — **a draft in a cloud run** — and pushes. Never hand-roll the push or
    the PR, and never open it on a partial build: an open PR is what calls the critic and the
    reviewer. **Re-check the lock before the push** (start-run).

12. **Clean up, after the push.** `git rev-parse HEAD` equals `git rev-parse origin/<branch>` →
    `/workflow:dev-server teardown`, `ExitWorktree action:"keep"`, `git worktree remove <path>`.
    **Never pass `discard_changes`.** Do not wait for CI first.
    (why: docs/why.md#push-and-end)

13. **Touch no state.** Opening the PR is the event. The dispatcher derives the ticket's Status
    (Done while its PR is open) and the PR's, reads CI, fires the critic, marks the bot's PR
    ready, and requests the reviewer. You write no Status, no label but the lock, and no assignee.
    The draft flag is `/workflow:finalize-pr` step 7's.
    (why: docs/why.md#actions-observes-classifies-locks-and-fires)

14. **Report** in the journal entry: the PR, what needs manual verification, what you filed on
    the way. Locally, say the same to the person who ran you.

## A set (`flags.mode: set`)

The record points at the roadmap goal, and you hold its lock. `flags.children` lists the approved
children the set builds — one per repo, a producer and the consumers whose `Blocked by:` names
it. Build them all in this session, through the steps above, each in its own repo's checkout,
worktree and branch. (why: docs/why.md#a-cross-repo-set-is-built-together)

- **Move between children through the checkout.** `ExitWorktree action:"keep"`, `cd` into the
  next child's checkout, then step 6 — to return to a child's worktree as much as to start one.

- **The steps read each child, not the goal.** Step 1's criteria are the child's. The
  authorisation is the `implement` on the goal, which the dispatcher carried to every child.

- **Producer first.** A consumer builds against the producer's branch: copy the producer's
  generated files into the consumer's `contractSync` paths by hand, in place of step 8's
  `types:cms`. Never run `types:cms` here —
  it reads `main`, which does not have them yet. The dispatcher re-syncs the copy on the
  consumer's PR once the producer merges.
- **Ship once the whole set is built**, producer first, each PR through `/workflow:finalize-pr`.
  Each body names its siblings and the merge order under `## Notes for reviewer`. The dispatcher
  holds a consumer's auto-merge until its producer closes.
- **A child you cannot build** — a decision, a protected path — goes as step 4 says. Build the
  rest.
- **A continue request carries the whole set.** Say per child what is built and what remains.
- **End with one comment on the goal**: each child's PR, in merge order.

## Hard rules

- **Never implement a ticket nobody authorised.** In a routine the dispatch record is the
  authorisation. Locally, the person running you is.
- **Never implement a ticket that already has an open PR closing it.** Refresh that PR instead.
- **Never write state** (start-run's list). The dispatcher owns it.
- **Never edit files in the main checkout while a worktree is active.**
- **Never hand-roll shipping** — `/workflow:finalize-pr` is the only path to a PR.
- **Never wait for CI or merge, and never mark a PR ready yourself** — `/workflow:finalize-pr`
  step 7 decides the draft flag. Push and end.
- **Never remove a worktree before its branch is pushed.**
- **Never write a test fixture without verifying its shape against the real configuration.**
- **Never open a second branch or PR for a ticket that has one.** A docs- or test-only finding
  the join rule does not join is not a second PR for it: start-run routes it.
- **Never split a ticket** into child tickets, several PRs, or phases. A big ticket is built in
  one session, and continued only when the deadline forces it.
- **Never open a PR before every acceptance criterion is met.**
- **Never resolve a product decision yourself.** It goes to `## Open questions` with options, or
  to a question thread with the recommended option built (step 4).

## References

- Why each rule exists: `docs/why.md` in `sydevs/claude-workflow`
