---
name: loop-address-review
description: Answer every open thread on one PR, build what the reviewer asked for, and push. Fired by the dispatcher.
argument-hint: '[owner/repo#N]'
disable-model-invocation: true
effort: max
user-invocable: false
allowed-tools: Bash(*), Read, Edit, Write, Grep, Glob, Task
---

# Address review

One PR. Every thread that waits on us gets a reply, a commit or both. Then the branch is pushed
and the run ends. **Start with `/workflow:shared-start-run` and end with
`/workflow:shared-finish-run`.**

## Reads

- The PR read (shared-start-run step 3) — open, head branch, base, author, `mergeable`, `comments`.
- `gh api repos/<org>/<repo>/pulls/<n>/ccr/review_threads` — each thread's `resolved`, `path`,
  `line` and `comment_ids`. A root is a comment with `in_reply_to_id == null` in `gh api
  --paginate "repos/<org>/<repo>/pulls/<n>/comments?per_page=100" --jq '.[] |
  {id, in_reply_to_id, login: .user.login, path, line, body}'`. `comment_ids` says which thread
  it belongs to.
- `gh api --paginate "repos/<org>/<repo>/pulls/<n>/reviews?per_page=100" --jq '.[] | {login:
  .user.login, state, submitted_at, body}'` — every review's **body** as well as its state.
- `gh api "repos/<org>/<repo>/issues/<n>/comments?per_page=<small>&page=<last>" --jq '.[] |
  {login: .user.login, created_at, body}'` — **the newest page only**, the page computed from
  `comments`.
- The linked ticket's body, for scope. Then `git fetch origin <base> <branch>` and the touched files.

## Merge the base first

**Before any thread, merge `origin/<base>` into the branch when the branch is behind it.** Every
run on a PR you can push to, asked or not, so each fix is built on the current base and the lean gate tests the merged
result. A merge commit only, resolved as `resolve-conflicts` steps 2-4 say: both sides' intent,
both behaviours kept. **Push the merge only with other work, or when it resolved a conflict.** A
clean merge with nothing else to push stays local: pushing it alone re-runs CI and asks nobody
anything new. In the summary comment a clean merge gets one line, and a resolved conflict gets a
line per hunk whose choice was not obvious.
**On a semantic conflict, `git merge --abort`**, ask in shared-format-ticket's options shape, and address
the threads on the unmerged branch.
(why: docs/why.md#every-revision-starts-from-the-current-base)

## Red CI too (`flags.mode: "repair-ci"`)

Before the push, fix CI by `loop-fix-ci/SKILL.md`, read by path: the failing log as its *Reads*
say, then *Do* steps 2 to 4, in one `fix(ci):` commit. Its stop rules do not end this run: cannot
fix it → say so in the summary comment, and push the thread work anyway.
(why: docs/why.md#address-review-repairs-red-ci)

## What counts as a thread to address

Any one of these, and nothing else:

- an unresolved thread whose last comment comes from a login in `assignment.respondTo`,
- an unresolved thread the own login rooted, with no reply — the adversarial review. A root
  carrying `review.questionMarker` is a question thread instead: it waits on the person, and
  becomes work only once they reply,
- **a review body** from a login in `assignment.respondTo`, non-empty, submitted after the own
  login's last comment. Each distinct point in it is one item. General feedback lives here as
  often as in file threads — a review whose body you skip is a review you ignored.
- the newest conversation comment comes from a login in `assignment.respondTo`, is newer than
  the own login's last comment, and mentions `dispatch.commandPrefix` with any verb but
  `review` or its alias. An unmentioned comment is the reviewer talking to the PR, not to you.
  (why: docs/why.md#a-bot-pr-answers-a-mention-or-a-review)

A preview-URL, coverage, or CI bot sits off the allowlist. None of them starts a revision.
(why: docs/why.md#respondto-is-an-allowlist) **Actions filtered the trigger. You still filter
every thread.** The one exception points inward: the own-rooted threads are the critic's, and
they are work. Comment type and thread root together are the key.

## The reviewer's ask is the spec

**A human reviewer's ask is built on this PR** — a fix, a redesign, a wider scope, the same fix
across the system. The PR is done when it meets the ticket and every ask, not when its code works.
Never rebut an ask on scope, size or design, never call the PR proven to merge first, and never
defer an ask to a follow-up. (why: docs/why.md#the-reviewers-ask-is-the-spec)

- **An ask that adds or changes a requirement** goes into the ticket's `## Acceptance criteria`
  as shared-format-ticket's review line, in the same run. A small fix does not.
- **A strong case that part of an ask belongs in its own ticket** — little connective tissue
  with this PR, a size that dwarfs it, work in another repo, or a decision the goal owns — is the
  reviewer's call, never yours. Build nothing for that part yet. Propose the ticket in a review
  comment: a reply in their thread, or a question thread (`/workflow:finalize-pr` step 7c) for a
  review-body point. Say what the ticket would hold, then give shared-format-ticket's options, your
  recommendation first, each with its implications. Recommend *A* when the part sits in code this
  PR touches (why: docs/why.md#a-refactor-where-the-diff-works-is-in-scope):
  - *A — build it in this PR:* what it adds to the diff and the review, and what it delays.
  - *B — file it as its own ticket:* what merges without it, what stays inconsistent until it
    ships, and that it needs its own `implement`.

  Leave the thread open, and build every other ask meanwhile. The open thread holds the merge.
  In another repo, *A* means that repo's sibling PR on the same goal.
- **Too much for this run** → push what is built, and reply only to the threads it finishes.
  End the summary comment with what remains, then `<!-- sydevs-request {"continue":true} -->`:
  the dispatcher starts the next run at once. Never answer a thread with a promise.

## Per thread

| Decision | Do |
| --- | --- |
| **Adopt** | One commit per thread, `fix(<scope>): <thread in five words>`, built by `loop-implement-ticket/ladder.md` and the profile's *Values, ranked*. Reply in the thread: what changed and the SHA, inside `writing.budgets.reviewReply`. **Resolve the thread.** |
| **Rebut a fact** | Only when the ask rests on a premise the code disproves. Reply with the evidence — a file and line, or the ticket line it satisfies. **On a human's thread, leave it open.** Only they settle it. |
| **Rebut the critic** | On a thread the own login rooted, any point may be rebutted with evidence. **Resolve it:** your evidence settles a bot's point. (why: docs/why.md#a-rebutted-critic-thread-is-resolved) A thread led by **Streamline** or **Cleanup** is rebutted only by a fact its sketch breaks — a caller, a test, an item on the ladder's *Never remove* list — never by a preference for the shape you built. A test that pins the old behaviour never rebuts a **Bug**: fix both. A **Streamline**, **Cleanup** or **Wording** that would change what somebody sees is a trade-off, and so is any part of a **Bug** its quoted rule does not call for: build nothing, and treat it as **Ambiguous**. (why: docs/why.md#a-fresh-streamliner-justifies-every-new-piece) |
| **An answer to a question thread** | Build the chosen option in one commit, or keep the built one. Reply with the SHA, or that the built option stands. **Resolve the thread.** |
| **An answer to a ticket proposal** | *A* → build it here, and add it to the ticket's criteria as a review line. *B* → file it through `loop-write-ticket` in `create` mode, and link it under the PR's `## Notes for reviewer`. Reply with the SHA or the new ticket. **Resolve the thread.** |
| **Ambiguous** | **Ask. Do not guess.** Reply with the question in shared-format-ticket's options shape: each option with what it implies, your recommendation first. Leave it open — on the critic's thread too, but only for a question the reviewer must answer, never for visibility. |

Reply with `gh api -X POST repos/<org>/<repo>/pulls/<n>/comments/<root id>/replies -F
body=@reply.md --jq .html_url`. Resolve with `gh api -X POST
repos/<org>/<repo>/pulls/<n>/ccr/comments/<root id>/resolve --silent`.
(why: docs/why.md#github-is-gh-api-rest)

On a docs PR, every docs point in its repo is this PR's. Adopt it.
(why: docs/why.md#a-docs-fix-is-a-pr-not-a-ticket)

A thread with a reply from the own login newer than its last human comment is already handled.
Skip it. A review body is handled once a summary comment from the own login is newer than its
`submitted_at`. Those two rules are what make a resumed run safe.

**A review body has no thread to reply in.** Adopt, rebut or ask exactly as for a thread, one
commit per adopted point, and answer every point in step 6's summary comment: quote it, then give
the SHA or the evidence. An ask becomes a question thread on the line it concerns
(`/workflow:finalize-pr` step 7c), and the summary links it.

## Then

1. Security review, when the push touches `securityReview.triggerPattern`
   (`/workflow:finalize-pr` step 3). A reviewer's ask can widen `allowed-tools` too.
2. Lean gate, from `.claude/workflow.json` (`/workflow:finalize-pr` step 4).
3. Docs sync (`/workflow:finalize-pr` step 5).
4. Push where `flags.push` says (shared-start-run). Never force-push. Never rebase.
5. Refresh the PR title and body **where this push made either one false**, as `pr-template.md`'s
   *Refresh* says — a `## Change outline` view the new commits contradict is false, and
   `review-pr` step 2 reads it first.
6. **One summary comment**, inside `writing.budgets.comment`: adopted, rebutted, asked — each
   linking its thread, or quoting its review-body point — with `identity.commentMarker`. **A revision that pushes and says nothing
   is invisible.** The comment is what Actions and the reviewer read.

**Push and stop.** Actions reads CI when it completes. (why: docs/why.md#push-and-end)

## Someone else's PR

The branch decides, not the author. `flags.push` `direct` or `relay`: build every ask on this PR,
exactly as on your own. `none`: **answer every thread**, adopting or pushing back with evidence in
one summary comment, and build nothing. Never a second PR for the asks.
(why: docs/why.md#the-branch-decides-where-a-session-pushes)

## Hard rules

- **Never start a new review thread**, except a question thread. That channel belongs to
  `review-pr` alone. Reply inside existing threads only.
  (why: docs/why.md#a-pr-question-is-a-thread-on-the-line)
- **Never `APPROVE` or `REQUEST_CHANGES`.** (why: docs/why.md#reviews-are-comment-only)
- **Never force-push, rebase, or squash history.**
- **Never write state** (shared-start-run's list). Actions owns it.
- **Never wait for CI.** Push and end.
