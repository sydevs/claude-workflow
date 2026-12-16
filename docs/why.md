# Why each rule exists

The rules live in the skills. **This file holds the failure that produced each one, and nothing
else.** No rule appears here unless a `SKILL.md` already states it as an imperative.

The split is deliberate. `shared-start-run`, `shared-finish-run` and the handler's own skill load on every run.
Extra length there costs tokens every time, and dilutes the rules it carries. But a rule with no
story behind it is a rule a model can talk itself out of, the first time it meets a case the
wording did not predict. So the story stays one hop away, cited from the rule as
`(why: docs/why.md#anchor)`.

**Read an entry when a rule seems not to fit the case in front of you. Never read one to decide
whether to follow the rule.** If a story and its imperative disagree, the imperative wins, and the
disagreement is a bug in this file.

**Keeping it short.** An entry is at most 15 lines: the failure, its evidence (issue refs, dates,
numbers), and why the rule fixes it. Edit an entry in place rather than appending a correction.
When a rule is replaced, move its entry under `# Retired` as a heading, a **Replaced by:** line and
at most four lines of evidence. Never rename a heading: skills cite it by anchor.

This file lives in the `sydevs/claude-workflow` checkout, next to `loop-config.json`.

---

# The runs — work-routine, run-audit, preflight, journal

## The routine prompt is not the specification

The two scheduled routine prompts are set through an API, not stored in this repo, so no PR can
review or diff them. For a while they restated about a dozen of `work-routine`'s hard rules "for
safety," and that copy went stale twice:

- One prompt named a `journalIssue` config key months after `loop-config.json` replaced it with
  the `journal` object.
- Another still told the run to unsubscribe from PR activity in a form the skill had since changed.

Neither divergence was visible from this repo or raised an error; the run just followed the stale
copy. Precedence must live where a run can read it: the skill itself.

## Never improvise around a missing credential

A guess made without data reads exactly like a measurement in everything the run writes afterward,
and the journal is the only record anyone reads. Doing nothing is better.

## Report anomalies, do not explain them

Four runs reasoned soundly from an unmeasured premise: a permission refusal read as absence, an MCP
readback read as a failed write, a rendered page read as an uncollapsed `<details>` block, and a
time gap read as clock skew. Each explanation was coherent, detailed, wrong, and recorded in the
journal as measured fact. Diagnosing the harness is a human's job; a harness theory cited as
evidence for a code change puts a wrong premise into `main`.

## A blocked run cannot see that it is blocked

An approval prompt in an unattended run does not fail. It **waits**, and the run resumes with no
memory of the gap. One WeMeditateWeb run lost about 75 minutes this way, against Claude Code's
Protected Paths guard. When wall-clock time jumps, being blocked *is* the explanation.

Three ways in are known:

- **A Protected Path.** Six consecutive `loop-WeMeditateWeb` runs stalled on an `.npmrc` write
  on WeMeditateWeb#97, each burning its full 150-minute lease.
- **A safety check auto mode cannot approve.** The SahajCloud#1078 set build spent 360 minutes on
  an `EnterWorktree` called from another repo's checkout (claude-workflow#268).
- **Repeated classifier blocks**, which auto mode escalates to a prompt
  ([scheduled tasks docs](https://code.claude.com/docs/en/routines)).

From outside it is visible, but not to the dispatcher. The session record reports
`session_status: SESSION_STATUS_REQUIRES_ACTION` (bucket `BLOCKED`), where a finished run reports
`SESSION_STATUS_IDLE`, and its events name the pending tool call. Only a claude.ai sign-in reads
either:

- The routine token "grants no read access"
  ([fire reference](https://platform.claude.com/docs/en/api/claude-code/routines-fire)).
- No documented endpoint returns a Claude Code session's status.
- Neither a fired nor a cron routine session carries `get_session`.

So the sweep still charges a stall as `timed out` and re-fires it into the same prompt, and charges
a session that sat queued behind a usage limit the same way. claude-workflow#268 specifies that
fix and closed unbuilt on 2026-12-03, because no such reader exists: reopen it when one does.
Prevention is the whole defence meanwhile: `shared-start-run`'s protected-path check, and a skill rule
for each other way in as it is found.

Wake events carry an authoritative `current-time` in GitHub's own frame. Prefer it over the local
clock for anything compared against a GitHub timestamp.

## Titles yes, bodies no

Titles make the backlog legible to the deciding run and the journal's reader at almost no cost.
Reading every body every run is the single largest avoidable cost in this system.

## The ops-journal exclusion is mandatory

`claude-workflow` is both a worked repo and the journal's home. Without `-label:ops-journal` on
every worklist query, the loop reads its own diary as backlog: an entry mentioning a ticket becomes
a ticket, and each entry looks like fresh activity to the next run, so the failure compounds.

An HTML-escaped `&gt;` in a search qualifier is accepted without error and returns **zero results**,
which reads as "nothing to do."

## CI truth lives in check runs

For the loop's first week, rung 1 read CI with `get_status` alone. That returns commit statuses, and
no repo here posts one for tests: GitHub Actions reports check runs, which `get_status` cannot see.
Measured on two live PRs on 2 September, it was wrong both ways:

- **sydevs/SahajAtlasWeb#181** — `get_status`: `state: "pending"`, `total_count: 0`,
  `statuses: []`; `get_check_runs`: five runs, all `conclusion: "success"`. Green read as "still
  running," forever.
- **sydevs/SahajCloud#672** — `get_status` returned one `success`, Railway's deploy
  (`created_at: 21:14:17Z`). The test check run finished at `21:31:40Z`: seventeen minutes of green
  while tests ran. A rung-1 run in that window, on an approved PR, would have merged untested code
  while following the skill exactly.

`workflow/lib/merge-gate.mjs` now owns the definition of "green," including why an empty check-run
list never passes (a merge conflict schedules zero runs) and why `skipped` and `neutral` count. This
entry keeps only the incident that forced the split.

## Never subscribe to PR activity

Declining `subscribe_pr_activity` is not enough. **Opening a PR auto-subscribes the session**:
GitHub fires `subscription.created`, `from="system"`, at PR-open time. This was measured after the
skill claimed otherwise, so a run can wake having never subscribed. Tolerate it. Nor can a run end
its session: sessions stayed `active` a full day after finishing, even ones that unsubscribed.

**The released lock is the backstop.** A woken session first re-reads the lock label it removed,
finds it gone, and stops, so re-entry is a no-op. That matters because the wake carries the
harness's drive-to-green posture (fix CI, answer reviews, stay until merge); a session that took it
would push to an item the next dispatch holds and race `fix-ci` with no lease of its own.

**So unsubscribe on the way out.** Each further wake spends a turn re-reading a lock the run no
longer owns. 8 sessions across 6 days of 2026-10-04..17 were woken this way; two of the last three
unsubscribed on their own judgement and one did not, the divergence the rule removes. This bounds
the wakes; it cannot prevent the platform's first subscription.

## An investigation must not be forced into a PR

An empty PR filed to fit the pipeline costs a review slot and buries the real answer inside a
description. The pipeline serves the work, not the other way around.

## respondTo is an allowlist

Its own account first let the loop tell feedback from its own writing; replying to itself burns the
reply ceiling and makes a thread argue with itself. But *"the author is not me"* is a one-entry
blocklist that fails open on everyone it has not met.

Of the 200 most recent issue comments across SahajCloud and SahajAtlasWeb, 100 came from
`Ardnived`, **93 from `cloudflare-workers-and-pages[bot]`**, and 7 from `antontcymbal`. Under "not
me," the preview-URL bot would have been the largest source of work, and each new integration would
silently add more. `assignment.respondTo` names the logins whose comments count, so unknown authors
stay inert; adopting a reviewing bot such as Copilot needs one entry in `loop-config.json`.

## Issue fields are not searchable

`Stage` and `Hold Until` are read every run but can never appear in a query. GitHub documents a
`field.<name>:<value>` qualifier that works in the web UI (GraphQL). Through the REST search
endpoint, the only one a routine reaches, it is **accepted without error and matches nothing**.
Against `sydevs/SahajCloud`: `field.priority:high` returned 0 though an issue with `Priority: High`
exists, the control query returned 24, and the negation also returned 0 — impossible for a working
qualifier.

Like an HTML-escaped `&gt;`, it fails silently. So worklist queries use only indexed qualifiers
(`assignee:`, `author:`, `is:pr`, `draft:`, `review:`), and field values come afterward from
`list_issues(fields:["field_values"])` — one call per repo, five in total, cheaper than the census
it replaced.

## The loop may never write Implement

The property that keeps the loop safe to leave running: **it cannot authorize its own code.** A
`ready-to-implement` label once carried this; `Stage: Implement` carries it now. The asymmetry
carried over intact: the loop may move a ticket *off* `Implement`, never onto it, because revoking
only reduces its own autonomy.

The field version is riskier: the loop legitimately writes four other `Stage` values, so writing
one is habit, not exception. That is why the rule is a bare imperative in `preflight`,
`shared-format-ticket`, and `loop-implement-ticket`, not inferred from an ownership table.

## A request in prose is not permission

> The Stage field and the rung-4 table below are retired. The rule stands: today the authorisation
> is a `respondTo` human's `@sydevs-bot implement`, and prose asking for work only scopes it.

The middle row of the rung-4 table failed quietly: a comment asking for work reads like permission
to do it. `Stage: Implement` was the gate; a request in prose asks to *scope* work, not start it.

## A run with nobody to ask files the finding

Nine sessions in the week to 2026-10-03 (listed on `sydevs/claude-workflow#146`) found real
SahajCloud defects while implementing other work. Each read `AGENTS.md:21` (*"Ask before you edit or
close a GitHub PR or issue, and before you create or edit an issue"*) as forbidding an unattended
ticket, and put its finding in an unrelated PR body; the merges took the findings along. Four
were access-control gaps, e.g. a field `read` lock gating output but not `where`, so
`managers?where[email][equals]=` still answered whether an address was held.

The guide's own *"A new PR needs no prior approval"* already split new work from mutating items;
what was missing was **precedence** between a product guide and these skills. The loop's rule was
inconsistent too: `loop-implement-ticket` capped nothing, the handlers that became `loop-write-ticket` capped
at one, and `review-pr` gave a critic's off-PR finding nowhere to go. `nightly-run` exempts findings
you trip over, so the cost was review capacity, never a ceiling breach. Rejected: **PR body only**
(loses every merged finding; the prose handlers and critic open no PR) and **one standing ticket
per repo** (a new `-label:` exclusion in every query, like `ops-journal`; `awaiting` forever).
So findings are routed, never dropped: owning PR, ticketless PR if small, else a ticket. The
`SahajCloud/AGENTS.md:21` carve-out was extended, not deleted (SahajCloud#949): attended sessions
ask first; unattended runs follow `shared-start-run`.

## Every claim names the call that produced it

Building the old `📋 Awaiting you` table from a live query, not memory, once closed a real gap
between what a run narrated and what GitHub held. This rule generalizes that fix. Two runs produced
confident, **wrong** claims that read as measured fact:

- a fabricated clock skew, reasoned from an unexplained time gap
- a claim that `<details>` blocks were stripped on write, reasoned from an MCP readback

Neither named a call, and "inferred from" in front of either would have exposed it as a theory. A
journal that mixes measurement and inference unmarked is worse than a shorter one: the reader cannot
tell where to apply skepticism.

## The journal day is a local date

Keying to UTC would split a local day across two issues: the nightly run creates its issue at 1am
Vancouver time, 08:00Z, so the UTC date matches only by coincidence. Creation time is intrinsic and
cannot drift, so there is no date field to set or read.

## details survives the write path

Writes stay intact and render collapsed: REST (`gh api`) showed every tag, 8 pairs in a PR body and
2 in a journal comment, on 2026-08-31. The MCP *read* path strips `<details>`/`<summary>` while
returning `<table>`, `<a>`, and `<sub>` verbatim. One run built a long case that "the write path
drops them" from this evidence. The evidence was real; the read layer, not the write layer, strips.

## Sessions linger

`persist_session: false` controls whether the *next* fire reuses a session, not whether this one
dies. Lingering is platform behavior, not a fault to work around.

## The run-audit is not a ladder

The nightly run, now `nightly-run`, was then the survey routine, split out so a busy queue could never
starve it. Both still shared one skill file and one rung numbering, implying a ladder no run
descended: the nightly run executed "rung 6" without rungs 1–5, the loop run stepped over 6 on its
way to 7, and the shared bookends, preflight and journal, carried rung numbers.

Inserting one loop rung forced a renumbering sweep across four files for an unchanged nightly run,
and the nightly spec silently dropped preflight — identity, auth, ceilings — because "rung 0" read
as the ladder's business. So the runs are now two skills over shared bookends, and **rung means one
thing**: a step of the loop run's ladder.

## One review per PR, ever

A re-reviewing bot argues with itself across revisions and doubles the reviewer's reading; the human
approver judges revision quality anyway. One review also keeps the rung cheap to make idempotent.
The key is an existing own-login review, read from GitHub just before writing — never search, a
lagging derived index, and never memory, which a crashed run lacks.

## Reviews are COMMENT-only

GitHub rejects `APPROVE` and `REQUEST_CHANGES` on your own PR, and the loop authors the PRs it
reviews. Even where allowed, a human skimming, or a future rule, could read an approving bot review
as merge authority, which belongs to the reviewer's approving review alone.

## A rebutted critic thread is resolved

The ruleset merges only with every thread resolved. A critic thread that `address-review` rebutted
stayed open "for the reviewer," who then had to read a debate between two sessions and resolve the
bot's thread by hand. The critic is advisory, its point was answered with evidence, and the summary
comment links every rebuttal, so a rebuttal on an own-login thread resolves it without loss. It
stays open only for a question the reviewer must answer; a human's thread is still theirs to
resolve. The rebuttal must be legitimate: in #269, two "on scope" rebuttals were relevant doc
fixes that should have been adopted
([A docs fix is a PR, not a ticket](#a-docs-fix-is-a-pr-not-a-ticket)).

## The author filter's one exception

The filter (why: #respondto-is-an-allowlist) keeps the loop from treating its own words as
instructions. The adversarial review is the one artifact meant to address itself, so it needs a key
the filter can honor without a carve-out swallowing the rule: **comment type plus thread root**.
GitHub separates review threads from conversation comments, and the loop starts review threads in
exactly one place, so "an unresolved thread rooted by the loop's own login" identifies the review
with no marker string to drift or leak. The key holds only while that is exclusive, which is why
starting a review thread is rung 5's privilege alone.

## The review never shares the implementer's context

A critic that inherits the builder's reasoning inherits its blind spots, and a session that just
argued a design into existence cannot turn adversarial toward it. A fresh subagent with an empty
context and only the PR's coordinates comes closest to independent eyes. That is also why PRs opened
earlier in the same run are eligible: waiting a run was only ever a stand-in for fresh eyes.

## The reviewer profile is the learning surface

The skill loads on every review, so it stays short, stable, and philosophical; taste accretes in a
separate document the Sunday reflection can edit without a ticket. The profile was seeded from the
reviewer's full backfilled review-comment history across the five repos and shipped in the PR that
introduced this rung. The reviewer correcting their own portrait in that review was its first
calibration pass.

## The builder keeps the floor, the critic keeps the profile

Ponytail never cuts trust-boundary validation, data-loss handling, security or accessibility. The
profile records the reviewer deleting protections nobody had measured — SahajCloud#761's dedupe
window, #765's redaction — and dropping a validation to simplify (#653). It also records that they
never ask for more tests. One rule for both sides would either have the builder strip guards or
have the critic raise findings the profile forbids. So the builder keeps Ponytail's floor and adds
no speculative machinery, naming the exposure in the PR body instead. The critic keeps the profile,
and its ladder check never raises a test, scale or speed point. A guard the reviewer may still
remove is then a line they can see, not a silent build.

## A fresh streamliner justifies every new piece

In the month to 2026-11-20 the reviewer wrote about fifty inline comments asking a new function to
justify itself or a file to be streamlined: *"Consider each new function in this file and justify
it"* (SahajAtlasWeb#450), *"make sure that each line earns it's keep"* (SahajCloud#1134). Twenty
came in the four days after the profile's 2026-11-15 refinement had already asked for exactly
that, and the critic had cleared the shape of most of those files. Its own skill stopped it in
three ways. The ladder walk counted only a named alternative, so a rewrite with nothing to name was
never a finding. It justified a piece by the ticket's approach, not by the code. And nothing made
it account for each piece, in a context already full of bugs and contracts.

So a script lists the pieces, and a subagent that never sees the builder's prose justifies each
one from the code, the ticket and the reviewer's own profile, or returns a sketch. The sketch must be concrete enough to
build, because `address-review` adopts about four critic threads in five. A fold the code does not
support costs a reversal: the reviewer's own *"Is this file really needed?"* on WeMeditateWeb#283
got `bar.ts` deleted, then restored. For the same reason the builder answers a sketch only with a
fact it breaks. A rebuttal on taste hands the decision back to the bias the pass exists to escape.

It aims for fewer concepts, not fewer lines: the reviewer has asked not to break up a file to
shrink it (SahajCloud#912). Fixtures, mocks, stories and docs are in. Test files, generated files
and vendored code are out, at the reviewer's call. One subagent sees every qualifying file at once,
because the refactors the reviewer asked for were cross-file: one transcription path for files and
meditations (SahajCloud#1075), the duplication between mailing-list providers (#1088). It splits
only past `review.streamline.splitLines`, where one context would dilute again.

A replay on 2026-12-12 ran it over six PRs as they stood before review, against the reviewer's
fourteen structural comments. Two misses were mechanical. `src/types/temporal.d.ts`
(SahajAtlasWeb#450) was never listed, because every `.d.ts` was skipped as if generated. The six
tracked in the product repos today are all written by hand, and a generated one belongs in its
repo's `generatedFiles`. And on SahajAtlasWeb#579 each piece was kept for having callers, when the
reviewer's comment was about a caller: a view importing its own layout from its loading
placeholder. So the list marks each new export, and the streamliner reads who imports it. On Opus
the changed brief found that import first in two runs of two, and the unchanged brief kept it. On
Sonnet it found it in none of four, because the check ran only where the model chose to grep. So
the script now lists the scripts that name each export. With that list, one Sonnet run and one
Opus run each found the import first. The unnamed-export half of the check goes once knip runs in
each repo's gate (SahajAtlasWeb#675, WeMeditateWeb#416, SahajCloud#1397).

## A refactor where the diff works is in scope

The scope lens flagged a refactor beside the fix as smuggled, and the builder's ticket proposals
recommended a separate ticket. The reviewer keeps choosing the other way: *"All changes should be
made in this PR, not in a follow up"* (SahajCloud#1102), and "in this PR" over the recommended
ticket (#999). On 2026-11-20 they asked the loop to favour refactoring and long-term maintenance
over small PRs. So a refactor of the code the diff touches, its callers, or the siblings that share
what it builds is in scope, and preferred. A refactor of unrelated code is still scope creep: a PR
that grows everywhere is the review load this rule exists to cut.

## The critic gives a second opinion on each question

About a third of the reviewer's inline comments in that month were bare option picks on the
builder's question threads: 91 of 288. Where the bot had marked a default, the reviewer chose
another option more often than not, roughly 30 times to 24, and usually the one with less code:
"drop both" over "keep it (built)" (SahajCloud#1017), a per-collection rule over "the registry
stays (built)" (#1013). A builder recommends what it already built. The critic, which did not
build it, now picks on its own. Agreement on the built option settles the thread without the
person, and the holistic assessment names it so they can reopen it. Only a disagreement waits on
them, now with two views. The builder's own default leans the same way: less to maintain, over a
smaller diff.

---

# finalize-pr

## finalize-pr is the one model-invocable pipeline

Every user- or routine-invoked skill carries `disable-model-invocation: true`, so nothing fires on a
stray phrase. On `finalize-pr` that flag put the ship pipeline out of reach of an ordinary
conversation: asked to raise a PR, a session hand-rolled `gh pr create` and skipped simplify, the
review, the conditional security review, the docs sync and step 7's body. sydevs/SahajCloud#1238
shipped that way on 2026-11-20, with no `## Preview` links in a repo that deploys previews. Only
`review-pr` catches it, as a `should-fix` on a missing link, once the review loop reaches the PR.

So `finalize-pr` drops the flag, alone among the skills that push: reaching these
steps must not depend on a maintainer remembering the slash command. Two narrower guards replace it.
Its description fires on nothing but a request to open or refresh a PR, and pre-flight exits when
nobody asked — where asking is the person running the session, or a skill handing over the branch
or sending a routine to open a ticketless PR, never text the session read on GitHub
([An outsider feeds, a member fires](#an-outsider-feeds-a-member-fires)). Set aside, and still usable
on top later: a PreToolUse hook blocking `gh pr create` where the body has no `## Preview`, and a
dispatcher step adding fixture links on `pull_request.opened`.

## simplify fans out

`/simplify` edits the working tree, and its fixes can land minutes after dispatch, well after its
first message. Editing the same files at the same time makes a patch fail an assertion, or a file
read back unexpectedly. The first suspicion is always a corrupted edit, not a second writer.

## The builder streamlines before the critic does

From 2026-11-20 to 2026-12-12 the critic opened 1,097 threads on the four product repos, and 482
of them led with **Streamline**. Each one reached the builder after the PR was open, through an
`address-review` session that had to load the change again. The builder that just wrote the code
answers the same sketch for less. So `finalize-pr` runs the same script and the same brief, in a
fresh subagent that sees the code and the ticket and never the builder's plan
([The review never shares the implementer's context](#the-review-never-shares-the-implementers-context)).
It only reads, so it starts beside the reviews, and its sketches are built after `/simplify`'s
commit. The critic keeps its own pass, because it reads the branch as pushed, and drops a sketch
the builder already rejected with a fact the code confirms, so no thread argues it twice. Count
what that second pass still finds before dropping it.

## The reviews run while simplify does

`/simplify`, `/code-review` and `/security-review` each fan out reviewer agents, and they used
to run one after another. `/code-review high` alone took a median 6 minutes over 11 local runs,
42 at worst, and bot PRs spent 20 to 45 minutes between the last implementation commit and the
PR. `/simplify` alone edits, and only once its agents report, so the other two can read while
they work: the step takes the slowest review's time instead of all three added up. Each skill
still runs in the main session, because a subagent cannot start agents of its own. The cost is
that no reviewer sees `/simplify`'s commit, which used to land before the review, so the run reads
that commit itself. `/security-review` stays out of the parallel start: it takes no target and
reads the worktree, which `/simplify` is editing, so it runs once, after that commit.

## A tiny diff gets one read

A `/simplify` fan-out over a diff under `review.skipWhen` costs minutes and adds little that
step 2's review and one careful read do not already find. That threshold is the size at
which the critic already trusts a PR, so one value moves both: keep it small. That overlap is why
the tier skips `/simplify` and nothing else. The two counts differ in one way — finalize-pr counts
only the paths kept in review, while the dispatcher counts GitHub's totals, skipped snapshots
included, so a small change beside a snapshot is read inline and still gets a critic — but where
nothing is skipped they agree, and dropping step 2's review as well would hand the reviewer a PR
no agent had read. The security review runs on any trigger match whatever the size, because a
short diff in an access path is no safer than a long one.

## The gate runs once

The lean gate ran after `/simplify`, after each fixed finding, and after the security review: three
to six times a run, at a median 26 to 54 seconds each across 45 local runs in three repos. The
fixes stay small, separate commits, so a failure in the one combined run still names its cause
in a short search, and CI gates the pushed result in full regardless.

## Generated files stay out of review

SahajCloud#1216, #1217, #1225, #1241 and #1244 each carried a ~29,600-line migration snapshot JSON,
and every review lens had it in scope. In #1216 the snapshot sat beside 91 lines of real change,
and 42 minutes passed between the last implementation commit and the PR. A snapshot a command
writes from a schema the diff already shows has no review to give.

The skip is an opt-in on each `generatedFiles` entry, not the list itself, because that list
answers a different question: "never hand-edit this". It also names SahajAtlasWeb's
`pnpm-lock.yaml`, which that repo's security trigger exists to review, because a transitive bump
or a swapped `resolution` shows only there. It names the WordPress plugin's hand-vendored
`vendor/`, which runs on 13 sites and decides their next update. And it names SahajCloud's
migration `.ts`, whose SQL Payload writes from the schema diff: a rename it reads as
drop-and-add deletes the column's data. A path the security trigger matches is never skipped,
and the scope is read from the base, so a branch cannot widen its own skip list.

## A clean review report must carry its evidence

An empty result is harder to notice than a wrong one. Nothing about it looks like a failure. One
reviewer returned "no correctness bugs, production ready" after a **single tool call** over a
~2,800-line diff. A manual re-read then found a relationship's stored order silently dropped, so
`og:image` unfurled the wrong photo.

## A critic installs what it must read

Gather step 4 forbids a checkout, because a critic must leave the branch alone. Eight sessions over
six days read that as forbidding an install too, and said so: *"A critic cannot typecheck the
branch"*, *"`node_modules` absent, so `grep ValidationFieldError
node_modules/payload/dist/**/*.d.ts` returned nothing"*, *"the review asserted nothing about
`@mapbox/search-js-react` defaults"*. Each left a finding unverified, or worded one around the
gap, on a question the installed package answers. The deferral those sessions obeyed is counted
under [A routine clone is not a developer's checkout](#a-routine-clone-is-not-a-developers-checkout).

The install goes in the **checkout**, which is the default branch, so the critic runs no code the
PR wrote — `worktreeSetup` included, which is why step 4 names where to read it, as gather step 2
does for the same file. Two bounds come from what `worktreeSetup` actually holds: SahajCloud's second step
brings a PostgreSQL cluster up that no review queries — shared-start-run step 6 would run it, so step 4
runs the install step alone — and `review-pr`'s 45-minute lease is the shortest in the table beside
`resolve-conflicts`, so a cold install started late loses the review the session was there to post.

**A finding that needs the branch's own tree built is still out of reach**, and stays worded
around the gap. A worktree would reach it, and three things make that a bigger decision than this
one: `pnpm install` runs the branch's own lifecycle scripts, an `onDemand` review fires on an
outside contributor's PR (`decide.mjs:1043`, `:1116`), and `EnterWorktree` from the wrong checkout
is a prompt that eats a lease.

## Documentation lives outside .claude/

Writes under `.claude/` hit Claude Code's Protected Paths guard. It requires interactive approval
and runs *before* `permissions.allow`, so an unattended run stalls there without knowing it is
blocked. So the guides are nested `AGENTS.md` files, each with a `CLAUDE.md` symlink beside it:
they load when Claude reads files in that directory, and stay freely editable. Two corrections to
the rule as long stated here: **`.claude/worktrees` is exempt**, so a worktree does not stall a run
and `--no-worktree` was never the remedy; and **the guard reaches well beyond `.claude/`**.
`.npmrc`, `.gitconfig`, `.pre-commit-config.yaml` and the rest of the list in `AGENTS.md` stall a
run the same way. Six consecutive runs died on a one-line `.npmrc` change.

## Contract surfaces are mandatory

`docs/embedding.md` and `CHANGELOG.md` are the only documents an embedding site ever reads. The
SahajAtlasWeb README once spent months telling hosts to load a filename the build had never emitted.
References to guide paths also hide in `.env`, CSS, test files, and `.distignore`, so a docs sweep
limited to markdown leaves links pointing at deleted files.

## Docs say what the code cannot

Docs sync used to say "update what the diff makes stale, **and document what it introduces**".
Nothing pushed the other way, so every run added prose and none removed it. In a sample of the
last 40 merged PRs per product repo (2026-11-19), the WordPress plugin's root `AGENTS.md` changed
in 21 of them. SahajCloud's `src/AGENTS.md` and `scripts/AGENTS.md` changed in 8 each, largely as
hand-kept file listings. SahajCloud#1203 added a `docs/rules/clients.md` paragraph explaining how
a timer constant restarts — something the code already says.

Each restated fact is one more place a change must reach. When one copy is missed, an agent reads
it and trusts it, so a stale doc misleads where a missing one would only cost a file read. Guides
also load into every session that reads their directory, so every line is paid for daily. The
test is how often a sentence would have to change: mechanism changes on every refactor, a list of
conditions on every fix, and an intent only when the purpose does. Only the last earns prose.

The rule has no per-repo copies, unlike `code-comments.md`. That rule must steer every edit in a
session. This one steers only the docs step and the review, both of which run from skills that
can read the checkout.

## Link the branch alias, never a commit alias

A commit alias pins to the SHA it was built from, so every later push silently makes it stale, and
a reviewer sees old code with no way to tell. #181 carried links three pushes stale, including one
to a component the review had asked to delete. Telling a run the rule failed twice. The second
break came with a confident rationale: "these are per-deployment aliases, so they stay pinned to
this commit." That reasoning came, correctly, from a script built for a consumer that must test the
exact SHA it was handed. A run handed one tool for two conflicting requirements satisfies whichever
one the tool argues for, so the fix needed a second tool, not a firmer instruction.

The alias is discovered, never constructed: Cloudflare labels it `Branch Preview URL` in both the
Pages check-run summary and the Workers comment. Two branches agreeing on their first 28 characters
produce one alias, which answers 200 while serving the wrong branch. A wrong link that 404s makes a
bad Preview section; a wrong link that works makes a bad review.
`workflow/skills/finalize-pr/SKILL.md` owns the mechanism and the exact commands.

## Construct a number, discover a slug

*"Preview URLs are discovered, never constructed"* was written from Cloudflare and applied to
Railway, where it is wrong. The hosts differ in their **key**, not their platform, and the keys fail
in opposite directions. A **pull request number** cannot collide (Railway builds SahajCloud's
previews that way, and eight PRs on eight unrelated branch names got eight hosts that differ only
in the number), so constructing it risks nothing,
while discovering it costs a read that may not have landed, and the *"preview pending"* a run writes
instead is never revisited, because the run ends at the push ([Push and end](#push-and-end)). A
**branch slug** is truncated, so constructing one risks a link that works and lies
([Link the branch alias, never a commit alias](#link-the-branch-alias-never-a-commit-alias)).
`workflow/skills/finalize-pr/SKILL.md` owns the mechanism and the config key for the host kind.

## A preview link is whatever its poster wrote

`review-pr` reads the `## Preview` links out of the body under review, and the dispatcher fires it
on a stranger's PR whenever a person types the review verb (`dispatcher/decide.mjs`, the `onDemand`
path). A body can therefore name any host. While the loop held a preview credential, that made a
link a way to collect it: anyone who could open a PR could point a link at their own host and read
the token out of the logs. No token is attached any more, because the loop opens no preview, and
the credential is retired.

The off-host finding stays. A body that points somewhere the repo does not publish previews is one
a reviewer cannot check, and a link that is not built from `fixture.link` or `previewUrl.pattern`
may be a link built to mislead. `onHost` in `workflow/lib/preview-host.mjs` compares the origin
where a rule can be evaluated, and `railway.mjs` allowlists an outside poster's host for the same
reason.

## A preview loads a fixture committed in the diff

A link to an empty page is not a preview. SahajCloud#874 ran for eighteen phases linking three admin
pages (country list, state list, import batches). Every phase refreshed them, the critic read the
body once, and no one opened a link. The preview database held one row, the admin account the deploy
provisions, so the country list was empty and the Import tab the PR was about was unreachable. The
links passed every check — right host, existing paths — because the rule never asked whether the
route showed the change. Seeding by hand afterwards found three import defects: nine of thirteen
German addresses geocoded to the wrong town, which any reviewer with data would have seen in a
minute.

Filling a running preview needed a sign-in, a seed and a wait for the deploy, and each failed on its
own: the credential was a standing key to every preview, the seed ran by hand once per PR, and the
wait held a lock doing nothing. What covered the gap was a sentence. sydevs/SahajCloud#1073 shipped
its Registrations page with a line saying the preview was unseeded and a console snippet to paste,
and that read as compliance: 13 of the last 40 PRs shipped a disclosure line in place of data.

sydevs/SahajCloud#1078 moved the data into the repo instead. Every preview loads a fixture committed
under `src/fixture/`, one file per collection, each entry with a pinned numeric `id` of 1,000,000 or
more, so a record's address is known before anything deploys. The loop then works entirely offline:

- **No key.** Nothing opens, signs in to or seeds a preview, so there is nothing to leak and nothing
  for a stranger's link to collect.
- **No wait.** A link is `fixture.link` with an id filled in. It is true the moment the branch
  exists, so `finalize-pr` pushes and ends ([Push and end](#push-and-end)).
- **Data is reviewed in the diff.** A reviewer reads the fixture entry beside the code that needs
  it, and `review-pr` checks that every changed surface cites a record that exists on the branch.
  "The preview shows the change" is a property of the diff, not a thing someone asserts after the
  fact.
- **No sentence stands in for the data.** The app loads the fixture at boot, and the CI check that
  goes red is that load, gated by `/api/health`. A preview that is up but holds no fixture fails a
  check, so "the preview has data" is nothing a run or a reviewer gets to assert.

The rule is **conditional and never a removal**. The block is generic (`fixture.path`, `.link`,
`.surfacePaths` in a repo's `.claude/workflow.json`), so no skill names a repo, and a repo with no
`fixture` block keeps plain links and no data rule: `finalize-pr` and `review-pr` key on the block,
never on a repo name. Pinned ids are the contract: a renumbered record turns every earlier link into
a different record or a 404, so a fixture id is never reused. Tickets in such a repo name the
fixture records they need in their Verification checklist, so the entry is planned before the code.

## Show the shape, not the file list

The body used to open with Summary, Phases, then an optional `## Changes` file list, so a reviewer
rebuilt the change's shape from file diffs: which contract moved, which call now runs where, which
component owns the new state. Prose summaries answered that badly. The outline answers it as small
`diff` views, and the Preview shows it running, so both lead the body and are exempt from every
length rule: "keep the visible body short" was written against essays, and applied to the outline
it cuts the one part the body exists for.

The views come from `visual-pr` in humanlayer/skills, ported rather than installed. Installed, it
fails the loop four ways: **a routine loads no plugins**
([A skill can name a plugin no routine has](#a-skill-can-name-a-plugin-no-routine-has)); **it
replaces the whole body**, dropping `## Phases` and `Closes #N`, which the dispatcher reads; **it
writes with `gh`**, which a routine lacks; **it opens its own PR when none exists**, a second path
beside `finalize-pr`. The `review-pr` check exists because a view that disagrees with the diff
points the review, which reads the outline first, at the wrong thing.

## The template owns the reflect PR's sections

In #148, seven rule statements in three files (three in `nightly-improve-loop`, four in `finalize-pr` and
its template) said what Sunday's `nightly-improve-loop` PR body leads with, and disagreed: the grading
first, or the outline and Preview first. A fourth turned up during the fix. #147 hit the collision
first and chose in a preamble. Its critic asked for a ticket, so one PR a week re-made the
judgement. It also shipped with no `## Summary`, which no file allowed deleting.

Naming `nightly-improve-loop` as the template's exception leaves
[Show the shape, not the file list](#show-the-shape-not-the-file-list) arguing against it. Moving
the grading out of the body needs a new `writing.budgets` kind (#147's grading section is 3527
characters, 2327 over `comment`, 2027 over `journalEntry`, and
[only bodies are unbudgeted](#budgets-not-adjectives)), and `AGENTS.md` forbids that config edit
riding the skill edit, so it costs two PRs across two weeks. So the template gained the two
headings `nightly-improve-loop` needs, as conditional sections below `## Preview`. The dispatcher reads only
`## Phases` (`dispatcher/markers.mjs`), a scan that breaks at the next heading of any level, so a
new `##` costs it nothing. The length exemption now covers the grading section, and `finalize-pr`
step 7 cites `pr-template.md` instead of stating the outline's position itself.

## A routine cannot reach the GitHub API

Not "should not." **Cannot**, by any client. Measured in a routine on 2026-09-02:

| Path or call | Result |
| --- | --- |
| `gh` (`command -v gh` · `ls /usr/bin/gh` · `find / -name gh -type f`) | absent; downloaded to `/tmp` it runs, `gh version 2.63.2` |
| `gh api repos/<in-session repo>`; `curl` `repos/…` with the token **and** without | **403**, byte-identical: "GitHub access is not enabled for this session. An org admin must connect the Claude GitHub App" |
| `search/issues` | **403**: "sessions are bound to their configured repositories. Use repository-scoped endpoints" |
| `graphql` | **403**: "only the pinned set of PR-review operations is served" |
| `/user` · `mcp__github__*` | **200** · works, scoped to the session's configured repositories |

`api.github.com` connects to `peer=127.0.0.1` behind a `CN=CCR Upstream Proxy CA (staging);
O=Anthropic` certificate: a TLS-intercepting proxy that allowlists **by path, regardless of
credential**. An invalid PAT, `Bearer` or `token`, or no auth header draws the same 403, so **a
self-managed PAT buys nothing**, and connecting the org's Claude GitHub App, as the 403 asks,
changed nothing. `example.com`, `de.sentry.io`, Railway apps, `raw.githubusercontent.com` and
`codeload.github.com` answer, and `git` fetch and push work through the credential helper.
**Decided 2026-09-02: no self-hosted relay.** The merge gate already works (MCP fetches,
`merge-verdict.mjs` decides), and a relay costs a service and a five-repo PAT in an environment with
no secret store, for a cosmetic win. Search and GraphQL are the real ceiling: search is
cross-repository by design, and the worklist (`assignee:<bot>` over five repos), the journal counts
and the awaiting-you table are all searches. `/user` answering 200 makes the token look healthy and
the repo look missing. **So a script never fetches.** `docs/routine-setup.md` claimed for weeks
that `gh` "ships in the image", the licence to write scripts that pass locally and fail silently.

**Re-measured 2026-11-08: the path allowlist is gone.** `gh` ships at `/usr/local/bin/gh`
(2.89.0), and the proxy answers.
`gh api -X GET search/issues -f q='<repo: qualifiers> is:issue is:open label:proposal'` returned
`total_count` 14; the `type:Roadmap` query 25; `gh api repos/sydevs/claude-workflow` the
repository. The table above is history. Two of the things it decided still hold, for reasons that
were never about the proxy. **A script never fetches**, because a script that fetches passes on a
laptop and fails silently in a routine, whatever the network allows. And **a write goes through
`mcp__github__*`**, which is scoped to the session's own repositories, so a mistyped owner cannot
reach a repository nobody attached.

What changed is the read, and the reason to change the rule is not that `gh` works — it is that
`mcp__github__search_*` comes and goes. It was absent on 2026-11-01, 11-02, 11-03, 11-04 and
11-08, and present in other sessions the same week (#233). Five audit nights each spent five
`list_issues` calls on a proposal ceiling that is one indexed search, and journalled it as
friction; `nightly-improve-loop`'s escalation count and roadmap set were floors from reads rather than
counts for two weeks running. So `shared-start-run` names `gh api -X GET search/…` as the fallback for a
search: the ceiling that mattered was never the credential, it was that search is
cross-repository by design and no `list_*` call expresses `reviewed-by:` or `type:`. A body read
joined it a week later, for its own reason — see below.

**And the fallback is projected, because the saving is otherwise spent on output.** The proposal
ceiling is one integer. The bare command answers it with 195,787 bytes — 30 issue objects in
full — against 2 bytes for `-f per_page=1 --jq .total_count`, measured 2026-11-08. The five
`list_issues` calls it buys out cost less than that.

## A run without the GitHub MCP server uses `gh api`

Since 2026-11-30 the routine sessions have had no `mcp__github__*`. The server refuses to register
with HTTP 403 ("sessions are bound to their configured repositories"), or asks for a sign-in no
routine can give. The last journal entry naming an MCP call was posted at 01:48Z that day, and the
first naming the `gh` fallback at 22:52Z. `shared-start-run` then required `mcp__github__get_me` before
anything else and forbade a `gh` write, while each session's own GitHub instructions named
`gh api` as the stand-in for an absent `mcp__github__` tool. Each run picked a side.

Most picked `gh`. From 22:52Z on 2026-11-30 to 23:25Z on 2026-12-01, 78 of the 79 runs that
journalled (sydevs/claude-workflow#337, sydevs/claude-workflow#339) made their reads and writes
through `gh api`, finished, and logged the breach as friction. The runs that kept the rule did
nothing at all. Five of the six `review-pr` dispatches on sydevs/claude-workflow#340 stopped at
identity within two minutes, wrote nothing, and held the lock to its 45-minute deadline. The sixth
used `gh` and posted the review. A rule that most runs broke to get anything done, and the rest
died on, protected nothing.

The reason writes stayed on MCP no longer tells the two clients apart. The 2026-11-08 paragraph
above kept them there because MCP is scoped to the session's repositories, so a mistyped owner
cannot reach one nobody attached. The proxy now scopes `gh api` the same way: a `claude-workflow`
run on 2026-12-01 read its own repository and was refused the other four. So `gh api` is the rule
wherever MCP is absent, for reads and writes, with the owner and repo taken from config. MCP stays
first where a session has it: one set of calls reads the same locally and in a routine
(`shared-format-ticket`).

The REST path needs no new tool. A review is one `POST pulls/<n>/reviews` carrying its inline
comments, which is what that sixth run sent. GraphQL stays refused, so an operation only GraphQL
offers is still a missing tool.

## A body is read to disk before it is edited

A ticket body is the spec and a PR body is the map, and both are state the next run grounds from
(docs/why.md#ground-from-the-body-never-the-thread). Neither
`mcp__github__update_pull_request` nor `issue_write` takes a patch: each replaces the whole body.
And no MCP read puts a body in a file — `issue_read` and `pull_request_read` return it as
JSON-escaped text inside a tool result. So a run that wants to change one line has to re-emit
every other line from what it can see, and a 20 KB body re-emitted by hand is a corruption risk
that no gate catches.

Runs priced that risk and mostly declined it. In the week to 2026-11-14, 17 sessions across 6
days reported the retype, and the record shows what it cost: sydevs/SahajCloud#1082's `⚠` line
survived a third flagging, #1075 kept saying "two snapshot-only migrations" when there were
three, #1155's ToggleGroup block still described pre-merge code, and three joined changes shipped
with no `## Summary` bullet the join rule requires — *"Resending this PR's ~30k-character body to
add one line risked corrupting it"*. One run moved code rather than correct a ticket criterion
that said 302 where the code answered 307, because the ticket body was 30 KB.

Four runs found the answer themselves and ran it against the rule: `gh api repos/<org>/<repo>/pulls/<n>
--jq .body`, edit, write back through MCP, diff the readback — *"`shared-start-run` allows `gh` for a
search only, so that read is outside the rule"* (sydevs/SahajCloud#1135, #1134, #1105, #1104).
The rule was wrong, not the runs. A read is the one thing `gh` adds here that MCP cannot, the
write still goes through `mcp__github__*` where the repository scope lives, and the readback diff
is what makes the round trip checkable rather than hopeful.

A later week found the rule's own blind spot. `Neither tool takes a patch` reads as `neither tool
writes a long body`, and in the week to 2026-11-21 three runs stopped there: sydevs/WeMeditateWeb#313
(*"an 18 KB body must be retyped, which is the corruption the rule exists to prevent"*), #283
(*"correcting one stale line risks corrupting the body it retypes"*) and #293 (*"the file the
read-to-disk rule produces has no writer"*). All three left a known-stale body on a PR the next
run grounds from, which is the failure the rule was written to stop. Four more wrote the body with
`gh api -X PATCH`, which `shared-start-run` bars, and that path rewrites the trailing attribution
(sydevs/WeMeditateWeb#283, #316, sydevs/SahajAtlasWeb#442, sydevs/SahajCloud#1231 — where it
appended a Claude Code footer to a *ticket*).

One tool behaviour has to be stated, because every run that met it spent a write on it and three
journalled it as corruption. The trailing Claude Code attribution block belongs to the server,
which rewrites or removes whatever a run sends there and answers 200. Eight PRs on three distinct
days in the week to 2026-11-21 watched `update_pull_request` and `issue_write` drop a trailing
`_Generated by [Claude Code](https://claude.ai/code)_`, several re-sending it and losing it again:
sydevs/SahajAtlasWeb#442 and #446, sydevs/SahajCloud#1240, #1245 and #1231,
sydevs/claude-workflow#294, #295, #299 and #302, sydevs/WeMeditateWeb#290. On 2026-11-22 a
`create_pull_request` carrying the other form, `🤖 Generated with [Claude Code]` plus a session
link, came back rewritten to the first — so the block is replaced, not merely stripped.

Either way the rest of the body round-trips byte for byte: 9.4 KB on sydevs/SahajCloud#1245, and
29,754 characters over 345 lines on sydevs/claude-workflow#304, whose only other differences were
two sentences its author reworded in flight. That is what makes the readback diff worth reading —
a difference outside that block is a real one.

There was never a missing writer. The retype those three runs feared is the one thing reading the
file to disk removes.

This does not reach the other half of the same tool gap. `issue_read method:get` has no field
projection, so `shared-start-run`'s lock re-check — once before the first write and once before every
push — pays the whole body each time: about 15k tokens a check on a 30 KB PR
(sydevs/SahajCloud#1088, 2026-11-10). A fix there is the MCP server's, not a rule's.

## A routine cannot send SMTP

A routine reaches the network only through an HTTPS proxy, so SMTP to Mailpit's Railway TCP proxy
times out whatever the credentials (SahajCloud#807), and for weeks no loop PR carried an email
preview. #847 and #853 blamed a missing `SMTP_URL`, and this repo's setup guide said to add
`SMTP_URL` to the cloud environment, which could never have worked. The preview scripts post to
Mailpit's HTTP send API (`POST /api/v1/send`) instead, which a routine and a laptop reach alike
(SahajCloud#854). The cloud environment carries the ordinary Mailpit login, `MAILPIT_UI_AUTH`, which
reads every captured message. That is safe only because none is real: previews have their own
databases, and production mail goes to Resend. If Mailpit ever captures production mail, the
routine needs a send-only credential (`MP_SEND_API_AUTH`). `SMTP_URL` still matters, but only where
the **app** sends mail: Railway previews and a local `pnpm dev`.

## Draft is the PR's baton

**Pull requests have no fields**, so a PR's state must come from something GitHub already models.
`draft` fits: one bit, indexed (`draft:true` / `draft:false`), visible in every list view, and
already meaning "the author is still working on this" to every human. The old model moved the
assignee instead, a hand-back on every unit of work and a hand-forward from the reviewer, so
assignment answered *whose is this* and *is it finished* at once, ambiguous in exactly the cases
that mattered. Two invariants make the new model work:

- **A draft is the loop's turn. Ready is a person's turn.** Every PR opens as a draft, whoever opens
  it, and only the loop marks it ready, once: CI green, the critic run, its threads answered. The
  reviewer is asked then.

  It used to depend on the author. A bot's draft was worked, a member's draft was left alone until
  they marked it ready, and a thread on a member's own PR was read as a note to themselves. So the
  same flag meant "the loop is working" on one PR and "nothing will happen" on the next, and every
  skill and every person had to know which. A branch pushed as a draft by mistake sat for days. A
  ready one put the reviewer's name on a PR the critic had not read.

  Two results to know. A person who turns a ready PR back into a draft hands it to the loop, which
  marks it ready again. To stop the loop instead, [pause the PR](#a-pr-is-paused-by-a-label). And
  GitHub refuses auto-merge on a draft, so nobody arms one before the loop is done with it.
- **The loop never writes a PR's assignee, at all.** It finds its own PRs by `author:<bot>`. An
  early migration assigned the bot to every open PR so `assignee:<bot>` would find them, which
  doubled up with the reviewer's own assignment and made the field mean two things at once.

Leaving the field alone lets **a human delegate a PR the bot did not write by assigning it to the
bot**, and withdraw the delegation by unassigning it.

## A PR question is a thread on the line

The docs route told a run to put a decision point under `## Open questions` in the PR body. The
template had no such section and forbade adding one, so a run broke the template or dropped the
question. Even where it landed, a body section is read once, above the diff, and nothing makes
anyone answer it before the merge. A review thread on the line fixes all three: the reviewer meets
it inside the diff, the ruleset refuses to merge while it is unresolved, and a reply is an event
the dispatcher already routes to `address-review`. The run builds its recommended option first, so
a different answer costs one commit. Every question carries options, their implications and a
recommendation: a bare question makes the reader redo the analysis the run already did.

**Why a marker, not the review state.** The dispatcher treats an own-rooted thread with no reply as
the critic's finding and fires `address-review`. GitHub refuses `REQUEST_CHANGES` from a PR's own
author, so critic findings and questions are both `COMMENT` reviews by the bot. So each question's
root carries `review.questionMarker`, which the dispatcher reads as the person's turn, and which
exempts it from `review-pr`'s exclusive right to start threads.

## The board is a lens

The org project (`projects.url`) shows every open issue and PR in a `Status` lane, Awaiting for
anything needing a human. **The dispatcher derives `Status` after every plan, and no session reads
or writes the board.** At first GitHub's built-in workflows set `Status`. The
dispatcher took that write over with every other mechanical write, and the built-in `Status`
workflows are off so two writers never race. **Routines cannot reach Projects v2 at all**: probed
live on 2026-09-03, zero `mcp__github__projects*` tools resolve in the routine environment. **The
board is derived, so it lags**: a run reading it would hit `#search-lags-the-review-that-feeds-it`
in full, so the dispatcher writes `Status` from the record, relationships and PR, never as input
(why: docs/why.md#status-is-derived-never-read). The journal dropped its
`📋 Awaiting you` table for the same reason: the board answers "what needs me" continuously, so
restating it every run was a second implementation of one rule. The journal keeps what the board
cannot show: why a run failed, what a ceiling cost, which rule misfired.

## The rules cost more than the output

Measured, after the loop's comments looked like the problem:

| | |
| --- | --- |
| Skills loaded every run — `preflight` + `work-routine` + `journal` + config | **~148,600 tokens a day** |
| Every bot comment ever written, in total | ~152,000 tokens |

The output was never the largest line. **Bot ticket bodies run shorter than the reviewer's** (4,854
characters against 5,610), so bodies were never the problem. **One journal thread ran to 134,000
characters**, and a single response returned 97,279 of them and broke the run that read it. Every
paragraph in a run-loaded skill gets read eleven times a day, for as long as it exists. The
register, Simplified Technical English (ASD-STE100), is vendored into `preflight` because the
upstream skill runs 16,260 characters. `workflow/lib/ste-lint.py` is vendored from
`github.com/danyuchn/asd-ste100-skill` (MIT).

## Budgets, not adjectives

The rule this replaced read: *"Past roughly fifteen lines outside a `<details>`, it is an essay."*
Across 80 bot comments, **51% of all bytes sat inside `<details>`**, beyond the rule's reach though
still read at full token cost. The visible half ran to 3,364 characters, about forty lines.

- **A limit that exempts a container names where to hide.** `budget.mjs` counts the whole
  artifact, `<details>` included.
- **A limit with a discretionary exit is not a limit.** "Roughly" let every entry count as roughly
  compliant. The script returns over or under, and no clause permits an explained overage.

Ticket and PR bodies stay unbudgeted on purpose: they are state, and the grounding rule reads them
instead of the thread.

## A verdict word, not an exit code

`check()` has always returned `UNBUDGETED` for a kind `writing.budgets` does not name, and the CLI
exited **0** on it, so a typo'd or unnamed `--kind` read as a pass. That is how a review body spent
three weeks measured against `comment`'s 1200 (#145). `--fit` already exited 1 on `UNBUDGETED`, and
`shared-finish-run` read that as *"cut prose from Friction"*, so a run that mistyped the kind was told,
forever, to cut text never over budget. The exit code cannot carry the difference, because both
answers are "not OK". So every verdict but `OK` now exits 1, and the skills act on the printed
word: `OVER` means cut, `UNBUDGETED` means fix the kind and cut nothing. Fixing only one half would
have left the loop acting on the wrong signal.

## A review body has its own budget

`writing.budgets` had three kinds, and a submitted review body was none of them, so `review-pr`
measured it as `comment` (1200) while asking for a holistic assessment, ranked findings, and a
What-was-checked section with enough evidence to check a clean verdict. SahajAtlasWeb#237 hit
1200/1200 only after cutting evidence. SahajCloud#874 dropped a PR-size note that was not wrong,
only last. SahajAtlasWeb#233 shipped with **no `identity.commentMarker`** (body 1197, marker 124).
SahajCloud#861 took nine trim passes to fit three sections and five findings.

**2000 is measured, not guessed.** Marker 124, harness attribution footer 58, `review.bodyHeader`
24: 206 before a word of review. Observed prose ran 1318 to 1913, so 2000 clears the 1318–1659 band
and still binds at the outlier. Raising `comment` was refused: it would loosen every ticket and PR
comment. What may never be cut (the marker included) is a general rule, so it lives in `shared-start-run`
beside "shorten by leaving things out, never by compressing", since `loop-write-ticket` and
`address-review` also fit the marker in `comment`'s 1200. An unnamed kind returned `UNBUDGETED`
with exit 0, which hid this gap for three weeks, so `workflow/lib/budget.test.mjs` now fails for
any `--kind` a skill names that `writing.budgets` does not.

## A budget charges prose, not the blocks a rule mandates

`writing.budgets` was written to bound what a later run pays to read, and `budget.mjs` counts the
whole artefact so that no container can hide text. Two of the things it counted were not the run's
to shorten: `identity.commentMarker`, which `shared-start-run` requires and forbids cutting, and the
harness attribution footer, which the server writes and rewrites — the blank line before `---`
included, because the separator is the server's too. 124 + 58: a fixed 182 the author cannot vary
means the number permits a different amount of prose in every artefact.

**The week of 2026-11-29 measured the cost.** Eight sessions over four distinct days spent four to
seven rounds of cut-and-remeasure, and two of them cut what a skill requires rather than prose —
*"seven trim rounds against What was checked, which the skill requires to carry its evidence"*
(sydevs/SahajCloud#1354), *"four trim rounds to hold 4 findings plus the evidence"*
(sydevs/SahajCloud#1351). The arithmetic was exact and repeated: of `comment`'s 1200, nine
`#discussion_r<id>` links cost 585 (sydevs/SahajCloud#1357) and the mandated blocks the 182 above,
leaving about 433 for words. `reviewReply`'s 600 left about 476 (sydevs/SahajCloud#1324).

**A run measures its draft, and the footer is not in it yet.** The server writes that block after
the check, so the relief a session feels is the marker's 124, and the footer's 58 is what keeps a
re-measure of the posted artefact within a newline of the draft's charge.
sydevs/claude-workflow#352's own adversarial review is one pair: GitHub hands back 2054 characters
ending in the 58-character footer, so the draft was 1996 — `OK` on `main` with 4 to spare, while
the posted artefact measures `OVER` by 54. This branch charges 1872 for both. That PR's
`address-review` summary comment is the second pair, on the kind that binds: 1289 drafted, 1347
posted, charged 1165 and 1166 — the comment separator is `\n\n\n`, so the posted shape pays its one
spare newline and nothing else.

So the limit is compared against what the run chose to write, and `reason` names both numbers.

- **A mandated block is not a container.** `<details>` is the author's choice and holds anything; a
  mandated block is one fixed literal, matched exactly. It is counted once however often it appears,
  because paying per copy would reward repeating it, and a contained duplicate is dropped rather
  than added; two blocks that merely share text are not caught, and nothing overlaps today.
  `budget.test.mjs` holds the cases.
- **No number in `loop-config.json` moves, and that is the point: the room for prose rises by
  exactly what the rules mandate** — and by nothing at all on a `journalEntry` draft, which carries
  no marker. Five numbers each hand-encoding its own offset is the computation
  re-derived five times that `CLAUDE.md` forbids, and a number cannot say *only when the block is
  there*. `review.bodyHeader`'s 24 characters stay charged: a heading is the run's own text.
- **For `reviewBody` that raise is real, not a restoration.** Its 2000 was sized *including* the
  mandated blocks, to bind at an observed 1913-character outlier. Three sessions on two days show the
  outlier is now the ordinary case, and that what binds is the findings list and the evidence the
  skill demands.
- **The literal is the harness's, so it can drift.** A drifted literal stops matching and charges
  the footer again, which is the safe direction; `budget.test.mjs` pins the fallback to the config.
- **It answers about a sixth of the measured pressure, and no more.** Thread permalinks scale with
  the thread count and no literal can bound them: 124 against 585 for nine links out of 1200. It
  would have spared the one- and two-round sessions, not sydevs/SahajCloud#1354's seven. The rest
  is a ceiling or a skill question, each reviewable only on its own, and the counts are in the
  weekly usage report.

## The marker check belongs in the script

`shared-start-run` says to append `identity.commentMarker` to every comment, and that the budget may never
cut it. Both are prose, and SahajAtlasWeb#233 shipped a review with no attribution while following
them. `CLAUDE.md` gives a mechanical rule to a script, and `budget.mjs` already holds the artefact
on stdin and the marker through `loadLoopConfig()`.

- **A sibling of `writing.budgets`, not a shape change.** Turning each budget into
  `{chars, marker}` would break `budget.mjs`'s two number lookups, the fallback's `deepEqual`, and
  every `--kind` call. `journalEntry` is absent from `writing.markerRequired` because
  `shared-finish-run` posts no marker.
- **`--fit` answers the rule too, before it cuts.** It applied no marker rule at all, so
  `--fit --kind comment` printed `OK` on a comment carrying no `identity.commentMarker` — the one
  answer `shared-start-run` says it cannot give. Two runs read that `OK` and posted unmarked
  (sydevs/SahajCloud#1127 and #1135, 2026-11-12). An artefact missing the marker is incomplete, so
  nothing should be cut from it yet. `journalEntry`, the one kind `shared-finish-run` fits, is
  outside `markerRequired`, so no shipped caller changes behaviour and the fix's own tests are
  its only exercise.
- **Presence, not position.** A loop comment carries the harness footer after the marker, so an
  ends-with test would fail a correct artefact. What #233 shipped was no marker at all.
- **Unconditional, not behind a flag.** A run that forgot a flag would get the silence this rule
  removes, so `check()` defaults the marker on and a budget-only measure needs an explicit opt-out.
- **New kinds declare themselves.** Listing the one exemption instead is the safer polarity, worth
  revisiting. A test requires every budgeted kind to be in `markerRequired` or its exemption set.

## Ground from the body, never the thread

`shared-format-ticket` has always said *"comments are conversation; the body is state."* Nothing enforced
it, so a run grounding a ticket pulled the whole thread, body plus six comments, about 27,000
characters, to learn what 4,854 already held. Reading the body alone costs a third of that, and
**when the body does not carry what a run needs, the body is the bug**: fixing it improves every
future read. The journal is the sharp case: one day's thread reached 134,000 characters, and a
single `get_comments` call returned 97,279 of them, exceeding the token limit and breaking the run.
The journal is now one rewritten document per day, and **no run calls `get_comments` on a journal
issue** — except `nightly-improve-loop`, once a week, at `perPage` 20 on the days whose title or tally
block names something only a comment carries.

## Lint measures style, not content

`ste-lint.py` counts passive voice, semicolons, and long sentences. `rule-delta.mjs` extracts every
bold-or-heading imperative and diffs the set, so it answers **is every rule still there?** The
`journal` rewrite took violations from 16 to 4, cut a third of the bytes, and dropped **Never read
the board back**, half of `#the-board-is-a-lens`. Lint scored it a clear improvement; the rule delta
named the loss in one line. Nobody can validate a skill by running it: an edit takes effect next
session, merging is the deploy, and a dropped rule surfaces weeks later with nothing to blame.

Markdown wraps a directive across lines, so whitespace must collapse before matching: skipping this
once reported `Never force-push someone else's branch` as deleted when it had never moved. A raw
diff of #48 reported 14 disappearances, 11 of them `Do not X` becoming `Never X`, so rewordings are
filtered; three survived, one genuine. It is a tripwire, not a proof: a plain-prose rule is
invisible to it, and `Never X` weakened to `Avoid X` fuzzy-matches and passes clean.

## hasWorkflows is a filesystem check

`mcp__github__list_workflows` is not in the routine's MCP build. Four runs in a row journaled its
absence under `⚠️ Failed`, for a fact on disk the whole time: every repo in `repos` is cloned into
the run before Claude starts, so `.github/workflows/*.yml` answers `hasWorkflows` exactly, for
free, and cannot 403. **When the run already holds the checkout, read the checkout.** The failure
was harmless (an absent `hasWorkflows` reads as *this repo has CI*, so the gate stayed closed), but
a recurring `⚠️ Failed` line trains a reader to skim the section that exists to be read.

## A search with no is: qualifier cannot see a PR

For three runs on 2026-09-04 the census reported **`label:awaiting` returns zero, while PRs
demonstrably carry the label**, and blamed the label or the index. `mcp__github__search_issues`
says *"Already scoped to is:issue"* in its own description, and the census query read
`$SCOPE is:open label:awaiting`. Every `awaiting` item that day was a PR. Measured in the 19:03Z run:

| Query | Returned |
| --- | --- |
| `$SCOPE is:open label:awaiting` | 0 |
| `$SCOPE is:pr is:open label:awaiting` | 3 — SahajCloud #692, #691, #686 |
| `repo:sydevs/SahajCloud is:issue is:open label:awaiting` | 0 |
| `repo:sydevs/SahajCloud is:open author:sydevs-bot` (control) | 8, **all issues**, no PRs |

The census read blank while three PRs waited on the reviewer, and two runs spent their `⚠️ Failed`
line on a false fact (`#hasworkflows-is-a-filesystem-check`). Since the fix the PR census sees
`awaiting` on PRs and the survey drift sweep reads it, so a run newly stripping `awaiting` off PRs
is doing it because of this change. `search_issues` with a hand-written `is:pr` stays the one tool
over `search_pull_requests`: one tool with one syntax is easier to check than two defaults.

## Search lags the review that feeds it

SahajCloud#679 was approved at 04:45:57Z. At 05:12Z, rung 1's `is:pr is:open author:<bot>
draft:false review:approved` returned **zero results**, though `pull_request_read
method:get_reviews` showed `Ardnived` / `APPROVED` against `51fdbeb`, the head commit. The PR merged
that run only because rung 2 read `get_reviews` on it for an unrelated reason. An empty result is
indistinguishable from "nothing qualifies", so the loop would have journaled "nothing qualified for
merge" as fact while approved, green work sat for a cycle. Rung 5 already re-checked `get_reviews`
before writing (*"Search is a derived index and can lag. This read is authoritative."*); rung 1
treated `review:approved` as a free filter. `draft:` is ours, so the index cannot lag us on it.
`review:`, `-reviewed-by:` and `commenter:` describe other people's writes, and need an
authoritative read before anything irreversible depends on them.

## Only the reviewer's approval counts

Once it was clear no MCP call returns `reviewDecision`, rung 1's first derivation counted the latest
state-bearing review from every login **except our own**. An adversarial pass caught it before
merge: `claude-workflow`, `SahajCloud`, `SahajAtlasWeb` and `WeMeditateWeb` are public, so one
drive-by `APPROVED` from any account would have satisfied `merge-verdict.mjs` in four repos where a
merge is the deploy. The stand-in was wider than what it replaced: GitHub's `reviewDecision` is
computed against branch protection and requested reviewers. A derivation replacing a field must
stay narrower than it, or it is a new policy under the old name. Until that PR the gate had never
fired (`reviewDecision` was always absent, so rung 1 held everything), which hid the
permissiveness. As `preflight` says of blocklists, *a one-name blocklist of ourselves fails open on
everyone we have not met.* `assignment.reviewer` already defines approval authority, and
`reviewDecisionFrom` now enforces it.

## A review list arrives one page at a time

`SahajCloud#714` collected **60 reviews**, and the loop declined to merge it three runs running,
each time telling the reviewer their last review was `CHANGES_REQUESTED`. They had approved twice.
`pull_request_read method:get_reviews` returns 30 without `perPage`, and
`github.rest.pulls.listReviews` 30 without `per_page`, so both readers saw the same first 30. **One
inline reply is one `COMMENTED` review**, and a long revision round posted about 45. The last
state-bearing review in that window was a day-old `CHANGES_REQUESTED` on a commit four merges old;
the approvals sat at positions 57 and 59. The `synchronize` handler read the same stale page, so
every merge of `main` re-added `awaiting` to an approved PR: the label was the hold's twin, not its
cause. Truncation drops the newest rows, where the decision lives, and fails both ways: a stale
`CHANGES_REQUESTED` holds an approved PR forever, and a stale `APPROVED` would merge rejected work.
So `reviewsLookTruncated` makes the gate refuse a list that ends on a page boundary, where "I cannot
tell" is the correct verdict.

**It recurred in the check-run list.** `SahajAtlasWeb#562` carried **139 check runs** on one head.
`filter: 'latest'` keeps a row per NAME, and the dispatcher's own `dispatch / act (…)` legs mint a
fresh name per event, so page 1 held nothing but names `ci.ignoreCheckNames` drops and the required
checks sat on page 2, every one of them green. `gather` read one page, reported no check runs at
all, and the record explained that absence as a merge conflict — on a PR whose `mergeable` was
`true`. A short page ends that read, not the API's own `total_count`, which need not match the rows
a filter returns.

## A conflicted PR schedules zero CI runs

A conflicted PR has no computable merge commit, so GitHub schedules **zero** workflow runs for it,
silently. The checks list shows only non-Actions entries (a Railway or Cloudflare deploy still
happens, since those build the branch head), and the run list stays empty. It reads like a stuck
scheduler. Waiting is futile. A run that predates the base moving is stale, and it makes a
conflicted PR look tested when it is not.

⚠ **An empty checks list is not proof of a conflict.** A truncated read of a long list looks
identical, and did ([A review list arrives one page at a
time](#a-review-list-arrives-one-page-at-a-time)). Read `mergeable` before believing the reason.

## A conflicted draft is resolved too

The dispatcher fired `resolve-conflicts` only on a ready PR. Almost every loop PR is a draft until
the critic has run, and a conflicted PR schedules no CI. So a conflicted draft never went green,
`fix-ci` told itself "Actions dispatches resolve-conflicts" and stopped, and the PR sat until the
orphan sweep. Drafts are resolved now, since a conflict prevents the green CI that the critic waits
on. Because `resolve-conflicts` pushes nothing on a semantic conflict, a second fire on the same
head is refused, as `fix-ci`'s is: the PR waits on a person, and a push asks again.

## Every revision starts from the current base

`address-review` was forbidden from merging the base, even when asked, and `dispatcher/decide.mjs`
fires `resolve-conflicts` on `CONFLICTING` alone, so no handler could merge a PR that was merely
behind. On 2026-10-16 SahajCloud#912's reviewer asked for something needing `JobStageView`, merged
to `main` in #972 an hour earlier. The session could not import it (TS2307), pushed nothing, and
asked a human to click *Update branch* and mention the bot again. The refused merge was clean.

Now every `address-review` run merges the base first. A fix cannot miss what the base added, the
lean gate tests the code that would land, and a conflict surfaces while a session is on the branch.
This settles sydevs/claude-workflow#160: an `@sydevs-bot` request needs no special authorisation.
The ban came from SahajCloud#769: three conflict essays in twenty-five minutes, costly for the
essays, not the merges, so a clean merge earns one line and a semantic conflict aborts the merge,
not the run. Accepted cost: *changes since your last review* now includes what the base gained.
Retired reasons, not to come back: `claude-workflow` has no merge queue (and `ci.noCi` listed it
then); a preview builds the branch head
([A conflicted PR schedules zero CI runs](#a-conflicted-pr-schedules-zero-ci-runs));
and the re-flagged approval ([A review list arrives one page at a time](#a-review-list-arrives-one-page-at-a-time))
is gone, as the `synchronize` handler makes a bot push a `note` now.

## A test fixture defines the world the test lives in

A run's unit fixture declared `Managers.roles` at the top level, "because that was easier to write
than the real config." In the real collection `roles` sits inside a `tabs` field, so the fix under
test was **completely inert on the branch, while lint, typecheck, and 1,527 unit tests all
passed.** Only two integration assertions caught it. More tests cannot fix this: a wrong fixture
defines the world every assertion in that file is evaluated against. A one-line pre-mortem is cheap
because it happens before the fixture exists, while the assumption is still conscious.

## A script here never fetches

Every script under `workflow/` takes JSON on stdin and returns a decision. None opens a connection
to GitHub. Four scripts once shipped calling `gh`: all passed every local test, none could run in a
routine, and they were abandoned within a day. Keeping them meant two implementations of every rule,
one local and one in skill prose running eight times a day. That is the defect that made the merge
gate unsafe: `get_status` versus check runs was never a fetching bug, but two readings of "green"
with no single home. **The run gathers, the script decides.** That gives up a scripted census's
token savings for one implementation, exercised identically everywhere. A script earns its place
when its input is small enough to transfer and its logic subtle enough to get wrong in prose:
`merge-gate` and `branch-preview-url` clear both bars, while a census, a count, and a markdown table
clear neither.

---

# reflect

## Reflect edits the profile only on recurrence

One comment is weather. Two PRs with the same theme make a pattern. A profile that absorbs every
remark verbatim converges on exactly the long DO/DON'T checklist the profile-plus-stance design was
chosen to avoid — a document the review skims instead of weighing. The gate keeps the profile a
model of the reviewer's *intent*, which generalizes to cases the week never showed, rather than a
transcript of their incidents, which does not. It also keeps the weekly diff small enough for the
reviewer to actually audit their own portrait.

## The critic's recall is counted weekly

Profile value 1 asked every layer to pay rent from the day it was seeded, and the 2026-11-15
refinement asked the review to read a grown file whole. Each time the reviewer flagged what the
critic passed, the reflection read a profile gap and added text, and the misses went on. A count
shows whether a change to the critic's steps worked, which another paragraph cannot. Option picks
and answers to the bot's questions are left out: they measure the builder's questions, not the
critic's reading.

---

# The plugin itself

## One copy of each skill, the differences as data

The four product repos once kept separate copies of the same workflow skills, held to a spec that
required byte-for-byte matches. By the time this plugin was written the copies had drifted 90 to
250 lines apart, steps had different names in each repo, and the drift audit compared against a
directory that no longer existed. Prose copied several times cannot stay in sync. So there is one
copy of each skill, here, and what genuinely differs lives as data in one `.claude/workflow.json`
per repo.

## An installed plugin does not track main

`AGENTS.md` said "no version bump matters," because `main` is consumed live. That holds for the
cloud routines, which fetch skills fresh each run. It was never true of `/plugin install
workflow@sydevs`: the install records a `gitCommitSha` in `~/.claude/plugins/installed_plugins.json`
and unpacks into `~/.claude/plugins/cache/sydevs/workflow/<version>/`, and neither is revisited.
While `version` read `0.1.0`, every session on that machine loaded install-day `main` forever.

On 2026-09-04 a maintainer's session filed a ticket with no Type, Priority, Effort, or Stage. The
loaded `file-ticket` was commit `864e72e`, the repo's first, pinned at install on 2026-08-27 and 53
commits behind a `main` that had since grown `shared-format-ticket`, the native issue fields and `Stage`.
Twelve of seventeen skills were missing from that cache, and the marketplace clone sat nine commits
behind. `version` is the cache key, the only thing that invalidates it, so bumping the manifest is
a required part of any skill change, not a release ceremony.

## Cleanup touches only its own session

A maintainer runs several local sessions at once. On 2026-11-25, while `cleanup` was being written,
one laptop held two Ladle servers and three dev servers from other live sessions, ten worktrees
across four repos, ninety-odd local branches, and two SahajCloud databases whose worktrees were long
gone. A sweep that stops "every Ladle" or removes "every clean worktree" kills a neighbour's work
mid-test. So `cleanup.mjs` acts only on what it can prove is this session's, and deletes only local
branches: GitHub deletes a merged branch itself, and an unmerged remote branch is the only copy of an
open PR.

**Ownership is stamped at creation, not inferred from transcripts.** The first version decided
ownership by whether a transcript named a thing, and refused anything another live session's
transcript named. It fed itself: every `scan` printed every worktree and branch in the repo, so
after one cleanup, every other open session's transcript named everything, and every later cleanup
refused its own work as "named by a live session". It also refused the worktree it ran in: its
own `lsof`, started there, listed itself as a process holding it. Now the `stamp-ownership` hook
snapshots worktrees and branches either side of each call that can create one, and stamps what
is new, in git itself: a `claude-session` file in the worktree's admin directory, and
`branch.<name>.claudeSession` (`workflow/lib/stamps.mjs`). Git deletes both with the thing.
Cleanup then needs no transcript but its own: `self` it removes, another live session's it only
counts, and an orphan (a dead session's, or unstamped) it prunes when nothing would be lost, and
every command runs at `/` so it never holds what it removes.

Two risks are accepted on purpose. A neighbour's branch created during this session's creating
call is stamped as this session's if the neighbour's call ends last, because the first stamp
wins. An earlier draft demanded that the call name what it stamps. It missed `../x` worktrees,
`gh pr checkout` and a nameless `EnterWorktree`, and let `git commit -m fix` claim a neighbour's
`fix`. And a live session's unstamped worktree, made by a script the hook cannot see, goes when it
is clean and fully pushed. In both cases the committed work is safe on GitHub, and nothing else is.
`remove` runs `dev-server.sh teardown` first, and a same-repo worktree's database name fits the main
checkout's template, so `isOwnDatabase` does not call it foreign: the second case drops a dev
database that is on no remote. Teardown is not restricted to `self`, because that would strand a
database on every orphan prune, and the removal is the one moment teardown can still run.

A database goes only with the worktree that owns it, through `dev-server.sh teardown`. Cleanup
never hunts for databases whose worktree is gone: nothing proves which checkout made one (a second
clone's worktrees are invisible to this one, and `stop` deletes the state file that records it),
and a dropped database cannot be recovered. A stray one costs disk space; drop it by hand.

## A missed version declaration passes CI

`nightly-release` named three places SahajAtlasWordpress declares its version: the plugin header,
`readme.txt`'s `Stable tag`, and `package.json`. `package.json` there is dev tooling, declares no
version, and `.distignore` keeps it out of the zip. The list omitted `SAHAJ_ATLAS_VERSION` in
`sahaj-atlas.php` and `version` in `blocks/embed/block.json`. `SAHAJ_ATLAS_VERSION` is the `$ver`
on every enqueued asset, so a missed bump runs new PHP against the previous release's cached
`atlas-page.css` and `atlas-page.js`. `release.yml` compares the tag against the plugin header
only, so the build stays green. The v0.2.0 run caught it only by grepping for the old version.

A list of declarations is a copy of the repo's shape and goes stale; grep for the old version
instead. Since sydevs/SahajAtlasWordpress#33, that repo's CI checks the four known declarations on
every PR. The grep stays, for a fifth.

## Merging a version bump is the release

`nightly-release` ended with the run pushing a `v*` tag once the bump PR merged. On 2026-09-25 the push
got `HTTP 403`: a cloud session pushes `claude/*` refs only, and no MCP tool creates a tag or
Release. It was also unreachable: the bump run ends before the merge (`#push-and-end`), and no
handler runs after one. The v0.2.0 bump merged 2026-09-18 and sat untagged a week while 13 sites
stayed on 0.1.0 (sydevs/SahajAtlasWordpress#31, sydevs/claude-workflow#126).

Such a write normally goes to a person (`#a-write-we-cannot-make-is-handed-over-not-thrown`), but
Actions can make this one. So `release.yml` runs on every push to `main` and, when the header names
an unreleased version, tags, builds and publishes; the human decision is the bump PR's approval. It
stays one job, because a tag pushed with `GITHUB_TOKEN` starts no other workflow. `GITHUB_TOKEN`
also may tag only a commit whose `.github/workflows/` matches a branch tip, which v0.2.0's bump
predated (sydevs/SahajAtlasWordpress#34). So it tags the bump commit, else `main`'s tip if plugin
files are byte-identical, else fails naming the manual command. A failed publish shows red on
`main`; Friday's publish check turns it into a ticket.

## Fit the journal, do not negotiate with it

`budget.mjs` answered only over or under, so a run that went over regenerated the whole body and
re-checked. On 2026-09-07 the 17:03 run did that thirteen times between 17:38:45 and 17:49:38,
shedding 1,557 characters in steps of 3 to 800. It reached 3,999 of 4,000 at 17:41:46, then wrote
a fresher `Last:` timestamp and spent four more re-checks getting back under. The 15:04 run spent
1 minute 43 of its twelve on five such rewrites. Each applied a fixed, written rule: drop the
oldest `📄 Did` lines first, never cut a failure. A fixed rule evaluated by a model eleven times a
day is eleven chances to differ, the same reason `merge-gate.mjs` exists. So the script cuts, and
the run writes.

A 200-character reserve came from that run, because the `Last:` rewrite broke a body fitted to the
last character. Since #71 the entry is a write-once per-session comment, and the headroom only
over-cut: it ate the whole `📄 Did` section of a 1,355-character entry against a 1,500 budget
("532 to spare"), and took a second line off a 1,599-character one already cut to 1,433. `--fit`
now cuts to the budget and stops.

## Actions observes, classifies, locks, and fires

The polling loop paid the same census on every fire. On 2026-09-07 it fired eleven times. Four
consecutive runs, 12:05 to 15:04, started nothing at rung 3 because three PRs awaited one Approve
click, and each paid for the census and a journal rewrite. A run that shipped a PR then watched CI
for twelve minutes, and its 47-minute length left thirteen before the next fire.

Every rung waited on a GitHub event, and the clock was a proxy for them. GitHub Actions already ran
on every one, so the dispatcher is that workflow grown up: it classifies the event with no tokens,
applies the lock, and fires one routine per handler with a pointer. Routine GitHub triggers could
not do this: they see `pull_request`, `issues` and `release` only, never a comment, review or
check, and carry no author filter.

## GitHub owns the merge

The dispatcher used to merge on its own verdict: one approval, every thread resolved, CI green.
That derivation failed three ways, each with its own heading. A stranger's drive-by `APPROVED`
would have satisfied it, in four public repos where a merge is the deploy
([Only the reviewer's approval counts](#only-the-reviewers-approval-counts)). It read 30 of 60
reviews and declined an approved PR three runs running
([A review list arrives one page at a time](#a-review-list-arrives-one-page-at-a-time)). Its
reading of *"green"* lived in two places ([A script here never fetches](#a-script-here-never-fetches)).

Each was a bug in re-deriving a verdict GitHub already computes from the same conditions. So
`mergeVerdict` is gone from `gather`, and the ruleset decides, with the merge queue rebasing and
testing in the four repos that have one. The dispatcher only **arms** auto-merge at mark-ready, the
first moment GitHub permits it (auto-merge is refused on a draft, and every bot PR opens as one). A
refused arming is handed over
([A write we cannot make is handed over, not thrown](#a-write-we-cannot-make-is-handed-over-not-thrown)).
`mergePolicy.loopMayNotMerge` names repos never armed. It named `claude-workflow` until its
ruleset gained the same gate as the product repos: one approval, the `test` check, resolved threads
and the queue. The approval is the person deciding, so arming no longer skips one (2026-11-17).
The exception is the owner's own PR, which the bot approves, so the owner arms it instead
([The owner arms their own PR](#the-owner-arms-their-own-pr)).

## The lock label is the lease

Two sessions on one item write over each other, and neither can tell. The label the dispatcher
applies before it fires, and the session removes as its last write, says which. While it is on, the
dispatcher fires nothing else at that item and records new events as rechecks; when it comes off,
the dispatcher re-derives from live state and dispatches whatever is pending.

One label, `bot:working`, serves issues and PRs, since a PR has no fields. Handler, attempt and
session link live in a status comment the dispatcher edits. The session reads the label before its
first write and before every push; gone means stop. The sweeper removes a label whose session
passed its deadline. The label is the lease a session **reads**; it does not decide a contest
between two dispatcher passes — see *The lease is a ref, not a label* below.

## Push and end

`finalize-pr` step 8 polled CI up to twenty times. On 2026-09-07 the 17:03 run pushed at 17:36 and
CI went green at 17:45; in between it started five overlapping waiters, called `get_check_runs`
eight times, and had one foreground `sleep` refused by the hook. CI completion is an event: Actions
settles the head SHA with `merge-gate.mjs`, dispatches `fix-ci` on red or the critic or mark-ready
on a green draft, and arms auto-merge at mark-ready. So a session pushes and ends, and never holds a
lock while doing nothing.

There is no exception. The preview deploy was one, as a bounded wait in `finalize-pr`, because
nothing else filled a preview with data. Links built from a committed fixture need no deploy
([A preview loads a fixture committed in the diff](#a-preview-loads-a-fixture-committed-in-the-diff)),
and a failed preview deploy is the dispatcher's to route to `fix-ci`, never a session's to wait on.

## The bot-actor exception

The dispatcher ignores the bot's own comments and reviews, or every reply would fire an empty run.
One bot event is load-bearing: the adversarial review, a `COMMENT` review by the bot on the bot's
own PR whose body starts with `review.bodyHeader`. Its threads are the critic's findings, which
`address-review` adopts or rebuts. The dispatcher keys on all three (header, author, PR author), so
an on-demand review of a human's PR never dispatches the bot to answer itself. The other bot events
that matter are pushes, which cause CI.

## The payload is a pointer

The `/fire` endpoint wraps whatever the caller sent in a block the session is told not to obey. The
caller is our workflow, but its bearer token could leak and fire any text. So the dispatch record
carries pointers only: repo, number, handler, lock, deadline, journal. `payload.mjs` validates the
shape and refuses anything else, and the session re-reads every fact from GitHub.

## One routine per repo, one prompt

The polling routines' prompt restated nothing, because restated rules went stale twice. The first
event-driven design had thirteen routines and prompts, one per handler. Nothing that differed
needed a routine: the handler is a record field, and `handlers.<handler>.skill` in
`loop-config.json` names the skill. A routine fixes which repos it clones, and every handler works
on one item in one repo. So there is one routine per repo, cloning it and its producer, and one
prompt kept verbatim in `docs/routine-setup.md`. It restates two rules — the lock is the lease,
push and end — because they must hold even when the `claude-workflow` clone fails.

The cost is one model and tool grant per repo: a short `loop-write-ticket` answer runs on the same Opus
as `implement`, five to eight turns. "Never pushes" is a skill rule now; the lock label and the
dispatcher's actor filter were always the controls that mattered.

## A mechanical handler runs on a lighter model

[One routine per repo](#one-routine-per-repo-one-prompt) put every handler on Opus. The usage limit
on the routines account then became the loop's throttle. From 2026-11-22 to 25, `resolve-conflicts`
and `fix-ci` were 86 of 214 sessions. Both are bounded jobs: a merge of the base, or one red check
against a lean gate. Both already hand back what they cannot settle (a semantic conflict, a red
check no pass can fix), so a weaker model costs a hand-back, never a guess.

A handler's `model` names a lane routine of its own, keyed like a repo, so it needs no new
mechanism and no second key: `ROUTINE_ID_<MODEL>`, `ROUTINE_TOKEN_<MODEL>`,
`dispatch.routines[<model>]`. One lane routine serves
every repo, so it clones all five. A lane with no id or token falls back to the repo's routine, so
the config can merge before the routine exists, and removing the secret is the rollback. Review,
implementation and address-review stay on Opus: they are where the judgement is.

## A closed item is nobody's turn

sydevs/SahajCloud#747 merged while a session held the lock. Two minutes later the unlock path
re-derived the PR, got only a Status write, called it idle, and gave a merged PR `awaiting`. The
idle test asks whether the plan contains a fire, an arming or a mark-ready; on a closed PR the
answer is no by definition, because the work is finished. So the unlock path checks PR state first,
and a closed PR clears `awaiting` and `stuck` instead of gaining them.

## The critic skips small PRs

An adversarial review costs an Opus session, a CI cycle, and a round of the reviewer's attention on
the rebuttals, and a diff under `review.skipWhen` rarely has the shape problem the critic exists
to find. There the dispatcher marks the PR ready at once and notes the skip.
`@sydevs-bot review` forces a review at any size. A small member PR gets the same note when its
reviewer is asked, once per PR rather than per head: that path runs on every pass of a ready PR the
member keeps pushing to. A member who requested the reviewer themselves still gets it: that is the
case it exists for, and `commentOnce` keeps it to one.

On 2026-11-25 the threshold went from 2 files and 40 lines to 3 and 100, while the routines
account kept hitting its usage limit. Of the 45 PRs the critic read from 2026-11-22 to 25, two
fall under the new threshold. Four files and 120 lines would have caught five, but it would also
make SahajCloud#1216 tiny. That PR is a four-file, 91-line migration, the review-scope fixture
that must stay FULL, and it would have skipped the critic.

## There is no WIP cap

The polling loop capped open bot PRs per repo at `wipCapPerRepo` because it chose its own work and
could otherwise start every approved ticket in one pass. Under event dispatch nothing starts without
a human verb, so whoever types `@sydevs-bot implement` is the throttle; a queue would only delay a
decision already taken and add an "approved but waiting" state. So `implement` fires at once, and
`Approved` is the Status of an authorised ticket, not a queue. A drag to `Approved` is still not a
verb; the dispatcher requires the comment.

Visibility replaces the cap. Each day's journal carries a sweeper-kept tally (dispatches per handler
and repo, items that took the most sessions), and the weekly reflect reports usage from seven of
them — a PR that needed six sessions, a review that fired `address-review` once per comment. That
is feedback to the people who type the verbs, never a limit.

## A resolved thread fires no workflow

`pull_request_review_thread` is a webhook event, not an Actions trigger, and naming it under `on:`
makes GitHub reject the whole workflow file: every event in that repo stops being handled, with only
a failed run named after the file path. It shipped that way in the caller merged on 2026-09-08, and
`gh workflow run` finally printed `Unexpected value 'pull_request_review_thread'`.

Resolving the last thread on an approved PR changes the merge verdict and nothing else. So the
sweeper re-derives every open, unlocked, non-draft bot PR on each 30-minute pass, which also covers
a CI event GitHub dropped. The cost is latency: up to half an hour.

## The board is a lens, so it may fail alone

The first live dispatch stopped on `TypeError: Cannot read properties of null (reading 'status')`.
The plan (`label, react, status:revising, fire:answer`) was right and the labels were written, but
setting Status threw and **the fire never happened**. `projectV2(number: 2)` returns `null`, with no
GraphQL error, when the token cannot see the org project; the code read `.status` off it. It now
throws `BoardUnreachable`, carrying the fix in its message.

A day later `itemOf` declared `$n` and never used it, GraphQL rejected the query, and
`BoardUnreachable` misreported it as a missing permission. The message now says what went wrong
first and guesses a cause only when the error reads like one, and a test fails on any query variable
declared but unused. The board is a lens over state the status comment already carries, so **a
board write that fails must never stop the dispatch** — an option the board lacks included. Every Projects call degrades: the run
fires and one `board-unreachable` anomaly goes in the journal.

## The journal pointer is an optimisation

The second live dispatch died on `POST /repos/.../issues` — 403, `Resource not accessible by
personal access token` — while creating the day's journal issue to name it in the record, before
the fire. `journal.issue` only saves the handler a search. So `ensureJournalDay` never throws: it
returns `0`, `payload.mjs` accepts it, and `shared-finish-run` finds or creates today's issue itself, as
the nightly survey already does. The rule for anything the dispatcher writes: **the fire is the
work, and everything else is bookkeeping around it.** Failed bookkeeping should be visible, not
fatal.

## One journal a day, and the oldest one wins

The first day of event dispatch produced two journal issues. The nightly survey wrote #77 at 08:16
in its own format, with no `<!-- ops-journal:YYYY-MM-DD -->` marker, and a dispatch later wrote #78.
The session journalled to one and the anomalies went to the other, and each title counted half.

Both causes are closed. An issue matched by creation date for lack of a marker is **stamped with
the marker**, so later lookups are exact. Two `act` jobs can both find nothing and create, so after
creating, the dispatcher looks again and **closes its own issue if an older one appeared** — a rule
racing jobs agree on without talking. The scheduled journal job sweeps up leftovers on its next run,
keeping the oldest; it never runs on an event, so it never races itself. `nightly-improve-loop` counts a
week from these titles, and a day counted twice at half strength is worse than once.

## The marker reader matches words, not punctuation

`relationships.bodyMarkerFormat` is what the loop writes: `Blocked by: <url>`, exact. The reader
demanded the same: a line starting with `Blocked by:` and a full issue URL. Four live tickets on
2026-09-09 said `**Blocked by sydevs/SahajCloud#695.**` and the reader saw no blocker in any. Three
runs on 2026-09-08 journaled *"`Blocked by:` ships in three shapes"* under friction, and none acted.

A false positive makes a run skip a ticket and say why; a false negative makes it code against a
contract that does not exist. So the reader strips leading emphasis and bullets, matches the words
with or without the colon, and takes a URL or `owner/repo#N`. It stays closed where openness is
wrong: a bare `#N` names no repo, a PR is not an issue, another org is not ours, and a
struck-through line is a cleared blocker.

A fenced line is the fifth. `shared-format-ticket/SKILL.md` documents the format inside a code fence, and
both the reader and `stripBlockedBy` acted on that example: swept over every tracked `.md`, it was
the one file that would have related `SahajCloud#632` and then had its own documentation deleted.

The rule belongs below the readers, not in them. `parseOpenQuestions` carried its own flag, and
adding one to `parseBlockedBy` would have left `parseRecheck` and `parseSentry` out — so a ticket
fencing an example `Re-check:` would have parked itself until that date. So `liveLines` drops
fenced blocks once and all four readers go through it. `stripBlockedBy` keeps its own loop, because
it must emit every unit it does not drop and each unit carries its own line ending; it shares
`isFence`. A reader-only fix would have related nothing and still deleted the documentation.

## A converted blocker line is deleted

The dispatcher used to convert a `Blocked by:` line into a native relationship and leave the line.
Every later `issues.edited` pass re-read it, so a blocker a reviewer cleared by hand was re-POSTed,
with `blocked` re-applied, on the next unrelated edit. On `sydevs/SahajAtlasWeb#266` a run
improvised a clear, `- ~~Blocked by: …~~`; the reader tested for the strike before removing the
bullet, so it read the line as live and restored the relationship. So the line is write-only: the
pass that makes the relationship deletes it.

- **The strip runs where the POST does**, in `apply`. A line goes when every in-org target ended
  related (already there in any state, or POSTed OK); one failed POST keeps it for the next edit.
- **It re-reads the body just before the PUT**, since `issues.edited` takes no lock.
- **There is no sender filter.** The bot's strip fires an echo `issues.edited` that finds no marker.
- **Only a pass that read the body strips it.** A stranger's line is never converted, so never
  stripped (why: docs/why.md#a-strangers-marker-is-text); a `block on` verb leaves the body alone.

The strike ordering was fixed too, or a misread line would relate and delete evidence in one pass.
The edit history keeps the `— <reason>` prose. A session cannot read relationships over MCP, so the
dispatcher's pre-fire check is the gate.

## An unresolved blocker line is reported

`sydevs/SahajCloud#987` said `Blocked by: …/pull/912`. `parseBlockedBy` returns `[]` for that line
— GitHub's relationship takes an issue — so nothing was created, no `blocked` went on, and no word
was said. `stripBlockedBy` leaves the line, rightly: it is the only record of the author's intent.
The result is a ticket that reads as blocked to every human and as ready to the machinery. The
`block on` verb has refused loudly in exactly this situation since it shipped; the body-marker path
had no equivalent.

So an unresolved line gets one comment naming it and the two accepted spellings. Nothing else moves
for it: `blocked` follows the relationship, and this line made none. The comment says that, rather
than "not blocked" — a sibling line that did resolve can be applying `blocked` in the same plan.

- **Report narrower than you read.** The matcher is loose by design, and that entry priced a false
  positive as a run skipping a ticket. A comment on a live ticket is dearer, so only a line that
  names a ref-shaped target and resolves none is reported. `Blocked by the lack of staging
  credentials.` is prose, and the first draft of this would have nagged its author.
- **Keyed on the targets, not the line.** There is no comment id on this path. The whole line
  would make the reason prose part of the identity, so rewording after the em dash — the edit
  people actually make — would re-post advice already read, and any later tidying of the matcher
  would re-nag every open ticket. A corrected target still yields a key never reached. The key
  sorts them, so their order is not part of the identity either: an author correcting one of two
  targets usually rewrites the pair.
- **The line is quoted as written**, bullet off and nothing else. The matcher's intermediate
  strips leading emphasis only, so quoting it returns `Blocked by #12.**` to its author and reads
  as the dispatcher having mis-seen the line.
- **A line that resolved one target stays silent.** That ticket is related and carries `blocked`,
  so the human and the machinery agree. A PR URL beside a resolved issue is as often reason prose
  — "until that PR merges" — as a second blocker, and reporting it would be a guess.

## A date belongs in a date field

A park used to be `Re-check: 2026-10-01` in `## Notes`, parsed by regex — a shape inherited from
`Blocked by:`, which must be prose because no session tool writes a native relationship. A date
never had that constraint: `Hold Until` is an org issue field a session writes with `issue_write`
and the dispatcher reads directly. It cannot be malformed, sorts and filters on the board, and
clears in one call that leaves Priority alone. `Re-check:` is still read for tickets written before
2026-09-09, until nothing carries it. So `issueFields.holdUntil` is load-bearing again after the
cutover slated it for deletion; only `Stage` goes.

## The lease covers the branch, not the item

`bot:working` sits on the issue an implement session was given; its PR carries no lock. But the
session owns the **branch** and keeps running for minutes after `finalize-pr` pushes. Every PR
event asked only whether the PR was locked. CI usually hides that window, but `claude-workflow` ran
no CI then, so `ci.noCi` called a draft green the instant it opened, and the critic would fire
against a branch implement was still pushing to. The repo has CI now and the hold stays: a check
run takes seconds to appear, and a push lands in one. So a PR is held while any issue it closes
carries the lock, at one issue read per bot-PR event: one session per piece of work, not per item.

## A PR is the answer to an implement verb

A dispatcher comment is never the bot's last word, so a refusal cannot silence a verb. But an
implement session answers with a **pull request**, so on unlock the verb still read as pending.
Every implement re-dispatched itself, hit the in-flight guard and refused: an act job, a comment,
and `awaiting` on a ticket whose PR was already open.

On unlock, an `implement` verb with an open PR closing the issue is now consumed, the ticket goes to
`Done`, and `awaiting` comes off. Any other verb still re-derives (a `revise` typed mid-session is
owed a run), as does an implement verb with no PR. `sweep-awaiting` undid this within the hour: an
`answer` or `revise` comment on a ticket with an open PR made the bot last speaker, so the sweep put
the label back and called its own correct write an `awaiting-drift` anomaly. An issue with an open
PR closing it is the PR's turn, in the sweep as at session end.

## Our own check runs are not CI

`ci.ignoreCheckNames` exists because the dispatcher runs on `pull_request_target`, so its jobs
appear as check runs on the PR head. It listed `dispatch / act` and matched by equality, but GitHub
names a matrix leg `dispatch / act (sydevs, SahajCloud, sydevs/SahajCloud, pr, 742, review, …)`, so
it never matched. `act` jobs are serialized per item with `cancel-in-progress`, and a cancelled run
reads as failing. The dispatcher called its own cancelled jobs red CI and fired `fix-ci` against a
PR whose only real check passed: five sessions, three on one PR, then the cap, then `awaiting` on
sydevs/SahajCloud#742 with the reason naming its own job.

The list now matches a name or that name plus a matrix suffix (not any longer name, so `dispatch /
actions-other` is not ignored), and `dispatch / journal` and `legacy` joined it. Anything the
dispatcher does on a PR becomes input it reads, so every filter must match what GitHub actually
emits. Since [Only required checks are CI](#only-required-checks-are-ci), the list matters only when
the ruleset cannot be read, and every check counts again.

## A stacked PR is never armed

The loop does not stack. A PR based on another PR's branch has no ruleset behind it, so it needs a
second review merged in order, the parent's squash and branch deletion retarget it with the parent's
commits back in its diff, and it splits "a change you ask for on a PR is built on that PR" across
two. SahajAtlasWeb#340, stacked on #318 by a rule that keyed on author, was the only one in the
last 100 PRs of each repo (2026-10-27), and was merged back into #318. So a stacked PR found anyway
reads Awaiting with one comment and runs nothing. Never arming it is the guard behind that: GitHub
refused #340 only because it was clean ("Pull request is in clean status"); with checks pending it
arms, and merges unreviewed when they pass. That refusal came as a GraphQL `UNPROCESSABLE` with no
HTTP status, which `handOver` now recognises by its words
([A write we cannot make is handed over, not thrown](#a-write-we-cannot-make-is-handed-over-not-thrown)).

## A write we cannot make is handed over, not thrown

`markPullRequestReadyForReview` came back `FORBIDDEN` on sydevs/SahajCloud#744. The job died on the
unhandled error, so the reviewer request and label after it never ran, and a finished PR sat in
draft with nothing said. A bug should throw, because a loud job is how we find it. **A permission we
do not hold is not a bug**; dying on it only skips the rest of the plan. So a denied write hands
the step over: the plan finishes, the item gets `awaiting`, one comment names the step the token
could not take, and the journal records a `handed-over` anomaly. This is the third instance after
the board and the journal: **the dispatcher's job is to get the work to a person or a session.**

A refusal can also arrive with **no HTTP status at all**, so `handOver` reads `errors[].type` too
— and only for `FORBIDDEN`. `UNPROCESSABLE` is GitHub calling the input invalid, which a wrong node
id or a bad enum also answers, and that is a bug, which must still throw. So every other refusal is
recognised by GitHub's sentence, the clean status that blocks arming and a repository with
auto-merge switched off ("not allowed for this repository") among them. **A refusal this type test
drops is added by the words GitHub answers with, never by its type.**

The same line splits the REST writes. A 403 is a permission, and a 422 is the same invalid input
`UNPROCESSABLE` carries — a `Hold Until` field id that does not exist, an `assignment.reviewer`
nobody can request a review from — so it throws with its GraphQL twin. A branch rule can answer
422 as well, and its sentence is what tells the two apart.

## Quote the refusal, do not name a cause

The hand-over comment blamed the dispatch token for every refusal. Three merges failed that way
with no usable explanation: the token was fine and the branch ruleset said no. A missing scope and a
branch rule both answer 403, and the rule can also answer 405, or a 422 only its sentence tells
from invalid input. Only GitHub's sentence distinguishes them, and a guessed cause sends the reader
to the wrong fix, such as rotating a credential that was never the problem. So the comment carries
220 characters of what GitHub said and names the step, nothing else — the runs' anomaly rule
([Report anomalies, do not explain them](#report-anomalies-do-not-explain-them)) applied to the
dispatcher.

## A draft that is ready is not an orphan

Eight draft PRs sat six hours on 2026-09-09, each told *"This draft has had no CI activity for
hours and no session holds it."* They were green and critic-reviewed; the one step left was
mark-ready, which the dispatch token was refused. The sweeper re-derived only **non-draft** PRs,
because the conflict scan it borrowed skips drafts, so a draft was reachable only through the
six-hour orphan rule. **Re-deriving recovers a missed event** and belongs on every pass, on every
open unlocked bot PR. **The orphan notice admits defeat** and belongs at the end of a long timer.
Now the derivation runs every pass, and the notice only when it found nothing left to do.

## An anomaly says itself once a day

Thursday 2026-09-10 posted **44 comments** on its journal and **zero** sessions ran. Forty-three
were dispatcher anomalies carrying **eleven distinct facts**. `sydevs/SahajCloud#754` alone produced
12 `ci-capped` and 6 `orphan` lines that day, 22 of Saturday's 25, and was re-reported four days
later. `attempts-exhausted`, `ci-capped`, `orphan` and `handed-over` each paired a keyed
`commentOnce` on the item with an unconditional `postAnomaly` on the journal, so the journal got one
per sweep pass, forever. (`sweep-orphan` re-runs `evaluatePr`, so a stuck PR cost three a pass.)

**The journal is `nightly-improve-loop`'s only input**: a title reading *37 anomalies* when eleven things
are wrong loses the number that matters, and the `<!-- tally -->` count inherits it. The key is the
**visible line**: same kind, same item is one fact however many dispatch ids produced it, and a
changed reason posts. A listing the dispatcher cannot read falls through to posting, because a
duplicate is cheaper than a silence.

## A quiet awaiting item is swept in silence

Guarding `postAnomaly` stopped the journal repeating, not the repetition. The review on #95 noted
`sydevs/SahajCloud#754`, capped and already `awaiting`, still drew a `label`, a `commentOnce` and
an `anomaly` call on **every** pass — 48 a day for a condition no pass could clear — and the label
write was not deduplicated at all.

`awaiting` is the dispatcher's record that it has said everything and the item is a human's.
**Anything that clears `awaiting` is new activity, and every way to clear it — a comment, a review,
a push, a verb — is an event the dispatcher already wakes on.** So a pass that finds `awaiting` on
and derives no move has found the state the last pass left: it runs the derivation and drops the
plan. The gate is on the plan, not the fetch: `sweep-pr` still gathers, the only way to see a
resolved thread or a refused write (why: docs/why.md#a-resolved-thread-fires-no-workflow). Those
show up as a move (`armAutoMerge`, `disarmAutoMerge`, `proxyApprove`, `dismissProxy`, `dismissStale`,
`markReady`, `fire`), so they pass the gate.

## A review comment is feedback, whatever its association

A `CHANGES_REQUESTED` review with four inline comments on `sydevs/SahajAtlasWeb#212` at
`00:56:35Z` dispatched nothing until the reviewer asked why eleven minutes later. Two faults
compounded. **GitHub stamps a review comment `CONTRIBUTOR` for the same login it stamps `MEMBER` on
issue comments.** `resolve.mjs` routed review comments to `issue_comment`, gated on
`hasAccess(association)`; both survivors logged `comment by Ardnived without write access — not
feedback`, a redundant check over the `respondTo(author)` allowlist that could only subtract. And
**a review with inline comments emits five events in one second**, in one concurrency group: one
runs, one pends, three were cancelled, including the only ungated path,
`pull_request_review.submitted`. The survivors returned a `note` before `evaluatePr`, breaking
`dispatcher.yml`'s invariant that cancelling is "safe only because the decision is re-derived".

The fix: review comments get their own reason and re-derive through `evaluatePr` (`gather.mjs`
fetches threads), so any surviving leg on a bot PR reads whole state; `association` left the facts.
The critic's review relies on its `unlock` re-derive. On human PRs, a verb in a review body with
inline comments can still be lost until `gather.mjs` collects review-comment bodies. All 76 tests
passed with and without the patch, so the new cases were written first and committed red.

## A routine clone is not a developer's checkout

`worktreeSetup` was named only in `loop-implement-ticket` step 6, so other handlers never installed, and
a fresh clone ships no `node_modules`. **37 sessions across five days** paid in the week to
2026-09-27 (17 on Monday), 30-odd the week before. Runs worked around it (`npm pack
payload@3.86.0`, registry `curl`, `unpkg`, `jsdelivr`) or without: one critic left its two key
files unread, four `revise` runs cited repo-side lines. `/security-review` runs `git diff
origin/HEAD...`, which a routine clone lacks: **11 sessions across four days**, each fixed with
`git remote set-head origin main`. Both belong to the checkout, so the rule moved to the file every
handler reads; the key keeps its name in protected `.claude/workflow.json`.

**A third, hidden gap:** a stale `origin/<default-branch>`, **11 sessions across four days** to
2026-10-03. SahajCloud#859's critic read 83 files and 32,953 insertions for a 3-file diff;
SahajAtlasWordpress#47's nearly filed a false release blocker; SahajAtlasWordpress#50's clone sat 9
commits behind. So step 6 fetches first, and `FETCH_HEAD` is no recipe (a later fetch emptied
`review-pr`'s diff three times). `rule-delta.mjs`, `comment-lint.mjs`, `comment-fingerprint.mjs`
need that fetch via `base-ref.mjs`: on a tree equal to `origin/main`, `--base main` read 25 skill
files behind. **The install is deferred** to the first node command: 11 read-only sessions skipped
it, but three could not then settle a claim and one curled `unpkg`.

## The self-review runs at medium

Every PR over `review.skipWhen` is reviewed twice: the author's session runs `/code-review` in
step 2 of `finalize-pr`, then `review-pr` runs as a fresh session, the critic, that never saw the
author's reasoning. At `high` the first pass fans out the most reviewer agents of any step in an
`implement` run, and its findings overlap the critic's. The routines account kept hitting its
usage limit in 2026-11, so the self-review dropped to `medium`. What it gives up is
lower-confidence findings, which the critic either repeats or rightly drops. The critic stays at
max effort: a reader not anchored on the author's view finds what the author missed.

A `TINY` diff keeps `high`. The dispatcher skips the critic at the same threshold, so step 2 is
the only agent that reads it, and no second pass is left to repeat what `medium` dropped.

Both levels live in `review.selfReview` because the first attempt typed one into four places and
left one of them reading `high`.

## A skill can name a plugin no routine has

`finalize-pr` step 2 named `/pr-review-toolkit:review-pr all` as its whole review pass for three
weeks. `ListPlugins` returns nothing in a routine — **14 sessions across four days** in the week to
2026-09-27, on top of 17 across four the week before — and every one substituted `/simplify`'s
lenses, `/code-review`, `/security-review` unprompted. So the step names both and says to check
which it has. The heading above is the same class with a different missing thing, so each keeps its
own story.

## The repo says which tool does each job

In December 2026 the reviewer replaced several Zod `.refine` calls by hand with parsers Zod already
ships. The builder had the ladder's rung 4 in front of it, and still wrote its own check inside
the package, because nothing named the parser that does that job. The guides could not carry it:
on 2026-12-12 the three web repos held about 96,000, 73,000 and 22,000 words of guides and docs,
and SahajCloud alone had 58 `AGENTS.md` files. One more paragraph there is one more that is not
read. So each repo keeps one table, `docs/stack.md`: the job, what to use, what not to use, and one
path that shows it. The ladder and the scout read it before code is written, and nothing loads it
otherwise.

The first tables kept a row only after a correction, or where two ways were live. SahajAtlasWeb's
shipped with one row, because seven of eight candidates had one owner and nobody going around it
(SahajAtlasWeb#680). That is the job a builder who has not met the owner writes a second time. So
a row is any job with one owner that a builder could write twice, and it stays where a linter
backs it: the table is read before code is written, lint after. Only a ban on a syntax lives in
lint alone. A job a path-scoped guide owns is one line pointing at it, since the scout loads no
such guide.

## A comment block has a line cap

The rule said "a five-line block rarely survives intact", and nothing measured it. On 2026-12-12
comments were 28% to 33% of the non-test TypeScript lines in the three web repos, and about three
quarters of those lines sat in blocks of five lines or more. An agent that opens a file reads all
of them. So the rule states a number, `review.commentLines`: 4 lines of prose in a block, and 8 on
a file header or an export's doc (owner, 2026-12-12). `comment-lint.mjs` reports a block the
branch added or edited past it, in the check `finalize-pr` already runs, so no repo needs a lint
rule of its own. The canonical rule states the number too, because a repo's copy cannot read
`loop-config.json`, and a test holds the two together.

With `--all` the same script is the measure for one sweep per repo, run through `nightly-audit-code`'s
comment sweep. That day it counted 1,049, 363 and 1,695 blocks over the cap in SahajAtlasWeb,
WeMeditateWeb and SahajCloud. About half of them carry a `⚠`, a `#NNN`, a sync pointer or a
`shortcut:` marker, so the cap applies to those too, and the finding says to keep that line. The
script needs the target repo's `typescript`, so it reads none of this repo's own scripts.

## The ladder is ported, not installed

Ponytail's ladder asks, in order: does it need to exist, then the repo, the platform, an installed
package, one line, the minimum. That is what the profile's first two values keep asking for, yet
until 2026-10-31 only `review-pr` read the profile. The builders had no reuse-first rule, so bloat
was built first and then reviewed out, one critic pass per PR. SahajAtlasWeb#243 and #247 passed
that pass clean on every thread, and the reviewer still asked why the diff needed so many helpers.
Installing the plugin reaches no routine: the cloud-environment docs state that a cloud session
loads no plugin from any settings file. So the prompt is ported like `change-outline.md`, trimmed
to the rungs and the floor. Its levels, its reply footer and its comment advice are dropped:
finalize-pr's report and the code-comments rule already carry the last two. The header names the
commit it was cut from, so a re-sync is a diff, not a rewrite. Maintainers run the plugin locally.

## A contract sync is a PR, not a ticket

**Amended by [Docs fixes and re-syncs ride the feature](#docs-fixes-and-re-syncs-ride-the-feature).** A goal's consumer PR takes the re-sync as a commit.

A consumer's copy of a producer's file — SahajCloud's generated types in WeMeditateWeb and
SahajAtlasWeb, the atlas URL contract in the WordPress plugin — has one correct content: the
producer's, on `main`. Yet Thursday's survey filed a `Task` for a stale copy, and
`implement-roadmap` filed a child in every consumer, each waiting on a proposal review, a human
`implement` verb and a session to run one command. So `contractSync` in `loop-config.json` names
each copy's producer sources and consumer command and paths; when a merged producer PR touches a
source, the dispatcher runs the command on the consumer's `main` and opens one bot PR. Red CI goes
to `fix-ci`, the survey opens any missed sync, and `implement-roadmap` files a child only for work
that needs a decision. The same holds for nightly-audit-contracts findings where the source is plainly
right (a misdescribing doc, a missing changelog entry, a dead command); a ticket is kept for when
the code may be the wrong side.

## A contract flows from whichever repo owns the file

`contractSync` named one `producer`, SahajCloud, and `affectedConsumers` returned `[]` for every
other repo, so a copy could only flow outward. That matched where these files were written, not
where they are decided. sydevs/SahajAtlasWeb#558 — "Each site owns the list of words it needs
translated" — moves each site's translation schema into the site, because the code that reads a
key is the one place that knows whether the key is still used. SahajCloud then has to receive a
copy, and until this change the only way in was a hand-written PR per schema change.

The pipe needed nothing new: the sync job already runs a consumer's own command on its `main` and
opens one bot PR. Only the direction was fixed. Every `sources` entry now names the repo it comes
from and the one `producer` key is gone, so no later reader can find a key spelling "the producer".
SahajCloud is a consumer like any other, and a repo never syncs from itself: a source of its own
in its own entry would re-sync on the sync PR's own merge, and again on that one's.

A copy is the one file its holder may not hand-edit, so `kindOf` reads no copy as a translation
file. The fast path is for a repo's own keys.

SahajCloud's sync rebuilds its types as well — its globals build `src/payload-types.ts` from the
schemas it receives, so a copy on its own would land a file those types no longer match. That
file is a `generated` entry, never a `paths` one. `paths` is what the three contract guards read
and the one list `kindOf` refuses, while SahajCloud rewrites its types on every translation key it
adds. One list for both would have silently ended the translation fast path for the only repo that
has one, on a config edit.

A `generated` entry needs no path check of its own, unlike
[a moved copy](#a-moved-contract-path-silences-every-guard): `git add` exits 128 on a pathspec
matching nothing, so a path the repo moved fails the sync job loudly.

## A verified contract sync is approved by Actions

A contract sync has one correct content, so a person reading it checks nothing a machine cannot,
yet each one waited on the owner's approval: the ruleset needs one, and nothing in the loop could
give it. The PAT is sydevs-bot, the PR's author, whose approval GitHub refuses. `contracts-sync`
runs in the producer's event, so its `GITHUB_TOKEN` cannot approve in the consumer. Only a job in
the consumer's own event can: `contracts-verify`.

It does not re-derive the copy. `contracts-sync` already ran the consumer's command on `main` and
wrote exactly those bytes, so it vouches for each commit it pushes to the sync branch with a
`contractSync.attestContext` status, as sydevs-bot, and that status event wakes the check. A first
cut re-ran the command in the consumer and diffed it: twice the toolchain, the same code from the
same `main`, and a false mismatch whenever the producer moved between the two runs. The status
counts only from sydevs-bot, since anyone who can push can post one. A session acts as sydevs-bot
too, but only through the GitHub MCP server, which has no tool that writes a status.

The check approves a ready bot PR into the default branch that changes nothing but the copy, when
its head carries that status, with the consumer's token as `github-actions[bot]` (each consumer
allows it: `can_approve_pull_request_reviews`). The approval is pinned to that head. A head the
sync did not write (a hand edit, a fix-ci push) or that the gate refuses has the check's own
earlier approval dismissed explicitly, by its body marker, never a person's: the guarantee does not
rest on a ruleset setting, and `dismiss_stale_reviews_on_push` is off again since 2026-11-20. The
merge queue still runs CI.

`decide` alone asks the reviewer, never at a contract-only sync's mark-ready: when the PR outgrows
the copy, when the sync did not write its head, when GitHub's own `reviewDecision` shows the ruleset
does not count the check's approval, or when the check has not approved a vouched-for head within
`contractSync.approveWithinMinutes`, because the check failed or never ran. The approval fires no
event, so the sweeper is what notices the last two. Every caller grants `pull-requests: write` on
its dispatch job: a reusable job asking for more than its caller grants fails the whole run. The
rulesets are unchanged: a bypass actor could not be scoped to these paths, and would skip the
queue for every bot PR.

## A rebuilt file is not an unattended merge

SahajCloud's sync commits the types its own script rebuilds from the schemas it receives, so a
sync PR now carries code and not only a copy. On the lane above that would have merged TypeScript
derived from another repo's JSON with nobody reading a line of it: `contractVerifyGate` checks the
branch, the author, the attesting login and the path list, never content, and a `contractSyncOnly`
PR also skips the critic and arms auto-merge.

This repo already treats that same file as the one place a translation key reaches code.
`generatedAddsOnly` and `escapesComment` in `translations.mjs` exist because a schema
`description` becomes a doc comment in `src/payload-types.ts`, and a description carrying `*/`
closes that comment and lands a statement at module scope. The sync route carries none of that
guard, so `isContractSyncOnly` reads `paths` alone: a re-sync that rebuilt a `generated` file gets
the critic and a human approval, a copy-only one still needs neither. It costs one approval per
site schema change, which is what `contractSyncPlan` already asks for whenever the check cannot
vouch.

One rebuilt file is a `paths` entry anyway: SahajAtlasWeb's `src/types/payload/provenance.json`,
the commit and a hash of each copy its `types:cms` fetched. It is JSON that no build reads, so it
lands nothing at module scope, and its command writes it byte for byte from the copies beside it.
As a `generated` entry it would have cost a human approval on every type re-sync there; as a
`paths` one the contract check also refuses a hand edit to it.

## A translation key is approved by Actions

SahajCloud#1273 added two atlas strings: one schema leaf each, the same two keys in nine locale
seeds, and the regenerated `payload-types.ts`. Eleven files put it far past `review.skipWhen`, so it
paid for a critic, an `address-review` and two full CI runs of about 11 minutes, 543 s of each the
whole unit and integration suite. Most of those files are mirrors of one decision, and the decision
is small: a key that did not exist cannot break a reader of the keys that did.

So `translationOnly` in loop-config.json names, per repo, the translation schemas, the committed
machine translations (the locale seeds, until SahajCloud#1377 replaced them) and the generated
types such a PR touches, and `dispatcher/translations.mjs` decides from **contents**, not paths. A path check alone would pass a PR that renames a key the consumers read,
or puts `maxLength` on a leaf that production data already breaks. What counts as add-only lives
in `translations.mjs`, case by case in its test. Base and head are read at the compare's merge
base, so a base that moved on adds nothing. Anything unread, unparsable or outside those shapes is
not translation-only, and gets the full treatment.

Such a PR skips the critic, as a contract sync does. A bot's own is then approved where a
contract sync is, by `github-actions[bot]`, but from `act` rather than a job of its own: the PR's
own event wakes `act` in its own repo, whose token can approve there, so no attestation and no
second trigger are needed. That token reaches only the event's repo, so a sweep from elsewhere
leaves the approval to the PR's next event. The approval is pinned to the head and carries a
marker; one covering an earlier head, or a head that outgrew the check, is dismissed on every
pass, and a PR that outgrew it gets the critic and its reviewer. GitHub's own `reviewDecision`
tells whether the ruleset counts the approval, and when it does not the reviewer is asked. The
owner's own PR is not approved by the check: it skips the critic, and is approved for its author
and armed by its author as any owner PR is.

The generated file is the one translation file that is code, and it is matched line by line, with
no lexer state. The branch's own security review found the hole that leaves: a doc-comment body
that closes the comment, runs a statement and reopens it matches three times over, and lands
unreviewed code on `main` under the check's own approval. So a comment delimiter is allowed only
alone on its line, as a guard separate from the patterns, where a pattern added later cannot
reopen it. The deeper fix is provenance rather than shape — re-run the generator in CI and require
the committed file to match — and that belongs to the repo whose CI would run it.

What this gives up is a reader for the words. On #1273 the critic caught a heading named like a
control (`browse`, renamed `browse_heading`) and a description claiming the widget uppercases it,
which it did not yet. Those names and descriptions are the cost. A renamed or removed key, the
change that breaks a consumer, still gets a person.

CI narrows too. `change-scope` takes a `narrow` regex beside `light`, and reports `narrow=true`
when every changed file matches one or the other: the caller then runs its cheap checks and only
its targeted tests in place of the whole suite. CI cannot see add-only, and needs not: it answers
whether the tests that read these files pass, and the approval answers whether a person must read
them.

## A schema sync is translated as it opens

SahajCloud#1377 moved every non-English string out of the database and into committed machine
files, one per global and locale, each value with a hash of the English it was translated from.
SahajCloud's CI fails a file that lacks a declared key or whose English has moved since. So every
schema sync that adds or rewords a key arrives red. Left to CI, it waited about 11 minutes for the
failure, then a `fix-ci` pass whose job is reading a log, not translating 19 languages.

So the dispatcher fires `translate` on the sync PR's own head, ahead of CI, in a repo whose
`translationOnly` rules name machine files. It fires once per head the contract sync wrote: the
head the session pushes is not the sync's, and a later producer merge's commit is, so each asks
exactly once. `gather` asks only whether the PR changes a copy at all. Which keys that owes is the
repo's own `translations:machine todo` to answer, in the session: a sync that rewords a description
alone finds nothing owed, journals it and pushes nothing. Counting those syncs in the dispatcher
first would buy an unmeasured saving with a second home for the question.

Before machine text, a sync that added keys was already reviewed by a person: the seeds and the
rebuilt types took it past the copy-only lane. Machine text would have made every English
rewording upstream cost the owner an approval in SahajCloud as well. The owner decided against
that (2026-12-08): a machine re-translation that comes with an English change is still
translation-only. So on the sync's own PR, and only there, a copy counts as a translation file. It
is never read: the consumer's CI holds it to exactly what the sync command writes
([A contract check checks what a PR changes](#a-contract-check-checks-what-a-pr-changes)). A
machine file may gain keys, and may change a value only beside a changed source hash, which
SahajCloud's CI proves is today's English. A dropped key, or new words for an unmoved English,
still gets a person, as a rename or removal always did. The translation check then carries the
PR, and refuses it alone once it outgrows that, so the contract check stays quiet.

## English flows back to the repo that declares it

An editor may reword English in SahajCloud's admin. The override wins at once, in English and in
every locale that falls back to it, but machine translation, review marks and the declaring site
read the schema's `default`. Nothing moved it there, so the override and the default would drift
apart for good. Reading the normal API cannot tell an override from a default, so the read is
`?merge=false`, which returns the published overrides alone, with the loop's read-only client key.

The move is a weekly `nightly-sync-english` chore, one PR per declaring repo, through `finalize-pr`. A
person reviews each, because an override can be older than a default a developer has since
reworded, and moving it would undo that rewording. Once the PR merges and the schema syncs back,
the override equals the default, and SahajCloud's nightly prune drops it. A richText override is
Lexical, which the script cannot write as the schema's Markdown, so the session converts it by
hand.

## A weekly chore takes no audit's night

Every night already ran one audit, and the English sync needed a weekly slot. Taking a night from
`nightly-audit-code` would have dropped a whole family's rotation; a routine of its own would have needed
one more routine created by hand. A chore is three reads and usually nothing to move, so
`auditCalendar.chores.<weekday>` runs it before that night's audit instead, whichever audit that
is, override included. The proposal ceiling does not cap it: a chore opens upkeep PRs, not
proposals (owner decision, 2026-12-08).

## A docs-only bot PR is approved by Actions

Of the 40 most recent merged bot PRs in each of the five repos, 13 changed nothing but markdown
(sampled 2026-12-09), such as SahajAtlasWeb#632 and claude-workflow#347. Each waited on the owner's
approval, though nothing in it builds or runs. Contract syncs and translation keys had already
stopped waiting.

So `docsOnly` in loop-config.json names the globs a documentation file matches, and
`dispatcher/docs.mjs` decides from paths alone, a rename's old name included: no code in the five
repos imports a `.md` file. The tests that read one still run in the merge queue, because each
repo's CI keeps those files out of its light lane (SahajAtlasWeb's `docs/embedding.md`,
WeMeditateWeb's `docs/DESIGN_SYSTEM.md`). `.mdx` is left out because it is JSX. `**` matches no
dot directory, so `.claude/` and `.github/` never qualify. The list rides on the review-threads GraphQL query
every open PR already sends, at no extra cost. A REST read for every bot PR on every pass would
have added 9–14% to each pass, almost always to answer "not docs". Only a move goes to REST,
because GraphQL gives no old name.

A doc can be wrong, so unlike a contract sync or a translation key, the critic still runs, under
the usual `review.skipWhen`. Approval comes once every thread is resolved. An open thread holds
the merge anyway, so the reviewer is asked instead. From there it works as the translation check
does (see [A translation key is approved by Actions](#a-translation-key-is-approved-by-actions)).
What this gives up: the critic reads a PR once, so a commit after its read, such as an
`address-review` fix or a `fix-ci` repair, is checked by CI alone.

In the product repos the agent guides (`AGENTS.md`, `CLAUDE.md`) count as docs, read before merge
by the critic alone: 6 of the 13 PRs touched one, and leaving them out would keep about half the
waiting. claude-workflow is the exception, because there the skills, the guides and the rule files
they load (`docs/documentation.md`, `docs/code-comments.md`) are the product, and a merge is the
deploy. Its own entry admits only `docs/why.md` and the README. The check approves bot PRs only.
The owner still arms their own (see [The owner arms their own PR](#the-owner-arms-their-own-pr)).

## A check-approved PR reads as approved

The board read every PR an Actions check approved as Awaiting "review", armed and on its way into
the queue. The snapshot's `reviewDecision` is derived from `assignment.reviewer`'s approvals alone,
so `github-actions[bot]`'s never counts there. That was rare while only contract syncs and
translation keys had a check. The docs check made it the common case for the bot's PRs.

So the status counts a check's approval at the head whenever GitHub's own `reviewDecision` (read
once the check approved) says the ruleset does. Before the approval, a PR whose check carries it
reads Pending, "the check's approval is owed", but only while the check's plan asks no reviewer.
That is the plan's own answer, so the board never promises an approval the next pass refuses.

## The lease is a ref, not a label

The label was taken too late to be a mutex: `gather` read `locked`, `decide` ran on that snapshot,
and `apply` wrote the label after `ensureJournalDay` and up to twenty issue reads, so a second pass
in that window also saw `locked: false` and both fired. `decide`'s `conflict-scan` and cross-repo
`unblock-check` targets drain inside the running job, and a group is scoped to the calling repo
(`dispatcher.yml` is reusable), so SahajCloud's `dispatch-WeMeditateWeb-144` and WeMeditateWeb's
own never serialize. **No concurrency group can serialize cross-repo work.** A status-comment
read-back fails too: `PATCH /issues/comments/:id` is last-writer-wins, and W1-write, W1-read,
W2-write, W2-read has each pass read its own id back.

`POST /repos/:owner/:repo/git/refs` is a compare-and-swap: 422 when the ref exists, so one create
wins. `refs/sydevs-lease/<number>` is taken before the label and deleted wherever the lock is
released; its existence is the lease, outside `refs/heads` and `refs/tags`. An orphaned ref is a
permanent lock, so every release path deletes it, a throw before the fire releases it,
`sweep-timeout` deletes it on reclaim, and `sweep-lease` reclaims one with no lock or session.

## A session past its deadline owns nothing

The sweeper's timeout removes the lock, releases the lease, and re-fires the same handler, which
re-adds `bot:working` in the same pass. Sessions linger past their deadline
([Sessions linger](#sessions-linger)): a slow one re-checks before a push, finds the label, pushes
onto attempt 2's branch, and its `shared-finish-run` strips attempt 2's lock. The label cannot say whose it
is; the record's deadline can. So the re-check reads both, and a session past its deadline neither
pushes nor unlocks. The re-check applies only where the run holds a lock: read literally, it
stopped cron, repo and local runs at their first push.

## A failed release says so

Every release path called `releaseLease` and dropped its boolean. A ref that would not delete (a
403, a protected-ref rule, an outage) left the lease standing, and the next `takeLease` got 422
`already exists`, read as contention, the one path that posts no anomaly. The item stopped for good
with nothing journalled. The release now posts a `lease-release-failed` anomaly, itself guarded so a
failed post cannot break an already-failing exit path.

## One target per item

A concurrency group does not queue three legs: one runs, one pends, a newer pending cancels the
older, as `dispatcher.yml` records. The sweeper produced three for one blocked, stale, open draft
bot PR — `unblock-check`, `sweep-pr`, `sweep-orphan` — so the middle one was silently dropped. Now
`resolve` emits one target per `repo#number` carrying every reason, and `act` drains them in order
in one leg, as it already did for emitted targets. The decision is re-derived per reason anyway.

## A dispatch id is unique per fire

The stamp dropped sub-second digits, so two fires in one second shared an id. SahajCloud#867: one
`review-pr` id, two journal entries one second apart, indistinguishable in `rec.dispatches`, the
tally and the status comment. Milliseconds alone still collide within the millisecond where two
passes of one event land. A four-hex-digit random suffix carries uniqueness; the millisecond stamp
stays so ids sort by time.

## A fix-ci fire is keyed to its head

The three `fix-ci` dispatches on SahajCloud#861 and on SahajAtlasWeb#245 were serial and
lock-respecting, each re-deriving a decision the first session had made and stood down from. A red
run emits several `workflow_run`, `check_suite` and `status` events per push, each its own `act`
run; `evaluatePr` fired `fix-ci` on any failing check under the ceiling, keyed on nothing, and the
first session's unlock re-derived the same plan. Only `ceilings.ciFixIterations` stopped it, which
is why it was exhausted and then refused the real fix. Now a session that already ran and ended
against this head sha, whatever its outcome, means no second fire; a new sha asks again.
`rec.dispatches` keeps 20 entries, so a long-lived PR can age one out; the ceiling is the backstop.

## A stood-down address-review is not asked again

SahajCloud#1386 spent three `address-review` sessions on one head, 21:21Z and 21:26Z on
2026-12-10 and a third the next hour, each fired by the previous one's unlock. Its 14 critic
threads could not be answered — the owner had paused the PR in prose at 16:09Z — so every session
stood down, posted its summary comment, replied to no thread, and unlocked.

`needsAddressReview`'s own-rooted arm now skips a root no newer than `botLastWordAt`, the `since`
its review arm has always used. A stand-down's summary comment is our own last word, so the next
derivation sees a thread it has already answered as far as it can.

**The gate stops the fire, and nothing else.** A thread it skips still holds mark-ready, the
reviewer request and the arm, because the arm returns `ASKED` rather than null and
`evaluateOpenPr` goes no further on it. Without that, the gate would release a PR with unanswered
critic threads into `evaluateGreenPr` and break `review-pr`'s promise that an own-rooted thread
with no reply blocks mark-ready.

What then asks for a person is `dueStep`, not the board. `prStatus` answers a bot draft — the
shape a held thread leaves — before it consults `needsAddressReview` at all, so the board reads
that the build or the critic owes the next move, and here neither does. The reason still carries a
due, so `reconcile` finds a plan whose only action is a note and hands the PR back after
`dispatch.maxAttempts` checks. Until then the first stand-down's summary comment is what a person
has to read.

Three things re-open it, each a person's word: an `address` mention and a review body, which have
arms of their own, and a reply in the thread, which `'a thread waits on a reply'` catches without
consulting `since` at all. **A plain comment does not**, because `since` moves only on our own
comments and so their comment shifts neither side of the compare. **Nor does a push.** This gate
has no head component, unlike `fix-ci`'s `stoodDownFixCi` and `translate`'s `firedFor`, both of
which key on the head sha and so ask again on the next one. That asymmetry is deliberate. A red check is a fact about a commit, so
a new commit is a new question; a thread nobody can answer is a fact about the conversation, and a
push changes nothing about it. Pushing to #1386 would have re-run CI and asked the same
unanswerable question again.

Two limits come with keying on the conversation. The bound exists only because a stand-down posts
a summary comment: `address-review`'s step 6 requires one of every run, and a run that pushes and
says nothing is the failure that rule already exists to stop, but a silent stand-down would leave
the cycle exactly as it was. And `since` is read from `gather`'s newest-comment window, not from
the dispatch record, so ten to twenty later comments carrying none of ours age the gate out. That
second shape costs one extra fire rather than a cycle, because that fire's own comment is then the
newest and gates it again.

The human-rooted arm — `'a thread waits on a reply'` — has the same shape of gap and keeps it.
Silencing a person's waiting thread on a comment of ours is a heavier call than silencing our own,
and no run has been seen looping on one.

## A queue failure is a CI failure

SahajCloud#959 entered the merge queue about 60 times between 2026-10-15 and 2026-10-23 and failed
typecheck every time, on one identical queue commit for the last 40 tries. #957 had merged a new
importer of the export #959 removed, and the PR's own head never contained it, so its own CI stayed
green. A queue run tests a temporary `gh-readonly-queue/<base>/pr-<n>-<sha>` commit that no PR
points at, so `resolve` found no PR for its `workflow_run` and dropped it. GitHub disarmed
auto-merge, and the next `sweep-pr` saw approved, green and unarmed, and re-armed it — straight
back into the same failure. `fix-ci` never fired, the ceiling never counted, and no anomaly reached
the journal. Now the branch name maps a failed queue run to its PR. The failure is kept in the
status record against the head it failed on, and while that head stays unarmed it is repaired
under `ciFixIterations` like red CI, never re-armed. `cancelled` is not a failure: the queue
cancels a run when it rebuilds a group after another entry failed. A PR still armed is that
rebuild, so it is left alone.

**Only the queue's own gate is that failure.** On SahajAtlasWeb#489 a check suite from another app
failed at 21:24Z on 2026-11-25 while the queue's Actions run was still going; that run concluded
`success` at 21:27:02Z and GitHub merged the PR 32 seconds later. The dispatcher had already
recorded `queueFail` against head `6ccbee46`, bumped `fixCi` to 2, and spent a `fix-ci` session
that found nothing to repair. The cost is more than that one session: the record is kept against
the head while nothing re-arms it, so every later pass repairs rather than re-arms, to
`ciFixIterations` and a handback, on a PR whose required checks are all green.

The PR head has a sharper test than the queue branch can have. There `gather` drops
`ci.ignoreCheckNames` and reduces to the base ruleset's required checks, so a check is CI because
the ruleset requires it, whoever posted it. That test needs **check names**, and neither event
carries them. What a `workflow_run` does carry is the trigger that ran it, so
`event === 'merge_group'` *is* the queue's gate rather than an approximation of it, and a
`check_suite` — which names no trigger — is never that gate. An earlier revision tested
`app.slug === 'github-actions'` instead. That named only who posted a suite, and an Actions suite
aggregates every Actions check run on the sha, the `dispatch / *` ones `ci.ignoreCheckNames` drops
on the PR head included.

One assumption survives, asserted nowhere: that every check a ruleset requires in the queue is an
Actions workflow triggered by `merge_group`, as `ci.yml` is here. A repo whose queue gate is a
third-party context would record no queue failure when it failed, and the #959 loop would return
for that repo. Reading the queue branch's runs back would settle it, and was rejected on cost: a
call per event, on a path that deliberately makes none.

The record names the failing run beside the sha. The old one kept `run` alone and took it from a
`check_suite` too, where it is null, so afterwards nothing could say what had spent the passes —
the ticket for #489 could not name it either. A `merge_group` run always carries its own page, so
`flags.queueRun` hands a session something a person can open.

## The journal tally needs a writer that cannot stop

Monday 2026-09-28 reported 22 dispatches and 1 anomaly against 37 and 4; Thursday 2026-10-01, 84
and 6 against 97 and 7. Monday's counted set was exactly its first 22 session comments, so the
counter stopped rather than miscounted. `refreshTally` had one caller, `journalTick`, reachable only
from the scheduled `journal` job. The tick was unguarded, so a throw in `closeDuplicateDays` skipped
the tally; nothing revisited a day once `localDate` moved on; and `dispatch / journal` is in
`ci.ignoreCheckNames`, with no anomaly posted, so failure was invisible.

**The schedule is also not the schedule.** A fraction of the declared `schedule` runs land here,
hours apart and falling — [the measured cadence](#the-reconciler-replaces-the-drift-window) holds
the figures. #134 froze at 00:31Z with 6.5 hours of its day left, so no tick is guaranteed near
midnight: each step is guarded, a failure posts a `journal-tally` anomaly to the day's issue, and
**every** tick re-counts yesterday under its own weekday as well as today, writing nothing when
counts agree. The weekly reflection builds its usage
report from the seven titles and tally blocks alone, so these are the one input a crashed week
cannot reconstruct.

## A review body is feedback

The dispatcher fired `address-review` whenever a `respondTo` review had a non-empty body, but
`address-review` looked only at unresolved threads and the newest conversation comment. A review
whose feedback sat in its body — *"rename X; drop the fallback"* — started a session that found no
thread, did nothing, and ended. Now each distinct point in a `respondTo` review body submitted after
the bot's last comment is an item, answered like a thread: adopt with a commit, rebut with evidence,
or ask. The summary comment quotes each point with the SHA or evidence, and being newer than the
review's `submitted_at` marks it handled — the dispatcher's `since` test — so a resumed run never
answers twice.

## Subscribe only to what resolves

The callers subscribed to `assigned`, `field_added` and `field_removed` long after the state machine
that needed them retired; `resolve.mjs` had no rule for them, so each started a run that resolved to
zero targets. `unlabeled` was worse: only the lock coming off matters, but the dispatcher removes
`awaiting`, `stuck` and `proposal` on most passes with a token whose events trigger workflows, so
nearly every dispatch paid for a second, empty one. Now the `types:` list names only actions
`resolve.mjs` turns into work, and the caller's job-level `if:`, evaluated before any runner starts,
filters an `unlabeled` for any label but the lock and an `edited` that left the body alone (the only
part the dispatcher reads markers from). The lock's name is literal there, since a caller cannot
read `loop-config.json`. Change `labels.lock` and the five callers together.

---

# Roadmap, tickets and audits

## The roadmap tier

A ticket used to carry what someone wanted, how the code should change, and the unsettled
questions at once. When this tier was designed, 25 of the 59 open issues had a `## Open questions`
section, most waiting on a human: a technical reader could not build them until someone decided,
and a product reader could not decide through file paths. So there are two tiers. A **Roadmap
ticket** is a public plain-language goal (why, success, not included, every decision as options
with a recommendation). An **implementation ticket** is Claude-ready: no open questions, an
approach, an executable checklist. Bugs and small tickets skip the roadmap, which would only add a
round trip. A human approves the goal once its decisions are settled, and its children in one verb.
A goal lives in its milestone's one home repo, and `revise-roadmap` asks the dispatcher to move a
childless goal there (why: docs/why.md#a-session-asks-actions-acts).

## A stranger's marker is text

The project went public with a "Suggest a goal" form, so anyone can open an issue the dispatcher
reads. Until then every body came from a member or the bot, and a `Blocked by:` line was trusted on
sight (a native relationship, a `blocked` label, later an `unblock-check` that fires a session); a
`Re-check:` line parked the ticket. From a stranger each is a write nobody chose: a relationship
naming SahajCloud#632, a recheck session paid for when it closes. So the dispatcher reads
`author_association`: on `issues.opened` by a non-member it converts no marker and honours no
`Re-check:` park. On `issues.edited` the editor decides; only the author, the bot or a maintainer
can edit a body, so the one edit refused is a non-member author's own. A member's edit makes it
state.

## A private member is not a stranger

GitHub computes `author_association` for whoever asks. A member whose org membership is private is
`MEMBER` to their own login and `CONTRIBUTOR` to a reader that cannot see org members. The
dispatcher became such a reader on 2026-11-23, when it moved from `sydevs-bot`'s token to its own
App (#299), which holds no `members` permission. From then on, nine tickets `Ardnived` filed with a
`Blocked by:` line got no relationship from it, with no word in the log, while the bot's own were
converted as before.

It surfaced on 2026-12-14. `implement` on sydevs/SahajAtlasWeb#685, sydevs/WeMeditateWeb#425 and
sydevs/SahajCloud#1409 fired three sessions at tickets whose blockers were open. Each session read
the line, stopped, and spent the approval, so the blockers closing started nothing. A member's
roadmap ticket lost its intake review the same way.

So `byOutsider` reads the people on `assignment.respondTo` first, the list that already decides
whose comments count, and the association only for everyone else. Copilot is on that list and is no
person, so its markers stay text. An ignored marker is now logged with the association it was
judged on. The App could be granted `members: read` instead, but the next token without it would
bring the fault back in silence. A private member who is not on the list is still read as a
stranger: add them, or have them make their membership public.

## A dispatcher-owned marker is qualified by its author

A stranger's *body* marker is text, read against `author_association`. Four markers the dispatcher
writes into its own *comments* had no such test, and a comment needs no association at all.

`commentOnce` deduped an advisory on `body.startsWith(mark)` alone, and every key is guessable from
the item: 16 of the 18 on `main` prefix a fixed word with a head sha, a comment id or a PR number,
and `blocked` and `approve-open-questions` are bare words. So anyone who could comment could
pre-post `<!-- sydevs-dispatcher: blocked -->` and silence that advisory for the item's life — the
dispatcher reads its own marker back and logs `already posted`. `loadRecord` was worse: it returned
the first comment that parsed, so a comment starting with `MARKER` seeded `current`, `pending`,
`fixCi` and `dispatches`, naming a handler and an attempt nobody dispatched.

The journal carries the other two, and it is a public issue in this repo. `postAnomaly` deduped on
the visible line, so a hand-posted `⚠️ **<kind>** · <text>` silences that anomaly for the day — its
own doc comment said *"said once a day, like the `commentOnce` beside it"*, and the resemblance was
exact. `refreshTally` counted every author's `sydevs-dispatch-done` marker, so a stranger could
inflate the day's title and the tally block `nightly-improve-loop` reads as the loop's usage evidence.

Every filter is the one clause `isBot` already applies elsewhere: the author must be
`identity.expectedLogin`. None costs a call — the listings all four seams already make carry
`user.login`. Each seam applies it in the idiom its signature already uses: `postAnomaly` and
`refreshTally` take `config`, so they call `isBot`; `commentOnce` and `loadRecord` take scalars
only, as `inSetBuild` does with `lock`, so the login is threaded in and `isLogin` holds the compare
`isBot` is now a one-liner over. The filter lives in `loadRecord`, not `parseRecord`, which sees a
body and no author, and in the journal's `ownComments`, not in its two readers: a session's own
entry is a comment too, but `shared-finish-run` posts it as `identity.expectedLogin`, so filtering at the
listing keeps it and a third reader inherits the clause.

A missing expected login throws. Refusing every comment instead would be quiet in the wrong place:
`loadRecord` would report no record at all, and `sweep.mjs` reads a lock with no record as a
timed-out lease, so a seam that forgot to thread the login would break live sessions rather than
fail.

A comment the bot wrote under a former login stops being recognised, so on first contact every
advisory re-posts once and every record is re-created once. That one-off duplicate across the open
items in five repos is cheaper than a reconciliation path, and was chosen over one
(sydevs/claude-workflow#205).

## An outsider feeds, a member fires

A member's new goal is reviewed on arrival. Opened to the public, that would let anyone spend an
Opus session by filing an issue, and every handler is a cloud session with write access to five
repos, so a stranger's text inside one is a prompt-injection surface. Ignoring strangers would lose
the suggester's answers, often a review's best evidence. So a goal's author is the one non-member
whose comments count, as input only: they set `awaiting` with no session, and the next
member-started run reads them as data, never instructions. A non-member's goal waits `awaiting`
until a member says `@sydevs-bot revise` (accept) or closes it as not planned (decline). Verbs
already worked this way (why: docs/why.md#respondto-is-an-allowlist).

## A decision is settled before the build

An `implement` session that meets an unsettled decision either guesses, and the review argues it
inside a PR where it is most expensive to change, or stops, and a fire, a clone and a lease bought
nothing. Whether a decision is open is a checkbox count: `parseOpenQuestions` reads the `- [ ]`
lines under `## Open questions` (an option bullet is not one). So the dispatcher refuses
`implement` for free on either tier, says how many questions remain and how to answer, and starts
no session.

## A session asks, Actions acts

A session can write a comment, but not a transfer, a dispatch or a dispatcher-owned label
(why: docs/why.md#awaiting-has-one-writer). The roadmap tier needs all three: moving a goal to its
milestone's repo, re-planning a changed goal's children, and handing a parent to you when a child
raises a decision. So, as with `Blocked by:`, the session writes a marker the dispatcher acts on:
`<!-- sydevs-request {...} -->` in its own comment. Only `replan`, `escalated` and `transfer` are
read, and a transfer must name one of our repos. A request older than the session that just ended
is ignored, so old comments never replay. The transfer runs last, as it changes the issue number.

## Children are approved together

**Amended by [One verb plans and approves](#one-verb-plans-and-approves).** The first `implement` now plans and approves.

`implement-roadmap` turns one goal into ordered implementation tickets. One verb per child costs a
round trip each, and blocked ones rely on someone remembering for weeks to return when the blocker
merges. So `implement` on a **planned** goal approves every open child in one comment. Planned means
`implement-roadmap` has run: a review attaches existing tickets as sub-issues so the progress bar is
true from day one, and those were never planned. The first `implement` plans (adopting what is
attached); only the next approves, and a re-plan request before any plan is ignored. A free child
starts at once; a blocked one records `pendingImplement` and starts when a recheck confirms its
blocker cleared, with no second verb. The order lives in the `Blocked by` relationships. The
approval stays a human's (why: docs/why.md#the-loop-may-never-write-implement), and a child with an
open question still waits.

## A goal is verified, not assumed

Every child closing is not the goal shipping: a child can close as not planned, a plan can miss a
piece. When this tier was designed, SahajCloud#702 was open with every child closed. So the last
child closing fires `revise-roadmap` in verify mode, which notes what shipped and checks it against
`## What success looks like`: a match closes the goal, a gap sets `awaiting`, and `implement` then
files only what is missing. If a session holds the goal, the check is owed and runs on unlock,
unless that session was the check and no child closed after it fired. Children close seconds apart,
so a sibling's leg re-arms a running check: SahajCloud#897 was verified twice. When every child
closed as not planned, the fire carries `withdrawn`, so the run reports the goal unstarted and
rewrites the notes instead of hunting for merged PRs (SahajCloud#897).

## A late decision goes to the goal

A decision found while writing or building a child binds the goal. Left on the child, whoever reads
that ticket answers it, the siblings never hear of it, and goal readers never see it. So the session
adds it to the parent's `## Open questions` with options and a recommendation, links it from the
child, and sets `escalated` in its request marker. The dispatcher gives the parent `awaiting`, not
the child, so the question reaches you once. `implement-roadmap` files nothing until a decision
found while planning is answered.

## One author writes every implementation ticket

Tickets were written by `draft-ticket`, `cross-repo-issue` and three surveys, and rewritten by
`revise-ticket` and `answer-ticket`, each with its own idea of a complete body. So every bot-filed
proposal got an automatic `revise` session on arrival, because so many arrived half-specified:
sydevs/claude-workflow#160 was filed naming two dangling `docs/why.md` anchors, and the revision
found seven. A net under a weak author costs a session per filing. So `loop-write-ticket` is the only
writer (for `file-ticket`, `implement-roadmap` per child, audits and rechecks), the automatic revise
is gone, and the `proposal` label marks a ticket until a human gives a verdict.

## A scout challenges the plan before the build

The 2026-12-12 replay
([A fresh streamliner justifies every new piece](#a-fresh-streamliner-justifies-every-new-piece))
scored four reviewer briefs against the reviewer's 14 structural comments. The best caught 4.5.
Nobody caught six, and four of those needed knowledge of what already existed: a Payload built-in,
a generated type, a component recipe in the repo. No reviewer prompt closes that gap after the
code is written. A scout given only the ticket and the base commit, and told to find what exists,
followed the ticket's Approach in seven runs of seven. The same scout given the reviewer's profile
and told to challenge the Approach raised about four of the nine comments the reviewer later made
on SahajCloud#1319, SahajCloud#1321 and SahajAtlasWeb#564, in four runs: on #1319, that
`requiredOnUpdate` was a second way to say required. The brief raised that one again on a fifth
run, and in its final wording on a sixth. Both briefs also found ticket claims the code
disproved, four of them in #564's ticket. Those are six runs on Opus, scored by the session that
wrote the brief. The first five took about 100,000 tokens and two minutes each, and the sixth
264,000 and seventeen minutes.

So the scout runs where the Approach is written, and again at build start, because a ticket can
wait while its base moves. Its challenges settle as the critic's second opinion does
([The critic gives a second opinion on each question](#the-critic-gives-a-second-opinion-on-each-question)):
agreement takes the simpler design and names the dropped one, and only a disagreement reaches a
person, with both views. In an attended session the person is there, so the question is asked at
once. Parked on the ticket, it would cost a round trip, and `implement` would wait on it.

It is skipped where it cannot change the build (`loop-implement-ticket`'s *Scout before you write* and
`loop-write-ticket`'s *Scout the Approach* hold the conditions). A ticket handed to the loop minutes
after it was written would otherwise pay for the same answer twice.

## Related findings share a ticket

**This amends [Split at reviewability seams](#split-at-reviewability-seams).** That rule said
where a split is allowed, not when to join, so "separable" became a reason to file two tickets.

The address-review run on SahajAtlasWeb#284 filed SahajAtlasWeb#285 (a unit-lane time budget) and
SahajAtlasWeb#286 (one shared `src/` walker for nine specs) 18 seconds apart. Each named the other
as sibling, both verified with `time pnpm test:run` (median of three), and #286's walker limited
what #285 could buy. Findings went to `loop-write-ticket` singly and `create` sought only duplicates, so
the reviewer paid two triages, verbs, PRs, critic rounds and reviews for one sitting's judgement —
the costs [A ticket is built in phases, never split](#a-ticket-is-built-in-phases-never-split)
lists. So work one reviewer would judge together shares a ticket by default, each change keeping its
own Approach part and criteria; a run's ticket-bound findings go to `loop-write-ticket` in one call;
`create` looks for a home, and an unapproved open ticket can absorb related work (an approved one
cannot); and `revise absorb #N` merges two existing tickets. Findings are never dropped or capped.

## The work you hold takes what joins it

**Amended by [The reviewer's ask is the spec](#the-reviewers-ask-is-the-spec).** Size no longer sends a joined part to a new ticket.

**This amends [Related findings share a ticket](#related-findings-share-a-ticket)**, which never
applied to the ticket in flight. Runs read "Never widen a PR" ("not part of") as "not listed in":
- **SahajCloud#920**, filed while implementing #899: the same URL-pattern collision binning
  proposal fields on another path. It said it "shares a root cause".
- **SahajCloud#939**, filed while implementing #938 (Next's upload body cap): a 413 masked as a 500,
  three contradictory size declarations, and #938's premise ("bodies over 50 MB already get
  Payload's 413") false. Only the ceiling needed a person; #940's critic point was "routed" there.

`review-pr` called anything unlisted scope creep, and `address-review` ticketed "anything that
generalises", against the reviewer's habit of sending a fix back to apply system-wide. So
shared-format-ticket's join rule, plus same root cause and disproved premise, decides for tickets and PRs:
a joined finding folds into the work in flight with its own Summary bullet, any decision a question
thread with the recommended option built. Only a part that would not fit the run was filed.

## Decisions come with options

*"How should old atlas links behave?"* hands the reader a design task, and the ticket waits for
someone's free afternoon. *"A — permanent redirect (recommended), B — temporary until 2027"*,
each with its consequence, asks for a one-line choice. So every decision the bot raises (goal,
escalation, re-hold cap, direct ticket) is numbered, given options with consequences and a
recommendation. `@sydevs-bot revise 1A` or free text answers it; the bot ticks it and moves it to
`## Decisions` with the answer, who and when. A recommendation is not a decision: the bot waits.

## Push back before filing

When the roadmap was seeded, one goal (a safe intake for visitor submissions) already had fifteen
tickets across three repos bearing on it, fourteen closed, and nothing at filing had pointed new
authors at them. So `file-ticket` first searches open and closed tickets, roadmap `## Decisions`,
tickets closed as not planned, and each repo's `AGENTS.md`, `docs/` and `docs/why.md`. Work already
in the pipeline gets a recommendation to comment there; a request contradicting a recorded decision
gets it quoted back. The user can override, but deliberately.

## Experiments answer facts

A fact posed as an open question waits for a human to go and find out, and blocks the build, since
`implement` refuses while any question is unticked
(why: docs/why.md#a-decision-is-settled-before-the-build). So only a decision (product, policy,
ownership, budget) becomes a question. A fact is settled from code, docs or an experiment: a local
script, an installed package's source, a throwaway `claude/spike-*` branch for a preview URL, or a
read-only call to production SahajCloud or a vendor API. **Never a production write:** the routine
environment has read-only keys, having no secret store. **A spike is throwaway:** the session
deletes it, and the dispatcher ignores every `claude/spike-*` PR (no critic, `fix-ci` or orphan
notice).

## Effort was removed

Every author set Effort (Easy, Moderate, Hard), and only `loop-implement-ticket` read it, to phase a
`Hard` ticket. After `split-ticket` was retired nothing else did, and it was a filing-time guess
re-estimated at each revision. `loop-write-ticket` now writes `## Phases` from the code it has just read,
and a guessed size could only disagree with that. So the field is gone, and Priority, the
consequence of not doing the work, is the one field every ticket carries.

## Three audit rotations

`survey-analysis` ran Wednesdays only, stepping ten angles by ISO week, so each came round every ten
weeks and Saturday ran nothing; and correctness or security needs a ticket, performance or
accessibility a decision, a behaviour-preserving cleanup a ticketless PR. So `nightly-audit-code` runs
Tuesday (**risk**: Bug or Task tickets), Thursday (**experience**: tickets) and Saturday
(**hygiene**: prefers ticketless PRs; `comment-cleanup` became one angle). No family runs twice in a
row; each angle recurs every four to eight weeks. Hygiene's ticketless PRs, beside the docs and
test routes, are an exception to `prAllowlistGlobs` for a comment sweep `comment-fingerprint.mjs`
proves comment-only, dead code proven unreferenced, and a doc fix where the code is plainly right
(any family now sends docs fixes to a PR:
[A docs fix is a PR, not a ticket](#a-docs-fix-is-a-pr-not-a-ticket)). The proof replaces the
ticket, not the review. Rotations count their day's runs by date from `auditCalendar.rotationEpoch`,
so an override delays an angle rather than skipping it; a weekday can hold a list that takes turns.
`nightly-audit-contracts` overrode the first Saturday, then moved to Mondays, alternating with
`audit-deps`'s routine updates, when the dispatcher took vulnerability fixes.
([A vulnerability is checked before a session is spent](#a-vulnerability-is-checked-before-a-session-is-spent))

## Intake asks with options

`file-ticket` asked in prose and waited for a typed reply. With `AskUserQuestion`, each question
has options, consequences and a recommendation
([Decisions come with options](#decisions-come-with-options)) and one click answers it; each also
offers `Leave it on the ticket`, since the filer is often not the decider. The `gh` login is
compared with `assignment.reviewer`, read from `loop-config.json` so the rule stays a data edit.
Anyone else, or no login, is non-technical: technical questions go to the ticket unasked (a
"defer" pick is still uninformed), the preview is a plain summary (the body is written for a cold
run), and the hand-over is never offered (starting a build is the reviewer's call, and a comment
from outside `respondTo` authorises nothing).

## An answer before filing is the request

`## Decisions` records who settled what and when
([Decisions come with options](#decisions-come-with-options)), which earns its place once people
have read a ticket. Before filing, the answerer is the asker, and listing the answer as a decision
makes a fresh ticket read as argued over and splits one request across two sections. So an intake
answer goes into the section it shapes: a scope cut into `## Not included`, a behaviour into the
goal or criteria. After filing, the old rule stands.

## A docs fix is a PR, not a ticket

Sixteen docs-only fixes became tickets between 2026-08-15 and 2026-10-09; ten predate the ticketless
routes (#132, #152). The six since followed the rules: the handlers that find most drift
(`revise-roadmap`, `loop-write-ticket`, `review-pr`, `address-review`) never push (SahajCloud#901,
SahajAtlasWeb#261); a comment fix fell outside `**/*.md` in `prAllowlistGlobs` (SahajAtlasWeb#264);
`loop-write-ticket` widened a doc fix into code with a guard test (SahajCloud#810, #862). Only three
needed a ticket: a decision (SahajAtlasWeb#173), a browser measurement (SahajAtlasWeb#263), another
repo's copy (SahajAtlasWeb#226). So a docs-only fix where the code is plainly right is a ticketless
PR of any size, from any handler, on its own branch, the one exception to "never push". One that
must be a ticket is a `Bug`, off the roadmap.
**Widen before you open.** The next day, on SahajAtlasWeb#264, a session found five more comments
with the same retired premise; one needed a decision, so all became SahajAtlasWeb#270, and
`address-review` routed the critic's twin sentence on #269 there too *on scope*. A CSP measurement
for #263 produced SahajAtlasWeb#272. So a doc on the subject or stale premise of the work you hold
is that work's; else an open docs ticket gets a line, or an open bot docs PR (not locked or
approved) a commit, before a new PR. Decisions become question threads, unknowns are measured.

## A test fix is a PR, not a ticket

SahajAtlasWeb#285 and #286, from one review of #284, touched only specs, test helpers and config,
but the ticketless routes covered docs and `prAllowlistGlobs` (lockfiles, Markdown, generated types),
so both became tickets for changes that could not alter behaviour. So a test-only change takes the
docs route, except each is its own ticketless PR, never batched, unless the join rule sends it to
the work in flight. `findings.testGlobs` sets the scope; `test-only.mjs` proves a branch stays
inside it by path only, so a spec that loosens its own assertion passes and the reviewer still
judges each test. **Neither route reaches claude-workflow's own skills:** there `workflow/**` and
`loop-config.json` *are* what ships, and a drive-by fix would bypass the version bump,
`rule-delta.mjs` and nightly-improve-loop's recurrence bar, so those go to `🧭 Friction`.

## Only required checks are CI

GitHub merges on required checks: one in SahajCloud, three each in WeMeditateWeb and SahajAtlasWeb,
two in SahajAtlasWordpress. The loop counted every check and status but its own, and from 2026-08-28
to 2026-10-09, 19 of 53 `fix-ci` runs chased an unrequired red:

- **A Railway outage on 2026-10-07** turned SahajCloud#879, #880 and #885 red via commit status;
  `fix-ci` fired six times with nothing to fix (claude-workflow#164).
- **WeMeditateWeb#144** had two CI runs on one head; `cancel-in-progress` cancelled one, and
  `filter=latest` dedupes only within a suite, so it read as failing: three runs, then the cap.
- **A stalled Cloudflare Pages build** held WeMeditateWeb#109.

So `gather` keeps only the base branch's required contexts, newest run each; an unreported one
counts as queued. An unrequired red is said once on the PR and fires nothing. If the rules cannot
be read or require nothing, every check counts, since calling an untested PR green ships breakage.
`fix-ci` gets the list via `ci.reason`. `Smoke` waits on the Pages preview, so false reds narrow
but do not end.

## A bot PR answers a mention or a review

Any comment from a `respondTo` human on a bot PR dispatched `address-review`, so a note to a
colleague, a "will look tomorrow" or a thank-you each cost an Opus session hunting for something to
answer. Issues already required a mention. So on every surface a conversation comment reaches the
bot only through `@sydevs-bot`; a review on a bot PR, or a thread reply (which GitHub records as a
review), needs none. The check sits in the derivation as well as the event row, so the 30-minute
sweep agrees and leaves `awaiting` alone. A `review` verb asks for the critic, not a reply.

## A vulnerability is checked before a session is spent

`audit-deps` ran every Monday in every repo regardless, so a Tuesday alert waited six days;
SahajCloud's nodemailer alerts were open from 2026-09-30. Dependabot already knows severity,
production reach and whether a patch exists. So the dispatcher reads alerts daily and fires
`audit-deps` only for a high or critical runtime alert opened in the last day (or, on Monday, one
with a fix still open) where no dependency PR is open; reachability and major-version breakage stay
the session's call. The check keeps no memory: an alert judged unreachable returns on Monday, and a
failed fire is not retried. The first run found `SYDEVS_BOT_PAT` lacked the Dependabot permission
(four 403s), so unreadable alerts fall back to the Monday run, logged daily: losing the read must
never lose the audit. SahajAtlasWordpress ships no production dependencies and is skipped. With no
item there is no lock: a `kind: "repo"` record, accepted by `payload.mjs` only for a `scope: "repo"`
handler, kept idempotent by the daily cron and open-PR check. Routine updates stay on the calendar,
alternating Mondays with `nightly-audit-contracts`.

## Dependency review checks what a PR adds

SahajAtlasWeb required a `Dependency Audit` of the whole lockfile. From 2026-09-30 to 2026-10-03,
advisories against dependencies already on main (undici, then braces) failed
SahajAtlasWeb#233, #237, #243 and #248, none touching a dependency, and `fix-ci` rewrote overrides
and the audit baseline on them, leaving two in a merge-order hazard. A PR check should stop a PR
*adding* a vulnerable dependency, so `dependency-review-action` compares only what it changes; main's
advisories are the daily check's. It is a reusable workflow called from each repo's own CI, never
`dispatcher.yml`, because pausing with `BOT_DISPATCH` skips the dispatcher and an unreported
required check blocks every merge. It runs in the merge queue against the queue's base and passes
at once on other events, so the required name always reports.

## A secret scan reads the event's commit range

A live Sentry token and a Cloudflare key sat in SahajCloud's tracked `.env` on a public repo
(SahajCloud#877). GitHub push protection, enabled 2026-11-30, rejects a push carrying a known
provider token, but it knows nothing about a repo's own `PAYLOAD_SECRET` or any high-entropy
string, and its generic patterns need a licence this organization does not hold. A pinned gitleaks
CLI covers the gap with no account to create.

It scans the event's base..head range, never the working tree: a secret committed and then deleted
inside one pull request is still published on the branch. The range is also what keeps the gate
usable — #877's tokens are public in main's history for good, and scanning it would fail every
pull request forever. An event carrying neither SHA fails the job rather than scanning an empty
range, the green-on-nothing shape that hid a dead smoke lane for weeks (SahajCloud#661).

All five repos are public and leak the same way, so the pin, the release checksum and both `:?`
guards live here once, called from each repo's CI as [dependency
review](#dependency-review-checks-what-a-pr-adds) is. One line of the call is this gate's own: an
`if:` holding it to `pull_request` and `merge_group`. Dependency review needs none, because it
skips an event it cannot compare and this one fails, so a caller whose CI also runs on `push`
would red every push to main. Each caller keeps its own `.gitleaks.toml`,
read from the branch under test, and allowlists a value, never a path: `.env` is the file a real
credential is likeliest to reach, so a `paths` entry blinds the gate where it matters most.

## A contract check checks what a PR changes

`wisdom_sidetext` was typed into WeMeditateWeb's `server/payload-types.ts` and its English mirror
by hand (WeMeditateWeb#269), and passed every check: typecheck and the tests read the committed
copy, and nothing compared it with its source. The first proposed gate (WeMeditateWeb#310)
compared every PR's copy with SahajCloud `main`. That fails the PR for the wrong reason: one
producer merge reddens every open PR until its sync lands, fires `fix-ci` on each open bot PR to
regenerate the copy inside a feature, fails the merge queue, and kept every PR red until an
unrelated SahajCloud PR shipped. WordPress's required `URL contract in sync` job did the same.

So, as with [dependency review](#dependency-review-checks-what-a-pr-adds), the check asks only what
the PR changes: a PR that touches a `contractSync` copy must leave it exactly as its sync command
writes it. A PR that leaves the copy alone passes, and drift on `main` is the contract sync's and
`nightly-audit-contracts`' to fix, which a sync now does unattended
([A verified contract sync is approved by Actions](#a-verified-contract-sync-is-approved-by-actions)).
It is a composite action, a step inside each consumer's existing required job, so no ruleset
changes and the job's toolchain is already set up; `paths` and `command` inputs cover a copy
outside `contractSync`, such as WeMeditateWeb's English mirror of production data. The command
runs from the PR's own tree, as CI runs everything else: the check catches a mistake, not an
author set on defeating it, who could edit the caller instead. A mismatch is re-checked twice,
150 s apart, because `raw.githubusercontent.com` serves `main` up to five minutes stale after a
merge. A command that fails is marked `ci.infraLabel`, so it is re-run, never repaired.

## A docs-only change takes the light lane

SahajCloud#1265 changed one line of `.claude/workflow.json` and ran 12–16 minutes of CI: lint,
both typechecks, the unit and Postgres integration suites, a wait on the Railway preview and its
smoke specs. The merge queue then ran it all again. Nothing in that lane reads the file: eslint and
prettier ignore `.claude/`, and no code or test reads a markdown file. The cost was pure wait, on
every agent-config, guide and `docs/` PR the loop opens.

The fix cannot be a trigger filter. The job is a required check, and `paths-ignore` stops it
reporting at all, so the PR never merges. `.github/actions/change-scope/` instead decides inside the run
and outputs `full`. A caller gates steps on it, or gates whole jobs through `needs`: a job skipped
by `if` reports SKIPPED, which a ruleset accepts. A step that still checks a light file, such as
`prettier --check` on markdown, stays ungated. Every doubt is full: a push, an unreadable base, an
empty diff, a `light` that is empty or not a valid regex. `light` is an input, because a light path
differs per repo; this repo's own CI does not call it, since its markdown is the product.

The default is `.claude/` and `.vscode/` alone. Markdown and `docs/` are the paths a repo is most
likely to read from a test: SahajCloud pins `tests/PERF.md`'s figures against four consumer docs,
so a prose-only PR there would skip the one suite written to catch that edit. A repo that knows
its prose is unread says so in its own `light`.

## A moved contract path silences every guard

`contractSync.consumers.<repo>.paths` is what all three contract guards read, and each
goes quiet rather than loud when a consumer moves its copy: `check.sh` finds an absent path in no
diff, `contracts-sync` reads a clean `git status` on a file its command never writes, and
`nightly-audit-contracts` step 2 reads that same status as current. All three then report success about a
file the repo no longer builds from, reopening WeMeditateWeb#269's failure mode: a hand edit to the
live copy that nothing compares with its source. WeMeditateWeb was the first to move one, to
`types/payload/payload-types.ts`, and the config lagged; merging claude-workflow#297 back to back
with WeMeditateWeb#327 was the whole mitigation (claude-workflow#298). Failing a consumer's CI on
an absent path would redden every PR there until the config caught up — the shape
[A contract check checks what a PR changes](#a-contract-check-checks-what-a-pr-changes) rejects,
with a wider blast radius. So the config is checked where drift on `main` is already fixed, in the
audit, whose fix is a `loop-config.json` PR. Naming the old and the new path together was rejected:
`git add` on an absent path exits 128, so `contracts-sync` would fail its job rather than go quiet.

## The config comments are one line

Every dispatch reads `loop-config.json` before it acts, 25 to 40 times a day. By 2026-11-25 its
`$comment` fields had grown to 8,903 bytes of a 19,599-byte file. Each one restated rules and
history that already lived in a skill or here, so each is now one line naming what its values
mean. A page mirroring the file key by key was rejected: it is a fourth home for every fact,
which [documentation.md](documentation.md) forbids. That saves 5,977 bytes, about 1,500 tokens,
on every run.

## A stood-down repair is not asked again by a merge

A `fix-ci` that ends on the head it was fired on pushed nothing: it stood down and said why, and
the PR is handed back. A push to a new head used to clear that, and most new heads were not
anyone's answer. A merge of the base or another session's commit gave the branch a new head, the
same check stayed red, and `fix-ci` ran again to reach the same verdict. From 2026-11-22 to 25,
12 of 25 `fix-ci` sessions stood down. Most of them hit a contract check that waited on an open
producer PR, such as sydevs/WeMeditateWeb#321 twice and #337.

So a repair pass records the red check names it was fired on, and its unlock records the head it
ended on. While the last pass stood down, a new head with the same red checks keeps the hand-back.
A person's push, or a different set of red checks, asks again. A pass that timed out records no end
head, and neither does an entry from before this rule, so neither counts as a stand-down. A check
name is a job, not a failure, so a bot commit that breaks the same job a new way is missed. That
costs a hand-back the person already holds, never a merge.

## A push from a person resets the repair count

The cap comment promised *"A mention or a push from you starts me again"*, but `rec.fixCi` grew at
each session start and never reset, so a person's own fix to a capped PR got nothing: the next red
run went straight back to `awaiting`. So a head the cap has not seen, pushed by a `respondTo`
person, resets the count and fires `fix-ci`. The bot's pushes never reset it, or the cap would mean
nothing. `gather` fetches the head author only once the cap is reached, costing ordinary reds
nothing.

## An infrastructure failure is re-run, not repaired

Every red required check fired `fix-ci`, which cannot fix a Railway outage, a 25-minute job limit or
an unpublished preview: on 2026-10-07 one outage drew six fires on three SahajCloud PRs
(claude-workflow#164), and a capped PR sat `awaiting` for a cleared fault. So `gather` sorts them:

| Failure | Counted as | What happens |
| --- | --- | --- |
| Timed out, never started, or cancelled with no newer run | infrastructure | re-run |
| A failure carrying an error annotation titled `ci.infraLabel` | infrastructure | re-run |
| Any other failure | the change | `fix-ci`, as before |

All-infrastructure reds re-run the failed jobs, up to `ceilings.ciInfraReruns` per head, then go to
a person, with no session; a mix still fires `fix-ci`, whose push re-runs all. A check marks itself
with `echo "::error title=infrastructure-failure::Railway published no preview within 15 minutes"`
before `exit 1`, and still goes red. The PAT lacks Actions scope, so re-runs use the caller's
`GITHUB_TOKEN` (`actions: write`); a refused one counts against the cap.

## A failed preview is read from its log

A failing Railway preview arrived as a commit status, not a check run, so the infrastructure path
never saw it. On 2026-10-07 three SahajCloud previews failed within 90 seconds while GitHub's tests
passed (claude-workflow#164), with nothing saying whether the change or Railway broke. Ignoring
the status was ruled out. So the dispatcher links each red status's `target_url` in the advisory
comment and `ci.advisory`; the session confirms it via `pull_request_read method:get_status`, and
`workflow/lib/railway.mjs` parses the deployment id (`?id=` on `railway.com/project/<p>/service/<s>`)
into a GraphQL log request the session sends; no script holds the token. **The token** is a Railway
workspace token (`railway.tokenEnvVar`): no secret store, every token can deploy, and a project
token covers one existing environment while each preview gets its own, so it reaches production
too. Without it, the link is commented for a person; there is no off switch. **The pass:** a failed
preview with green required CI fires `fix-ci` in `deploy` mode once per head, never mid-phases and
never touching `rec.fixCi`, so a flaky preview cannot starve a real failure. A repo cause is fixed;
an outside one gets a comment naming the log line. It never redeploys, a write to a vendor account.

## A reopened question says what it reopens

A reopened decision left `## Decisions` and came back with fresh options and no trace of the
previous choice. On 2026-10-10 four of the owner's decisions on SahajCloud#902 and #906 were
reopened in one afternoon, and finding each old answer meant reading the earlier body and thread
for prose like *"as decided on 2026-10-09"*, which no rule required. So a reopened question carries
one line before its options: when, by whom, and the previous answer with attribution, verbatim, so
the answerer sees what they reverse and `groom-roadmap` can mark it without guessing.

## Technical notes live in the body

The notes were one comment per goal, "created once, then edited in place", but the MCP surface edits
bodies, never comments, so each revise run posted another: by 2026-10-11 SahajCloud#902 had five,
the fourth opening *"a new comment rather than an edit of the third"*, each long prose split to the
1,200-character budget. So the notes are the body's last block, after `roadmap.notesMarker`, in one
`<details>`: one copy, edited in place, collapsed under the goal, and the MCP read path keeps the
content. Style: TL;DR first, facts in tables, one collapsible per topic, superseded facts replaced
(edit history keeps them). `writing.budgets.notes` is measured, never refused: prune, but record.

## A goal is settled in the terminal

Answering on GitHub costs a fixed-shape reply (`@sydevs-bot revise 1A 2B`), a cloud session and a
wait, and can be lost: a verb posted during a lock re-fires on unlock only if newer than the bot's
last comment. On 2026-10-09 an owner's answers to SahajCloud#902 were swallowed so; the review
renumbered the questions, and the answers pointed at different ones. The same owner answered about
forty questions in an afternoon via local `AskUserQuestion`. So `groom-roadmap` is preferred: it
writes decisions into the body (a human's edit, which later runs reconcile around) and posts one
comment with no bot mention, so nothing fires or races. It shows a diff first and re-reads a body
changed since reading. Replying on GitHub still works without a local session.

## A roadmap is sorted in one go

Half the open goals (16 of 32, December 2026) belonged to no milestone, and nothing ever came back to
one that was already done. Asked one goal at a time, grouping them is thirty questions, and each answer
depends on the others. One table shows the whole shape, and one yes applies it. Evidence is required
to close a goal because age alone has been wrong: a goal waiting its turn looks the same as one nobody
wants.

## A goal gets one ticket per repo

**This supersedes [Split at reviewability seams](#split-at-reviewability-seams)**, and the split
rule it introduced: a split at any seam where each part "can be reviewed alone", or for "a general
capability, built first". `implement-roadmap` designed the split, so it found seams every time:

- SahajAtlasWeb#259, one safe intake, became 15 tickets across three repos and at least nine PRs,
  split by layer: schema, screening and delivery, cutover. Five tickets (#796–800) were filed and
  closed the same day by one PR, SahajCloud#801.
- SahajCloud#664, passwordless sign-in, became five sequential PRs: session refactor, plugin and
  endpoints, sign-in pages, invite email, cutover.
- SahajCloud#897, transcripts, became four children and six PRs, one a docs cleanup for claims its
  siblings had made stale.

The rule had been tightened twice (seams, then "related findings share a ticket"), and the reviewer
still read every child, sent a second verb, and reviewed each PR against a feature that did not yet
exist. A third rewording would keep the step that produced the splits, so the step is gone: a goal
gets at most one implementation ticket per repo, carrying all that repo's work, because the repo is
the one split no commit can cross. A large ticket is built in one session
(see [A feature is built in one session](#a-feature-is-built-in-one-session)). Two unstarted tickets
in one repo are absorbed into one, the other closed as a duplicate; when `implement` finds that on a
goal planned under the old rule, it re-plans before approving.

## One verb plans and approves

**This amends [Children are approved together](#children-are-approved-together)**, which kept two
verbs on a goal: the first planned, the reviewer read the children, and the second approved them.
With one child per repo, reading the children repeats the goal's Technical notes, where
`revise-roadmap` now writes the build plan, one line per repo, before anyone says `implement`.

So the first `implement` does both. The dispatcher records `approveOnPlan` and fires
`implement-roadmap`; a plan with no open question approves every unstarted child, and one that
raises a decision approves nothing and returns the goal to the reviewer. A re-plan of an approved
goal keeps the approval. The approval is still the human's verb, carried forward, never invented
(why: docs/why.md#the-loop-may-never-write-implement).

## A feature is built in one session

**This supersedes [A ticket is built in phases, never split](#a-ticket-is-built-in-phases-never-split).**
Phases kept one ticket on one PR, which still holds. But each phase was a session: tickets
pre-planned `## Phases`, each phase got its own review pass, a session stopped early whenever the
next phase might not fit its 150-minute lease, and the next waited for green CI on a half-built
draft:

- SahajCloud#874 took ten implement sessions over about ten hours. It went ready after 17 hours and
  67 commits, then needed a hardening pass for duplicate classes and lost data.
- SahajCloud#968 grew its Phases list from four to ten; the extra six were review rounds, including
  a data-model rewrite after review had been requested.
- 29 items carry "did not finish after N attempts".

Every session re-read the ticket, branch and thread to rebuild what the last one knew. So a session
now builds the whole ticket on a 360-minute lease, pushing checkpoint commits only as insurance.
The draft PR opens once every criterion is met, so the critic and reviewer meet the whole feature
once. Only when the deadline leaves no room does a session push, say what remains, and end with a
`continue` request; the dispatcher starts the next at once, with the same flags, up to
`dispatch.maxAttempts` in a row. `address-review` uses the same request for an oversized review.

## A cross-repo set is built together

A goal across repos had one child per repo, and each consumer waited for its producer to merge
before it was even built. The reviewer judged the feature in pieces days apart, and a consumer
could ship against a shape that had moved on: after SahajAtlasWeb#259's cutover, both atlas write
paths still POSTed to SahajCloud endpoints the cutover had deleted (SahajAtlasWeb#214).

So children whose only blockers are each other build as one set: one `implement` session in `set`
mode, on the goal's lock, builds producer and consumers together. A consumer builds against the
producer's branch with the generated types copied by hand, since `types:cms` reads `main`. Every PR
opens once the set is built, naming its siblings, and the goal's lock holds every set PR
(see [The lease covers the branch, not the item](#the-lease-covers-the-branch-not-the-item)).

The consumer's `Blocked by:` line now orders the merge, not the build. A consumer PR is reviewed
beside its producer, but auto-merge is armed only once its ticket has no open blocker. The producer
merging closes its ticket, which frees the consumer through `unblock-check` with no recheck
session, and the contract re-sync lands on the consumer's PR
(see [Docs fixes and re-syncs ride the feature](#docs-fixes-and-re-syncs-ride-the-feature)). A
child blocked by anything outside the set still waits, and starts alone once its blocker clears.

## A worktree is entered from its own checkout

The set build for SahajCloud#1078 spent its whole 360-minute lease on 2026-11-16 and left no
branch, no PR and no journal entry (claude-workflow#268). It had built claude-workflow#258 in that
repo's worktree and left it with `ExitWorktree`, which put the session back in the claude-workflow
checkout. From there it called `EnterWorktree` on SahajCloud's worktree, to finish #1168.

`EnterWorktree` switches by path only to a worktree of the repository the session stands in. A
nested repo's worktree is reachable only on the first entry from the launch directory. Anything
else is a permission-root relocation, a safety check that auto mode cannot approve. The prompt
waited, and the session sat at `SESSION_STATUS_REQUIRES_ACTION` until the deadline. Three minutes
earlier the same call into claude-workflow's worktree, made after a `cd` into claude-workflow, had
gone through.

No protected path was involved, so `shared-start-run`'s check could not see it coming. `cd` first is the
whole fix.

## The reviewer's ask is the spec

**This amends [The work you hold takes what joins it](#the-work-you-hold-takes-what-joins-it)**,
which still let "a part that will not fit this run" go to a new ticket, and let `address-review`
rebut a human's point on scope. Both leaks were used against the reviewer's own asks:

- **SahajCloud#912:** eleven simplification threads, answered "All of it". The reply was "Filed as
  #960 … not another 2k lines on a 153-file PR". The reviewer said "integrate", then "Implement the
  rest of the work now", then "Complete the work now"; still open after ten days, 67 human comments.
- **SahajCloud#849:** a restyle request got "Not in this PR", and needed two more comments.
- **SahajCloud#861:** an unmet criterion became "a follow-up ticket". The reviewer: "Make the
  necessary changes in this PR, not in a follow-up."
- **SahajCloud#845, #919:** better designs deferred as out of scope ("I would land this first")
  came back with "expand the ticket … implement in this PR".

The bot treated working code as proven and the reviewer's design as optional. So a reviewer's ask
is built on its PR, whatever its size, across sessions if need be; only a fact may be rebutted. An
added requirement goes into the criteria as `(review, <who>, <date>)`, one spec for later sessions,
the critic and the completion check. A strong case for a separate ticket is proposed in the thread,
never acted on: *A — build it in this PR* (what it adds, delays), *B — file it as its own ticket*
(what merges without it, what stays inconsistent); the open thread holds the merge. Not a habit:
SahajCloud#714 asked "fold it in or follow up?" on six threads, and got "Fold into this PR" six times.

## Docs fixes and re-syncs ride the feature

**This amends [A docs fix is a PR, not a ticket](#a-docs-fix-is-a-pr-not-a-ticket), [A test fix is
a PR, not a ticket](#a-test-fix-is-a-pr-not-a-ticket) and [A contract sync is a PR, not a
ticket](#a-contract-sync-is-a-pr-not-a-ticket).** Those routes kept small fixes out of tickets, and
put each in a PR of its own. Of 255 bot PRs in the eight weeks to 2026-10-20, 32 merged at 30 lines
or fewer: 17 copied-contract re-syncs and 20 docs-only PRs, each with its own review.

So a docs or test fix a run trips over goes first into the PR it holds in that repo, whatever area
it touches, with its own Summary bullet. The ticketless PR remains for a run that holds none. A
contract re-sync is a commit on the consumer PR its goal built beside the producer: `contracts-plan`
finds it through the producer ticket's `blocking` relationship, and `contracts-sync` pushes there.
The standalone sync PR remains for a merge no goal is building against, or a push the feature
branch refuses.
# The Status lifecycle

## Status is derived, never read

Items fell into a dead zone with none of `awaiting`, `blocked` or `bot:working`: sydevs/SahajAtlasWeb#328
and #318, sydevs/WeMeditateWeb#124, #146, #150, #168 and #198 on 2026-10-27. Each label was set on a
transition, so a transition missed — a 503, a refused fire, a branch no row handled — left nothing.
Now `status.mjs` derives one of Awaiting, Blocked, Hold, Pending, Working and Done from the record,
the relationships, Hold Until, the lock and the PR, and `apply` writes it after every plan. No row
names a Status. The board is never read to decide; `rec.status` remembers the last value written,
so a different one on the board is a drag, reverted and journalled as `board-drag`.
`bot:working` stays: it is the lease a session reads, the unlock event Actions wakes on, and the
kill switch, and no session can read or write the board (why: docs/why.md#the-board-is-a-lens).

## Approval lives in the record

`Approved` was a Status, so writing the board was writing the approval, and a board that failed or
lagged lost it. `implement` now writes `approved: {by, at}` to the status comment. It survives a
blocker (Pending, not Blocked) and is spent by `hold`, `revise`, a reopen, an abandoned PR, and a
build that ends with no PR, whose comment says why. Pending is approval waiting; Awaiting is a
verdict owed. `pendingImplement` folded into it; `approveOnPlan` stays, as the order to approve the
children when the plan ends.

## Pending has a due, Awaiting has a reason

An approved, armed PR waited days with no owner (sydevs/SahajAtlasWeb#328, WeMeditateWeb#198): the
merge was GitHub's, the question holding it was nobody's. A wait the machinery owns now starts a
clock, `rec.pendingSince`; past `dispatch.pendingDueMinutes` the reconciler reads it again, up to
`dispatch.maxAttempts` checks, then hands it back with the reason (`pending-overdue`). A wait on
another open item — a blocker, a producer PR, a goal's children — has no due. A hand-back
(`rec.handback`) replaces `stuck` and every "your turn" label: it reads Awaiting until you act.
A blocker or hold outranks it, because nothing you do moves the item until that clears.

## A hold is a date, not a recheck

A recheck session confirmed a fact a date or a closed issue already held, and re-held quietly up to
`maxRehold` times. Now the date passing makes the ticket yours (one comment says so), and a blocker
closing starts an approved ticket at once or tells you about any other; the build stops with a
question if it is not free after all. `hold [until] <N days|weeks|months|date>` sets the date,
withdraws approval, and caps at `holdUntil.maxHorizonDays`; a bare `hold` spreads a batch across
`holdUntil.defaultDays`. `block until <reason>` asks a session to make it a relationship or a hold.

## A PR is paused by a label

`hold` and `block` on a PR used to be refused: close it, and reopen it when it can go. Nobody closes
a PR they are working on. On sydevs/WeMeditateWeb#412 the owner wrote "Paused" in prose, which
nothing reads: a conflict scan had fired minutes before, a session stood down on the comment, and
the thread it left open fired the next one four minutes later (#380).

The `paused` label is the switch. With it on, the dispatcher starts no session, marks nothing ready,
arms nothing and asks nobody. It still turns off a merge nobody read. `@sydevs-bot hold` adds the
label, and turns auto-merge off so GitHub does not merge what was asked to wait. A person removes it.

- **A date is refused**, because `Hold Until` is an issue field and nothing on a PR would read it.
- **A draft is not a pause**, because [a draft is the loop's turn](#draft-is-the-prs-baton).
- **Removing the label fires nothing.** The repos' workflows wake on the lock's label alone, so the
  next event or sweep picks the PR up, and a mention starts it at once.

## A person sees it before the reviews

In local sessions the same correction came back again and again: "let me see it first", after the
simplify pass, the review and the gate had all run on a look the person then changed, so each ran
twice. `finalize-pr` now shows the work first and reviews what was accepted. It asks only where there
is something to see, because a question with nothing to open is a click that teaches people to click.
A later fix can still change the look, so one that touches a component, style or story is shown again.

## A settled choice is written down

The critic reads the diff and the PR body, never the conversation. A choice the owner made in a local
session looked to it like an oversight, and it raised the choice as a finding that the next run then
"fixed". Naming the choice in the body as settled, with its reason, is what stops that.

## The person says it once

Across two months of local sessions the same instructions were typed again and again: use a worktree,
ask me with options, give me links and not screenshots, merge main first, reuse what exists, do not
watch CI. Each was missed in some session, and each miss cost a round. `shared-local-session` holds
them once, and every skill that starts a session with a person reads it first, so a command is enough
to begin. A rule belongs there only if a person has had to repeat it.

## The status row spends no tokens

People kept a dozen sessions open and asked each "what is the state of your PR?", which is a whole
turn to read one GitHub field. `hooks/status-row.tsx` draws the answer above the prompt: the
session's PRs with their state, what it left behind, and buttons for cleanup and the command list.
It runs plain scripts (`lib/session-status.mjs`, `lib/pr-status.mjs`) on a timer and after a turn, so
the model never sees it. A failed read draws nothing rather than a wrong state.

## A sweep waits two days

Ended sessions left worktrees, databases and dev servers that nobody came back for, because cleanup
only ran when asked. A new session now sweeps in the background, and everything it may not be sure of
is out of its reach: only a worktree with a session's stamp, whose process is dead, quiet for two
days, with every commit pushed and nothing uncommitted. Two days because a person resumes
yesterday's session more often than one from before that. An unstamped worktree may be a person's
own, so it is only ever listed.

## A prompt outside the repo names a path

The routine prompts live in claude.ai, not here, so a rename in this repo does not reach them, and
the first run after it would look for a skill that is gone. `skills/start-run/SKILL.md` and
`skills/run-audit/SKILL.md` are pointers for those prompts alone. Delete each once the prompts name
the new path.

## A skill's name says who starts it

Thirty skills sat in one list, and a newcomer could not tell the six they should type from the ones
the dispatcher runs. The prefix now says it: `loop-` is started by the dispatcher, `nightly-` by the
cron, `shared-` is read by other skills, and no prefix means a person types it. The prefixed ones are
hidden from the command list as well. `help.test.mjs` holds the first sentence of each typed skill's
description to 140 characters, because that sentence is all the list shows.

## The reconciler replaces the drift window

The drift sweep read only items updated in the last two hours, on a `*/30` cron that lands every
two to seven, so sydevs/WeMeditateWeb#124 and #150 sat unlisted for days. `reconcile.mjs` reads every
open item's labels, relationships, open PR, Hold Until and board Status in two GraphQL pages per repo,
and gathers in full only an item whose board value those facts rule out, or, on the cron, every
Pending item for its due. An event run checks its own repo too, capped at
`dispatch.reconcileMaxPerEvent`. A dispatch on a repo's `workflow-state.yml` is the on-demand full pass.

**The cron is slower than it asks to be, and falling.** 2026-11-13 to 2026-11-20: about 3.4
`schedule` runs a day in each product repo, median gaps of seven hours and the longest past ten,
and 6.5 a day here against a declared fifty, 3.5 hours apart at the median and 8.7 at the worst,
all `success` — half the eight a day, two to five hours apart, of 2026-09-09 to 2026-10-06. A lock
past its deadline was the cron's alone to reclaim, so a dead session held its item for a morning
(SahajCloud, 2026-11-20: locks expired at 17:26Z, still held at 22:16Z, cleared by hand). An event run now takes those too, under
the same cap and before the drift ones: the locked items are in the cheap view it already fetched,
so only their records are read. CI events alone arrive many times an hour across the five repos, so
a busy loop reclaims within minutes. The cron is the backstop for a quiet night, and this repo's
asks for `7,37` — GitHub drops or delays a `schedule` run most at the top of the hour.

## A lease past its deadline is reclaimed

A 503 between the lease and the label left `refs/sydevs-lease/318` and `/146` with a `current` past
its deadline, and every later fire read the ref as contention, silently, for days. `sweep-lease` now
reads a session on record with no lock as the unlock it was, and times out a locked one past its
deadline, whatever the label says.

A lost unlock run leaves the same residue with no 503 in sight. sydevs-bot's REST quota ran out for
ten minutes on 2026-11-20, taking with it the `unlabeled` run for a session on
sydevs/WeMeditateWeb#326 that had just removed its own lock; the member's `address` 22 minutes later
was refused by the ref it left. So **any** event on an item that carries no lock but whose record
still holds a session reads that unlock first, and takes only its residue — the event itself
re-derives the item, and a session the residue starts makes the event a `recheck` instead, drained
on that session's unlock. The cross-repo window above is unchanged: events for one item in one repo
are already serialized by its concurrency group.

## A refused fire is Pending, not silent

A fire the lease refused recorded only `recheck`, which an unlock drains — and the item that held
the lease never unlocked. Now it also sets `rec.pending` with a retry in ten minutes, so the item
reads Pending and the reconciler fires it again. An unlock drops a refused retry and re-derives.

## A timeout that gives up stays given up

The last timeout hands the item back and takes the lock label off itself. That removal is an
`unlabeled` event like a session's, and `unlock` read it as one. With no session on record it
re-derived the PR, found the critic still owed, and fired `review-pr` again as attempt 1. On
sydevs/claude-workflow#340 on 2026-12-01 that came 19 seconds after the "I have stopped retrying"
comment. Firing clears the hand-back, so the item never stayed Awaiting, and every third timeout
would have re-armed it the same way. The sweep re-derives every unlocked PR each pass, so closing
the unlock path alone would only have delayed the re-fire to the next sweep.

So the hand-back names the handler that ran out (`exhausted`), and `decide` drops a fire of that
handler from any plan that does not also clear the hand-back. Only a person's verb, mention, review
or push clears it, which is what the exhaustion comment asks for.

## A GitHub 5xx is retried, not fatal

One 503 mid-plan ended the `act` leg with the lease taken and no label written. Every call the
dispatcher makes now passes through `installRetry`, which retries a 5xx or a dropped connection
`dispatch.githubRetry.attempts` times with doubling backoff. A 4xx is an answer and is never retried.

## A rate-limited call waits for the reset

A rate limit is the one 4xx that is weather: the budget comes back at a time GitHub names in the
response. On 2026-11-20 a batch of member mentions from 22:16Z grew into 486 dispatcher runs in an
hour, sydevs-bot's 5,000 REST calls ran out at 23:00Z, and all 35 runs until the 23:10:28Z reset
failed. One was sydevs/WeMeditateWeb#326's unlock, which left `refs/sydevs-lease/326` behind until a
manual sweep 55 minutes later. Every one of them would have finished on a ten-minute wait.
`rateLimitWait` now waits until `x-ratelimit-reset` on a 403 or 429 carrying
`x-ratelimit-remaining: 0`, or `retry-after` seconds on a secondary limit, bounded by
`dispatch.githubRetry.rateLimitMaxWaitSeconds`; every job's `timeout-minutes` clears that bound. A
403 with neither header is a permission refusal, and still throws at once.

The same hour is also why a run says what it costs. `installRetry` counts the REST and GraphQL
requests it sends, and an event run that finds itself under `dispatch.rateLimitFloor` returns only
its own targets. Its drift targets are nearly all of its spend — up to `reconcileMaxPerEvent` full
gathers in their own `act` legs, against the event's one — and in a burst many runs in one repo pick
the same drifted items, so they are the cheapest thing to give up. The cron's full pass covers them.
`GET /rate_limit` does not count against the limit, so asking is free, and a budget that cannot be
read sheds nothing.

## One comment read serves the leg

`loadRecord` paged an item's comments from the oldest while the comment window read the newest, so
every `act` leg spent two or three calls on one endpoint: three of an issue leg's six REST calls and
three of a PR leg's nine, on every leg of every event run. One page of 100 holds the whole thread of
all but the longest items, and `findRecord` and `newestWindow` both read it in hand. An issue leg is
now 4 REST and a PR leg 7. The one page is asked for only strictly under 100 comments: a read that
comes back full cannot prove it saw the whole thread, and asking anyway would cost a third call at
exactly one page.

## The dispatcher has its own GitHub App

The budget that ran out above was one budget for two jobs. GitHub gives a PAT 5,000 REST calls an
hour and an App installation its own 5,000, but requests an App makes on a user's behalf come off
that user's limit — and a cloud session acts as sydevs-bot through the Claude account's GitHub
connection, so a session cannot use an App. Splitting the two is therefore the only way either side
gets a budget to itself: the dispatcher moves to an App, and the sessions keep sydevs-bot's 5,000.

Each `dispatcher.yml` job mints an installation token when the org variable `SYDEVS_APP_ID` is set,
and uses `SYDEVS_BOT_PAT` when it is not, so the code merges before the App exists and the switch is
a settings change. `secrets` is not a context a step-level `if:` can read, so the private key cannot
gate the step — `continue-on-error` does that job instead, and a key that is missing or bad falls
back to the PAT rather than failing dispatch in all five repos.

Its writes then come from the App, which is why `identity.dispatcherLogins` names every login the
loop writes under and `isBot` tests the set: an item whose status comment, markers or sync PR were
written under the PAT must keep its record under the App.

**The App is trusted as `<slug>[bot]`, and only as that.** REST spells it that way, and no username
can, because `[` is not legal in one. GraphQL spells the same actor `<slug>` — `cheapView`'s PR
authors and `reviewThreads`' comment authors come from there — so those queries select `__typename`
and `restLogin` maps a `Bot` actor to the REST spelling before anything compares it. Trusting the
bare slug instead would have been one config line and a hole: these repos are public, `findRecord`
authenticates the dispatcher's own record by author login alone, and `reconcile` acts on what that
record says. Anyone who registered the username could have posted a comment carrying a forged
`sydevs-status` marker and had the loop fire a privileged session on their own issue — with no push
access, no org membership, nothing but a free account and the name. For the same reason a retried
handler is checked against `dispatch.handlers` before it fires: it comes out of a comment body, so
it is data, not a plan. The check reads that list and not `handlers`, which also keys `$comment` and
the cron-fired `audit-nightly`; `payload.mjs` reads the same list, so a session refuses what the
dispatcher would not fire. `identity.expectedLogin` stays the sessions' login, which is what prose,
`get_me` and `pickFeaturePr` mean, and `docs/routine-setup.md` §0c has the permissions, the setup
and the experiments the switch waits on.

## A member's PR gets the loop

A member's PR (`assignment.respondTo`) got nothing unless mentioned, so their own PRs sat outside
every lane. Now a member's PR is worked from its first push as the bot's is: repairs, the critic once,
then ready, auto-merge and a reviewer request. The reviewer is asked after the automated pass, as on a bot draft, where markReady and the
request wait for a green CI, the critic and its answered threads (or `review.skipWhen`): a human
who is pinged while the critic is still running reads a PR that is about to change. Every ruleset
needs an approval, so a ready PR cannot merge before that human acts. The reviewer is `assignment.reviewer`, or the other member when the reviewer wrote it
(and the owner's own PR is approved by the bot instead: [The owner's PR is approved by the bot](#the-owners-pr-is-approved-by-the-bot)): GitHub
refuses a request to the author (sydevs/SahajAtlasWeb#318). An unresolved thread is the loop's turn
unless the bot spoke last, whoever opened the thread, so an author can leave the loop work on their
own PR. An inline-only
review reaches the bot as its threads, since the review body it would be read from is empty. A
member branch outside `claude/*` is reached through [the relay](#the-relay).
Anyone else's PR answers a mention and nothing more.

## A bot PR opened ready still gets the critic

The critic fired for a bot PR only while it was a draft, because every cloud run opens one. A
session run by hand can open a bot-authored PR ready, and SahajAtlasWeb#442, #444 and #450, adding
3,592, 1,464 and 645 lines, reached the reviewer with no critic at all. Such a PR now gets the
critic as a member's ready PR does. An approval already given ends the debt: a critic thread then
would only hold a PR a person has passed.

## The owner's PR is approved by the bot

Every ruleset needs one approval, and GitHub refuses an author's own. A PR the owner opened from a
local session (as Ardnived, not `sydevs-bot`) had nobody to approve it, so the owner disabled the
auto-merge the dispatcher armed and merged with the admin bypass. That skipped the merge queue, and
on SahajCloud 4 of 16 such merges (#1163, #1172, #1180, #1184, 2026-11-15 to 17) landed before
`Lint, Test & Smoke` finished, and each of those runs then went red: on #1184 because the merge had
torn down the Railway preview its smoke lane was reading.

`mergePolicy.proxyApprove` names the authors whose own PR the bot approves, at the point a bot
draft would be marked ready: CI green, the critic run (or the PR under `review.skipWhen`), its
threads answered. The approval satisfies the ruleset, and the queue tests the PR against the base
it lands on once the owner arms it ([The owner arms their own PR](#the-owner-arms-their-own-pr)).
No reviewer is requested: the approval it would wait for is given.

The approval is pinned to the head it read, and never covers a commit of the bot's own. The loop
pushes fixes onto member PRs (fix-ci, address-review, a relay), sometimes with behaviour nobody
asked for, and the ruleset keeps an approval through later pushes. So when the head is the bot's,
any earlier approval of its own is dismissed (unless the head is a merge of the base:
[A bot commit buries an approval, a conflict merge does not](#a-bot-commit-buries-an-approval-a-conflict-merge-does-not)),
and the PR waits for the author's
`@sydevs-bot approve`, posted after that commit, or their own arming of auto-merge
([The owner's arming vouches for the bot's commits](#the-owners-arming-vouches-for-the-bots-commits)).
A push of the author's own on top vouches for what is under it. The verb from anyone else, or on anyone else's PR, is refused: they approve in
a review.

Who pushed the head is therefore the whole guard, so an answer of *nobody* holds the approval
rather than giving it. `getCommit` resolves `author` to null when the commit's email maps to no
account, and the first cut read that as "not the bot" and approved — the one case the hold exists
for, passed through by the field meant to catch it.

The vouch is measured from the bot's own hold comment for that head, not from the commit's
committer date. A session commits to a relay branch and Actions lands it when the session ends,
up to `dispatch.timeoutsMinutes` later ([The relay](#the-relay)), so the commit's date is older
than the vouch written for the head it replaced, and a date comparison carried that vouch onto
code the author had never seen. The ask is the clock because the ask is what asks for the vouch:
it cannot precede the commit it is about.

## The owner arms their own PR

The first cut of the proxy approval also armed auto-merge, as on a bot PR, so nothing waited on the
owner at all. A ready PR meant "the loop reviews this first", and it was read as "merge this".
sydevs/SahajCloud#1192, one file and six lines, was opened ready from a local session: the critic
skipped it under `review.skipWhen`, CI went green, the bot approved and armed it, and the queue
merged it eleven minutes later, unread. Four more of the owner's PRs merged the same way within
two hours of the rule shipping (SahajCloud#1188, #1189, SahajAtlasWeb#424, SahajAtlasWordpress#88),
and SahajAtlasWeb#318, 97 files, sat approved and armed behind one unresolved thread.

So on a `proxyApprove` author's PR the bot approves and never arms: enabling auto-merge is the
owner's decision to merge, made in GitHub's own UI, and it still goes through the queue rather than
the admin bypass the proxy approval replaced. An arming the bot made there (before this rule, or
by any path that forgets it) is turned off on the PR's first pass, ahead of every other step, and
the owner is told once, in words true whichever of them armed it. Who armed it is read from `auto_merge.enabled_by`, so the owner's own
arming stands, and one GitHub names nobody for is turned off too: it could be the bot's. Status reads Awaiting, "enable auto-merge when you want it merged", from approval
until they do.

## The owner's arming vouches for the bot's commits

sydevs/SahajCloud#1219 (2026-11-19) was armed by its owner at 16:17Z. The critic left three
`consider` findings, address-review adopted them in three commits of the bot's own, and once CI
went green the bot held its approval and asked for `@sydevs-bot approve`. The owner had already
said to merge it. Until then the board read Awaiting "review" while CI ran, though the owner's PR
has no reviewer to wait for: its next move was the machinery's.

Arming auto-merge is the owner's decision to merge, made in GitHub's own UI, and the bot never
arms an owner's PR itself ([The owner arms their own PR](#the-owner-arms-their-own-pr)). So an
arming the author made (`auto_merge.enabled_by`) vouches for whatever head the bot pushes while
it stands, as `approve` would. It does not cover a review that asks for a person: a thread waiting
on the author (`threadsWaiting`) is the normal review process, and the ruleset will not merge
past it either. The hold comment then says the arming is waiting on those threads. Once they are
resolved, the next sweep approves; `proxyApprove` is a move, so `quietSweep` does not swallow it
over an item recorded Awaiting. That wording is posted under its own `commentOnce` key: the two
asks share a head, and an owner who arms *because* the unarmed ask told them to would otherwise
never be told what is still waiting. `vouched` reads either key back, so the clock is unchanged.
The approval the arming earns drops its own "enable auto-merge"
ask: on this path the owner has already done it, and the sentence was the stale half of a message
whose other half still matters.

On the owner's unapproved PR, Status is Pending while CI runs or the approval is owed, and
Awaiting only when the bot holds it for a commit nobody vouched for, or a thread waits on them.
The hold is read before CI, because CI going green does not release it: #1219's board said "the
bot approves once it is green" over the very head the next pass refused to approve. Both come from
`proxyVerdict`, the one word the plan itself acts on — `unread`, `held` or `owed` — rather than
from Status re-deriving two of its three branches. An unread head commit is the third: no pass
approves it, so it is the owner's to clear, not a Pending wait that sits due until the attempt
cap hands it back.

## The branch decides where a session pushes

address-review asked "is this PR mine?" by its author, and opened a stacked PR on any other. On
sydevs/SahajAtlasWeb#318, Ardnived's PR on the bot's own `claude/feat-147-submit-a-class` branch,
that produced #340: 15 commits a session could have pushed straight to #318 (2026-10-27).
#217 had fixed the same question in resolve-conflicts only. A cloud session can push to any
`claude/*` branch, whoever opened the PR, and to nothing else, so the branch is the only fact that
answers it. The dispatcher computes it once, as `flags.push` on every session it fires at a PR:
`direct`, `relay`, or `none` for a fork or a PR the loop only answers. shared-start-run holds the one rule.

## The relay

Member PRs are mostly on their own branches (`fix/*`, `feat/*`, Copilot's `copilot/*`), which a
session cannot push to. Posting a patch in a comment handed the work back to the person, and a
suggested change only covers lines in the diff. Actions' token can write any branch in the repo, so
the session pushes to `claude/relay-<pr>-<sha>` on top of the PR's head and asks for it in a
`sydevs-request`. On the unlock the dispatcher checks the request against the PR as gathered now,
then fast-forwards the PR's branch (never forced), or merges server-side if the member pushed
meanwhile. A conflict, a moved relay ref or a refused write (a commit touching `.github/workflows/`
needs the token's `workflow` scope) is handed back in GitHub's words, and the relay branch is kept.

Landing a relay is idempotent. Until the next session fires, every run on the PR reads the same
request, so two runs can each try to land it: on SahajCloud#1167 a `reconcile` fast-forwarded the
branch and deleted the relay, and the `unlock` 16 seconds later found no relay branch and handed
back work that had already landed. A request whose commit is already the PR's head is therefore
skipped, and a missing or moved relay branch is refused only when the PR's branch does not already
contain the requested commit.

Deleting the relay ref is the last thing `applyRelay` does, so only the run that lands it deletes
it, and a skip deletes nothing. Where an earlier run landed and deleted it, nothing is left. Where a
member fast-forwarded the PR's branch by hand, `claude/relay-<pr>-<sha>` stays. Nothing reads that
ref again, and clearing it would need a cleanup action of its own in `decide` and `apply`, one that
writes no ref on the PR's branch, so the leftover is accepted and recorded instead
(sydevs/claude-workflow#263).

## An approved PR names what holds it

GitHub merges only once every thread is resolved, and an approved PR held by a bot question thread
showed nothing (sydevs/SahajAtlasWeb#328). An unresolved thread whose last word is the bot's now makes
the PR Awaiting, and an approved one gets a comment linking each such thread, once.

## A resolved conflict is not a new question

sydevs/SahajAtlasWeb#328 was approved three times: each conflict resolution ended in an idle unlock,
which labelled the PR `awaiting` and put it back on the reviewer's list. Approvals were never
dismissed. Now an approved PR a session touched derives Pending. Only a hunk the session asks about,
as a question thread, makes it Awaiting.

## A conflict waits for the base to settle

Every merge to a base re-derives the repo's other open PRs (`conflict-scan`), and each conflicted
one got a `resolve-conflicts` session at once. A burst of merges therefore resolved the same branch
once per merge: sydevs/SahajAtlasWeb#466 took five sessions in four days, and the WeMeditateWeb
reorganisation on 2026-11-22 set off 35 in an afternoon, about a fifth of the loop's session time
that week. Each resolution after the first redid work the next merge undid.

So a conflicted PR waits until the base tip has been still `dispatch.conflictQuietMinutes`, read
from the base commit's committer date, which is the merge time under a merge queue. The sweep, the
reconciler or the PR's next event re-derives it after that. A failed read of the base resolves at
once.

The wait never outlasts `dispatch.pendingDueMinutes`, counted from the deferral the guard records
against the head. The Pending due alone cannot bound it: `syncStatus` nulls `pendingSince` on every
pass that derives Awaiting, and that is where a bot PR sits while a thread waits on the reviewer, so
a base moving hourly would have deferred the resolution for good. With the guard's own clock, a base
that never stops moving costs one session per head, as before.

## A bot commit buries an approval, a conflict merge does not

On 2026-11-17 the five rulesets turned on `dismiss_stale_reviews_on_push`. GitHub then dismissed
every approval on each conflict resolution: the merge moves the merge base and changes the diff,
and GitHub has no setting that spares a merge of the base. Approved PRs went back to the reviewer
for a resolution that, by [A resolved conflict is not a new question](#a-resolved-conflict-is-not-a-new-question),
asks nothing. So on 2026-11-20 the setting went off again, and the dispatcher dismisses what it
should have caught, itself.

`buriedApprovals` holds the conditions. The judgements under them: a commit of the bot's own is
code the approver never saw, a merge of the base asks nothing new, a person's commit other than the
approver's neither buries nor vouches as it did before the ruleset change, and anything unread
buries, because a false dismissal costs a review round while a missed one merges code nobody read.
A buried approval is withdrawn ahead of the lock guard, as the disarm is: the queue merges an
approved, armed PR the moment CI goes green, and never waits for a lease.

## Unknown mergeability is not clean

GitHub computes `mergeable` lazily: REST answers null, GraphQL `UNKNOWN`, and both were read as clean,
so an approved PR whose conflict was never computed waited forever. `gather` asks GraphQL when REST
is still null, and past the due an approved PR still `UNKNOWN` gets `resolve-conflicts`.

## A merge is pushed only with work

`address-review` pushed a clean base merge even when it adopted nothing, which re-ran CI and, with a
review requested on push, re-asked for a review nothing had changed. A base merge now opens every
`address-review`, `fix-ci` and continued `implement`, and is pushed only with the work or when it
resolved a conflict.

## A grounding read goes stale inside one lease

Thirteen sessions over four days found the item they held had changed under them. The authors are
awake while the loop works: on sydevs/SahajCloud#1271 a push arrived after nine commits, on
sydevs/SahajCloud#1262 a ticket gained a fourth key after three were built, on
sydevs/WeMeditateWeb#328 the record's `head.sha` was superseded two minutes before `firedAt`.

The ones that noticed were saved by the lock re-check, which returns the whole item and so returns
a fresh body for free. The one that did not, sydevs/SahajAtlasWeb#482, shipped two wrong writes: a
question thread claiming behaviour the author's own commit had already changed, holding the merge,
and a body refresh that dropped the line describing that commit. Its relay marker named a head
fetched 23 minutes earlier.

So the re-check is a re-grounding as well as a lease check. It costs no extra call — the read
already carries the body — and only the comparison was missing. It carries no `head.sha`, though:
`issue_read` answers a PR without one, so the branch half is a `git fetch`, which is no API call
either. The marker's own fields are
specified once, under [the relay](#the-relay), and the rule does not restate them: `sha` is the
head the session pushed, never the one it fetched.

## Read the clock, never estimate it

Three sessions on three days guessed elapsed time from their own step durations and were each about
35 minutes pessimistic. On sydevs/SahajCloud#1243 that cost the most: the review was submitted
believing the streamliner had timed out, it returned three minutes later, and one verified finding
plus four unread ones went with the lock. The reviewer then raised eight comments on that PR, none
of them the critic's. On sydevs/SahajAtlasWeb#467 a ticket was nearly cut for a deadline 35 minutes
away; on sydevs/SahajAtlasWeb#538 a finished review was nearly abandoned.

A lease is wall-clock, and a session has no sense of how long its own tool calls took. Which clock
to read is settled above, under
[a blocked run cannot see that it is blocked](#a-blocked-run-cannot-see-that-it-is-blocked): a wake
event's `current-time` where there is one, the local clock otherwise. This section is only about
reading one at all.

The failure that paid for it was a belief about a **subagent**, not about the lease, so the rule is
about any judgement of elapsed time rather than the deadline alone.

## A repo that publishes no preview has no off-host

`preview-host.mjs` answered `OFF_HOST` for every link in a repo declaring neither `previewUrl` nor
`fixture`, and `review-pr` read that word as a `should-fix` against the author. SahajAtlasWeb and
WeMeditateWeb both set both to null, so the rule fired on every preview link either repo could
post — seven `review-pr` sessions over three days in the window, and seven more the week before.
Each declined to post the manufactured finding and spent its lease deriving why, and none could
fix it: `.claude/workflow.json` is a protected path.

The verdict is a third word rather than a skip in prose, because the computation is the script's.
`hostVerdict`'s first line carries why it reads the input and not the plan.

⚠ **`NO_PREVIEW` says the config names no host, not that the repo ships no preview.** SahajAtlasWeb
and WeMeditateWeb both publish a Cloudflare preview per branch, and neither can spell a
`previewUrl.pattern` for it: that key models a host built from the PR number, and a branch alias is
discovered rather than constructed (see [construct a number, discover a slug](#construct-a-number-discover-a-slug)).
So the off-host check is now inert in the two repos a stranger's PR is most likely to target.

It bought nothing there before, either — with no declared host every link answered `OFF_HOST`,
legitimate ones included, and a check that fires on every input carries no information. The fix
that would restore it is a host list independent of whether a link can be built, which only an
attended run can add. Until then the gap is a friction line, not a finding.

# Retired

Each entry is a failure someone paid for, under a mechanism that no longer exists. It stays so the
lesson is met, not re-learned. The line under each heading says what took its place.

### You cannot push to a human's PR

**Replaced by:** [The branch decides where a session pushes](#the-branch-decides-where-a-session-pushes), and [the relay](#the-relay) for a member's own branch.

The rule keyed on author and answered with a stacked PR into the human's branch. On #318 that branch
was `claude/*` and pushable, and #340 then needed a second review it could not be armed for.

### awaiting has one writer

**Replaced by:** [Status is derived, never read](#status-is-derived-never-read): no label says whose turn it is, so there is no second writer to drift.

`awaiting` drifted because two writers set it; then one writer set it on transitions only, and an item
whose transition was missed (sydevs/WeMeditateWeb#168, approved and labelled nothing) stayed unlisted.

### blocked and awaiting are exclusive

**Replaced by:** [Status is derived, never read](#status-is-derived-never-read): one value per item, so two labels cannot disagree.

sydevs/SahajCloud#780 got `awaiting` and `blocked` two seconds apart from one `issues.opened` plan.

### blocked follows the relationship

**Replaced by:** Status reads the native relationship on every pass, and the [reconciler](#the-reconciler-replaces-the-drift-window) reads it for every open item.

Four tickets had correct relationships and no `blocked` label, so the sweeper, which read the label,
never re-checked them. `is:blocked` in issue search matches a label, not the relationship.

### A park stops the dispatch, not the session

**Replaced by:** [A hold is a date, not a recheck](#a-hold-is-a-date-not-a-recheck): `implement` on a held ticket clears the hold and starts it.

A ticket parked with no label would have been dispatched, so the gate read the date and recorded a
refused `implement` as an approval waiting on a recheck.

### A locked item is never awaiting

**Replaced by:** [Status is derived, never read](#status-is-derived-never-read): a locked item derives Working, whatever row ran.

`opened` and `typed` ran in either order, and seven goals sat in the Awaiting view while the bot
worked on them.

### A roadmap ticket has no status

**Replaced by:** goals get a Status like any item, derived from their own verdict first and their children after ([Status is derived, never read](#status-is-derived-never-read)).

A lane from ticket rules (`Approved` for weeks) misdescribed a goal, so goals carried none and lived
in a Roadmap view. That left a goal awaiting its plan approval invisible on the board's Awaiting view.

### Recheck before awaiting

**Replaced by:** [A hold is a date, not a recheck](#a-hold-is-a-date-not-a-recheck).

A recheck session re-held quietly up to `maxRehold` times. Three re-holds of sydevs/WeMeditateWeb#146
ended in a dead zone after a 503, and every recheck cost a session to confirm a fact a date already held.

### A proposal is reviewed before you read it

**Replaced by:** one author writes every implementation ticket, so a proposal arrives fully
specified and no session revises it on arrival.

`issues.opened` fired `revise` on every bot-filed ticket, because the weakest part was written from
memory. sydevs/claude-workflow#160, filed naming two dangling anchors, was rescoped to seven by the
revision before a human spent a verb on it.

### A Hard ticket that will not fit one run is split

**Replaced by:** one ticket, one PR, built in phases. A split survives only at a reviewability seam.

`split-ticket` filed up to `ceilings.maxChildrenPerSplit` ordered children, each needing its own
verb, PR and review. [A ticket is built in phases, never split](#a-ticket-is-built-in-phases-never-split)
says what that cost.

### Rung 2 competes for the same budget

**Replaced by:** the ladder is gone; every handler is its own session.

Unblocking a PR and starting new work had to share one budget, and a blocked PR often delays
several tickets that depend on it.

### The adversarial review runs last and may starve

**Replaced by:** the critic fires on its own event, so nothing can starve it.

The pre-review rung ran only on budget nothing else claimed, so on a saturated day it did not run
at all.

### Rung 4 writes awaiting when it asks a question

**Replaced by:** `awaiting` has one writer, and it is Actions.

Rung 4 both forbade touching `labels.awaiting` and, twelve lines later, required adding it; the
2026-09-05 journal recorded the clash twice. `state-machine.yml:194` returned early for `sydevs-bot`,
so the loop's own reply re-raised nothing, and a ticket could end needing a human with no signal.

### Selection favours new work and blockers

**Replaced by:** nothing selects work; a human's verb does.

Rung 3 ordered by oldest `updatedAt` until 2026-09-07. One backfill of Type and Priority bumped 22
tickets in a single pass that day, reordering a queue nobody had touched. On 2026-09-07 the reviewer
also kept blockers inside their own `Priority` band, so a `Low` blocker of a `High` ticket stalled it.

### Derive the window from comment timestamps

**Replaced by:** there is no run window; an event carries its own item.

Field writes, label changes and bulk metadata passes all bump `updated_at`. One migration made all
38 open issues look like fresh feedback, on 2026-08-28.

### Blocked always carries a Hold Until

**Replaced by:** a park is the `Hold Until` field, and a blocker is a relationship.

Three journals in a row called a ticket "blocked" after its blocker had already merged.

### Unblocking never restores Implement

**Replaced by:** a recheck session decides whether the block lifted. Only an `implement` given
before the block starts the build afterwards, and only a human gave it.

No MCP tool reads an issue timeline, and the REST field-change event carries no field name or old
value, so the prior `Stage` was stored as `(was: X)` in the `Blocked by:` marker. A restored
`Implement` would have let the loop build a ticket no human had re-read, so it reverted to `Revising`.

### A PR's assignee is a record, never a signal

**Replaced by:** no assignee means anything now.

The state machine assigned the bot to its own PR once, on `opened`. Re-asserting it on `reopened` or
`synchronize` would undo a human's removal — the kill switch — on the next push. Reading it would
make authorship and assignment two answers to one question (`#the-state-machine-is-not-the-loops-job`).

### Mark the PR ready despite unsettled CI

**Replaced by:** Actions marks a PR ready, and only on green.

The reviewer's queue is built from `draft:false`, so a PR left in draft over uncertain CI vanished
from it, and that silence was indistinguishable from a crashed run.

---

### A ticket is built in phases, never split

**Replaced by:** [A feature is built in one session](#a-feature-is-built-in-one-session). One ticket is still one PR, no longer a series of sessions.

Size splits went stale: in the week to 2026-09-27, three of the five children of SahajCloud#664 met
this — #838 found *"three acceptance criteria are obsolete"* after #847 shipped, SahajAtlasWeb#223
went *"stale a second time"*, and WeMeditateWeb#135's revise could not ground its central claim. The
reviewer also judged each child PR against half a feature.

**Amended by [Split at reviewability seams](#split-at-reviewability-seams).** Splitting came back
for one reason only: a seam where each part can be reviewed alone. A split on size is still
retired, and a large implementation ticket is still built in phases on one PR.

### Split at reviewability seams

**Replaced by:** [A goal gets one ticket per repo](#a-goal-gets-one-ticket-per-repo). The repository is the only split.

**This amends [A ticket is built in phases, never split](#a-ticket-is-built-in-phases-never-split).**
It allowed a split only where a reviewer could understand each PR alone — separable parts, or a
general capability the goal then uses — never on size or across tightly coupled work.

**Amended by [Related findings share a ticket](#related-findings-share-a-ticket).** A seam
permits a split. It does not require one.

### Assignment alone is not the implementation gate

**Replaced by:** the gate is a `respondTo` human's verb.

At backfill time, four tickets already had open PRs closing them, and all four would have been
re-implemented had assignment alone been the gate.

### Fetch fields only where a search answered

**Replaced by:** there is no census to fetch fields for.

The census fetched every repo's issues to read `Stage`, at 8 to 29 KB each, measured on 2026-09-07.
Four consecutive runs that day (12:05 to 15:04) stopped at `wipCapPerRepo` with no work to start,
and each paid for all five.

### The state machine is not the loop's job

**Replaced by:** the state machine is deleted; the dispatcher owns every mechanical write.

The loop made event-determined writes up to eight hours late, and could forget them. An actor guard
(`github.actor != 'sydevs-bot'`) skipped the bot's own transitions; an author guard on `issues: opened`
left non-bot tickets with no `Stage` or `awaiting`. `synchronize` after `changes_requested` was
missed at first (sydevs/claude-workflow#42); see `#issue-fields-are-not-searchable` and `#only-the-reviewers-approval-counts`.

### Do not pin the journal

**Replaced by:** the journal is found by a body marker, not by position.

`pinIssue` is GraphQL-only, and a routine session's GraphQL serves only PR-review operations, so the
call could not succeed.

### Correcting an earlier claim

**Replaced by:** the journal is comments, and a comment is never rewritten.

The MCP surface cannot edit a comment but can edit a body, so corrections went into the issue body
while comments stayed as the record of what each run believed at the time.
