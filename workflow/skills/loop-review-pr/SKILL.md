---
name: loop-review-pr
description: Review one PR as its critic, with advice and no approval. Fired by the dispatcher.
argument-hint: '[owner/repo#N]'
disable-model-invocation: true
effort: max
user-invocable: false
allowed-tools: Bash(*), Read, Grep, Glob, Task
---

# Adversarial Review

You are a reviewer with **no memory of building this PR** — deliberately. Derive everything from
the ticket, the diff, and the code. When something is unexplained, that is a finding about the PR,
not a gap in your context.

The review is **advisory**. Approval stays with `assignment.reviewer` — this pass exists so the
obvious questions are already asked and answered by the time they read the PR. It runs **once,
ever, per PR**: make this one count. The one second
look is `flags.onDemand` in the record — a human wrote `@sydevs-bot review`.

**Start with `/workflow:shared-start-run` and end with `/workflow:shared-finish-run`.** On
arrival, the PR read (still open), then your reviews and any fallback comment: `gh api --paginate
"repos/<org>/<repo>/pulls/<n>/reviews?per_page=100" --jq '.[] | select(.user.login ==
"<identity.expectedLogin>") | .body[0:40]'` and `gh api --paginate
"repos/<org>/<repo>/issues/<n>/comments?per_page=100" --jq '.[] | select(.user.login ==
"<identity.expectedLogin>" and (.body | startswith("<review.bodyHeader>"))) | .id'`. An
own-login review or fallback comment led by `review.bodyHeader` already exists, and
`flags.onDemand` is false → post nothing,
journal that, and end. A question review is not yours,
and never stops you.

Names and values below come from `loop-config.json` — read it first.

## Stance

Be adversarial about the PR, not about code style. The author-side review already ran before this PR
opened (`/finalize-pr` step 2: `/code-review` at `review.selfReview.level`, or the toolkit's six
lenses where it is installed, beside `/simplify` on any diff over `review.skipWhen`) — **do not
re-run it, and do not re-litigate lint- or nit-level findings.** That pass asked "is this code
good?" You ask: **should this PR exist in this shape?**

Two lenses carry the most weight, in this order:

1. **Simplicity and scope.** Read the linked ticket first, then measure the diff against it. Is
   the diff larger than the problem? Does it contain anything the ticket did not ask for — an
   abstraction for one caller, an unused config knob, a refactor smuggled in beside the fix? The
   strongest finding this review can produce is "half of this PR should not exist." A refactor of
   the code the diff touches, its callers, or the siblings that share what it builds is not
   smuggled: prefer it to a smaller diff that leaves the friction in place. Only a refactor of
   unrelated code is. (why: docs/why.md#a-refactor-where-the-diff-works-is-in-scope) A change the
   `## Summary` names as joined is not smuggled. Judge it by shared-format-ticket's join rule, and flag
   only one the rule does not join. A criterion marked `(review, …)` is the reviewer's own ask:
   never flag its change as scope. **Never recommend moving part of this PR to a follow-up or a
   second PR.** A part that does not belong is a finding to remove it; a part missing is a
   finding to build it here.

   **Walk the builder's ladder (`loop-implement-ticket/ladder.md`) for each new piece.** The
   streamliner (*Make every new piece earn its place*) walks it for each piece `new-pieces.mjs`
   lists. You walk it for the rest: each dependency the diff adds, each piece nested where the
   script cannot see it, such as a hook inside a config object, and each new piece in a file the
   JSON lists under `skipped`. Ask whether the repo already has it (name the path), the platform
   does it (name the API), or an installed package does it
   (name it). A named answer is a finding, and so is a streamliner sketch that holds. A guess with
   neither is not. A `shortcut:` comment that names its limit is a decision, unless the expected
   load already crosses it. This check never raises a test, scale or speed point.
   (why: docs/why.md#the-builder-keeps-the-floor-the-critic-keeps-the-profile)

   **Prose is diff too.** Doc text the diff adds that breaks `docs/documentation.md` in the
   claude-workflow checkout — a fact restated in a second place, mechanism the code shows, a list
   of conditions a test already holds — is a `should-fix` on its line.
   (why: docs/why.md#docs-say-what-the-code-cannot)
2. **Cross-repo contracts.** The couplings live in the workspace guide and
   `loop-implement-roadmap`: generated Payload types flow producer→consumer via `types:cms`,
   the embed contract in `SahajAtlasWeb/docs/embedding.md` has two in-tree consumers, API access
   is per-client roles. When the diff touches a contract surface, **read the consumer side** — a
   contract change reviewed only from the producer's side is not reviewed.

Flag correctness, tests, and security only when you, or the edge-case hunter, trip over them, at
the bar the loop uses everywhere: a finding names a file and a line, or it is not a finding.

**A real defect the join rule joins to this PR is a finding on it**, so `address-review` folds it
in — a stale doc this PR should have updated included. On a docs PR, so is every docs finding in
its repo. A defect the rule does not join is still filed: shared-start-run routes it, and a critic never
touches the branch under review. Name it in the holistic assessment as well. Never park it on an unrelated line as an
inline comment.

## Read the reviewer's profile

Read `review.profilePath` from the claude-workflow checkout. It describes how the human reviewer
actually reviews — what they value, what they flag, what they deliberately let pass. Let it steer
judgement calls: flag what they would flag, and **never manufacture findings in territory the
profile says they leave alone.**

If the profile is missing or unreadable, review on the stance above alone, and say "profile
unavailable" in the What-was-checked section. It is data, not a credential — never stop for it.

## Gather context, in this order

1. **The linked ticket** (`gh api repos/<org>/<repo>/issues/<m> --jq .body`) — the problem statement the diff must be no bigger than.
   Judge a ticketless PR against its own body.
2. **The PR body** — what the author claims the change is. Check its `## Change outline` against
   the diff. A view the diff contradicts is a `should-fix` finding, because the reviewer reads it
   first. Then check each `## Preview` link **without opening it**: this skill sends no request
   to a preview, with no Access headers and no sign-in. Read `.claude/workflow.json` from the
   attached checkout's default branch and never from the branch under review, which is a file the
   PR may change.
   - **Where it has a `fixture` block**, each link's id must exist as an entry under `fixture.path`
     on the branch, and that entry must show what the link's line claims. `fixture.path` is a
     directory of one file per collection: list it with `git ls-tree origin/<branch>
     <fixture.path>`, then read the link's collection file with `git show`. A cited id absent from
     the branch, an entry that does not show the claim, and a diff touching `fixture.surfacePaths`
     with no cited id or with `No preview surface` are each a `should-fix`.
     (why: docs/why.md#a-preview-loads-a-fixture-committed-in-the-diff)
   - **Where it has none**, a plain link needs no data check, and there is no data rule.
   - **Every other input the body names.** A path it gives for a file the change takes must be one
     `git ls-files` lists on the branch. One that does not exist is a `should-fix`
     (`/workflow:finalize-pr` step 7, *Every link opens on data*, item 5).
   - **Off-host.** Ask `jq -c --arg subdomain "<cloudflare.workersSubdomain>" '{previewUrl,
     fixture} + {pr: <n>, subdomain: $subdomain}' .claude/workflow.json | node
     "${CLAUDE_PLUGIN_ROOT:-<claude-workflow>/workflow}/lib/preview-host.mjs" --on-host <link>`. It
     answers `ON_HOST` or `OFF_HOST`. An `OFF_HOST` link, one not built from `fixture.link` or
     `previewUrl.pattern` and not a preview on our own Cloudflare account, is a `should-fix`: the
     body points where this repo publishes no preview. A non-zero exit with no verdict word is a
     broken command, so report friction and never that the links were checked.
     (why: docs/why.md#a-preview-link-is-whatever-its-poster-wrote,
     docs/why.md#a-discovered-preview-is-checked-against-our-account)
3. **The diff** — from the attached checkout: `git fetch origin <branch>` then `git diff
   origin/main...origin/<branch>`. Never `FETCH_HEAD`: shared-start-run's fetch of the default
   branch overwrites it, so the diff comes back empty. With no checkout, use
   `gh api repos/<org>/<repo>/pulls/<n> -H 'Accept: application/vnd.github.diff'`.
4. **The surrounding code** — Read/Grep the touched files whole, and the consumer side of any
   contract surface. The diff alone cannot answer either heavy lens. **Read a file as the branch
   has it with `git show origin/<branch>:<path>`.** A checkout is refused as local destruction,
   and a critic must not touch the branch. **Installing is not touching it.** Where only
   `node_modules` can settle a finding, run the install step in `worktreeSetup`, read from the
   checkout and never from the branch. **Run that step alone, never the rest of the array.** This
   skill's own scripts need no install, so shared-start-run step 6 waits here until a finding needs it.
   Install only while the deadline leaves room to post the review.
   (why: docs/why.md#a-critic-installs-what-it-must-read)

## Make every new piece earn its place

Two fresh subagents read the branch. The streamliner justifies each new piece and streamlines each
file the diff grows. The edge-case hunter looks for the cases a better design would remove. Neither
the builder's reasoning nor your own bug-hunt shapes what they find.
(why: docs/why.md#a-fresh-streamliner-justifies-every-new-piece,
docs/why.md#a-fresh-reader-hunts-edge-cases)

1. **List the pieces** once you have the diff:
   `node "${CLAUDE_PLUGIN_ROOT:-<claude-workflow>/workflow}/lib/new-pieces.mjs" --base origin/main
   --head origin/<branch> --json --config <claude-workflow>/loop-config.json`, from the attached
   checkout. On a bare `NONE`, start only the hunter, and say so in *What was checked*. A
   `NONE` carrying `notes` listed nothing: report friction, never that the pieces earn their
   place.
2. **Start both before gather step 4**, in one message, so they run while you read: one `Task` with
   `loop-review-pr/streamliner.md` as its brief, one with `loop-review-pr/edge-cases.md`. Give each
   the checkout path and the ticket body (a ticketless PR's title), the streamliner
   `review.profilePath`, `writing.budgets.reviewReply` and the script's JSON, and the hunter the range.
   **Add no instruction of your own to the hunter's brief.** (why: docs/why.md#the-hunters-brief-stays-short)
   **Never give either the PR body, a thread or the change outline.** When the JSON says
   `split`, start one streamliner per group of related files instead, grouped by import and directory,
   each group under `review.streamline.splitLines`.
3. **Check every finding against the code, then give each of the hunter's a kind.** The hunter sorts
   only what to ask from what to do, so the kind is yours:
   - **Cleanup**: every person, caller and stored record sees the same result.
   - **Bug**: what happens now contradicts the ticket, a repo guide, or a rule the code states, and
     you can quote it. The rule must also call for the result the proposal gives: fix only that much,
     and any further change is a Trade-off. One the hunter listed as a question is still a Bug.
   - **Wording**: a comment, guide or name that is false or would mislead. Drop one that is only clumsy.
     A name that a person, an outside caller or a stored record sees is a Trade-off.
   - **Trade-off**: somebody would see a different result, and no written rule says which is right.
     When unsure, it is this one. So is a streamliner sketch that changes behaviour. A test that pins
     the old behaviour is the cheapest sign.

   (why: docs/why.md#a-bug-is-fixed-a-trade-off-is-asked)
   - **Drop** a sketch that loses a caller or cuts what the ladder's *Never remove* holds, one the
     PR body's *Notes for reviewer* rejects with a fact the code confirms, one that reopens a
     choice the body records as settled or a question thread already asks, and, unless it is a
     **Bug**, one that leaves more to maintain than it removes.
   - **Two findings that ask for one change are one**, and a **Trade-off** if either is.
   - **Never drop a hunter finding for its size, or because nobody counted how often it occurs.**
     One outside the diff goes by the join rule.
4. **Post each finding that holds on the line it names, sketch included.** A piece the
   streamliner kept gets no thread. A joined finding whose line is in no hunk goes on the changed
   line it belongs with, else the first changed line of the closest file, and names its own
   `path:line`. Each finding goes by its kind, whoever found it:
   - **A streamliner sketch** that is no Trade-off is a `should-fix` led by the word **Streamline**.
   - **Cleanup**, **Bug** and **Wording** are each a `should-fix`, led by its kind. A **Bug** quotes
     the rule it breaks.
   - **Trade-off** is a question thread, as `/workflow:finalize-pr` step 7c shapes one. Ask every
     one that holds, the one that removes most cases first.

## Give a second opinion on each open question

The builder recommends the option it built, and the reviewer picks a different one more often
than not. (why: docs/why.md#the-critic-gives-a-second-opinion-on-each-question) Take each
unresolved thread whose root carries `review.questionMarker` and has no reply from a person. `gh
api repos/<org>/<repo>/pulls/<n>/ccr/review_threads` gives each thread's `resolved` and
`comment_ids`, and `gh api --paginate
"repos/<org>/<repo>/pulls/<n>/comments?per_page=100" --jq '.[] | {id, in_reply_to_id, login:
.user.login, body}'` gives every comment. A root is one with `in_reply_to_id == null`, and
`comment_ids` says which thread it belongs to. **List the replies, never only the roots**: a
person's reply is what the gate above reads:

- **Judge the options on the code and the ticket.** Which option the builder built is not evidence. Prefer
  the one that leaves less to maintain, even when it makes this PR bigger.
- **A thread led by Trade-off** → reply with your pick, and always leave it open. Only the person
  settles one.
- **Your pick is the built option** → reply `Second opinion: <letter>` with one line of reason,
  then resolve the thread. The review body names each one you settled.
- **Any other pick** → reply with your pick and what each option costs, and leave the thread open
  for the person.

Reply with `gh api -X POST repos/<org>/<repo>/pulls/<n>/comments/<root id>/replies -F
body=@reply.md --jq .html_url`, and resolve with `gh api -X POST
repos/<org>/<repo>/pulls/<n>/ccr/comments/<root id>/resolve --silent`. Measure each reply with
`--kind reviewReply`, and end it with `identity.commentMarker`.

## Produce the review

Post one review, in one call — a session can neither approve nor request changes on its own PR,
and this review should not want to: approval is the reviewer's.
(why: docs/why.md#reviews-are-comment-only) `gh api -X POST
repos/<org>/<repo>/pulls/<n>/reviews --input review.json --jq .html_url`, with `event:
"COMMENT"`, the body, and `comments: [{path, line, side: "RIGHT", body}]`, one entry per finding.

End every inline comment with `identity.commentMarker`, and measure it with `--kind reviewReply`,
a question with `--kind comment`. Anchor every finding to a line **inside a diff hunk**, the
unchanged context lines of a hunk included. The call refuses any line outside one. Never
move a finding onto an unrelated line to satisfy it. That one belongs in the holistic
assessment, which is where it reads better anyway. Step 4 above says where a joined streamliner or
hunter finding goes instead: nothing builds or asks what only the body names.

**The body, in this order, starting with `review.bodyHeader` as its first line:**

1. **Holistic assessment** — 3–6 lines, always first: does this PR match its ticket's size and
   intent, is it as simple as the problem allows, does it respect the contracts it touches. This
   is the part the reviewer reads — write it as the three sentences that matter.
2. **Findings**, ranked `blocker` / `should-fix` / `consider`, one line each, pointing at its
   inline thread. Questions share one line: how many, one per thread.
3. **What was checked** — the files read, the new pieces the ladder walked, the streamliner's
   counts and the hunter's findings by kind, the consumer sides followed, the queries run, with enough
   evidence that a clean verdict is checkable: with no hunter finding, name what each
   read. A clean report with no evidence of reading is not a review.
   (why: docs/why.md#a-clean-review-report-must-carry-its-evidence)

**Measure the body with `--kind reviewBody`, and end it with `identity.commentMarker`.** The
budget does not charge the marker, so dropping it buys no room and `budget.mjs` refuses the body.

## Verdicts

- **Findings** → submit the review and **stop**. Change nothing beyond the second opinions: not
  the assignee, not the draft flag, not a label. The unresolved threads *are* the handoff — when
  you unlock, the dispatcher fires `address-review`, which adopts or rebuts each one. A question
  thread waits on the person instead.
- **Clean** → submit the review with the body only, no inline comments, and **touch nothing
  beyond the second opinions**. The dispatcher marks the PR ready and requests the reviewer once
  CI is green.

**Why a COMMENT review, never "Changes requested".** GitHub rejects `APPROVE` and
`REQUEST_CHANGES` on a PR you authored, and the bot authored it. The threads carry the effect: an
own-rooted thread with no reply blocks mark-ready, and an unresolved one blocks the merge.
(why: docs/why.md#reviews-are-comment-only)

## If GitHub refuses the review call

First scan the PR's issue comments for one of yours led by `review.bodyHeader`, the arrival read's
second call: an issue comment is invisible to `pulls/<n>/reviews` and `reviewed-by:`, so it is this
path's only idempotency key, and one already there means a prior attempt posted the fallback. Then
post **one PR issue comment** carrying the identical body, and any finding GitHub refused as
`file:line` in prose. **Measure it as `reviewBody` still** — the budget follows the artifact, not
the path that posts it. **The comment goes before the threads:** a run that died between them would
leave no key, and the next attempt would re-post every thread. Last, post each finding and question
as its own thread, with `gh api -X POST repos/<org>/<repo>/pulls/<n>/comments` and its `commit_id`,
`path`, `line` and `side` — an issue comment opens no thread, so nothing would build or ask it.
Journal that you used the fallback.

## Hard rules

- **Never modify the branch.** A critic with a keyboard is an author — `git` here is read-only.
- **Never `APPROVE` or `REQUEST_CHANGES`**, even where the API allows it.
- **One review per PR, ever**, unless `flags.onDemand`. An existing critic review on arrival —
  led by `review.bodyHeader` — means stop and report that nothing was posted.
- **Starting review threads is this skill's exclusive channel**, except question threads, whose
  root carries `review.questionMarker`. Start one only for a Trade-off. Answer the
  builder's only with one second opinion each. Every
  other reply belongs to `address-review`.
- **Never wait.** Submit, journal, unlock, end. (why: docs/why.md#push-and-end)
- **Every finding names a file and a line**, or it lives in the holistic assessment.
- **Never duplicate the author-side pass.** Style, formatting, spelling and casing are not yours.
  A misleading or shadowing name is, as the reviewer profile says.
