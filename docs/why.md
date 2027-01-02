# Why each rule exists

The skills and the code state the rules. This file holds the reasons that are not obvious from a rule: a
decision someone made, something surprising about GitHub or Claude Code, or a failure nobody would guess.

**Read an entry when a rule seems not to fit the case in front of you.** If an entry and its rule disagree,
the rule wins, and the entry is the bug.

**Add an entry only for one of those three reasons**, in 60 words or fewer, 90 for a decision. A rule that
explains itself needs none. Cite it as `(why: docs/why.md#anchor)`, and never rename a heading: the anchor is
what rules point at. When a rule goes, delete its entry.

# The runs

## The routine prompt is not the specification

The two scheduled routine prompts are set through an API, so no PR can review or diff them. Their copies of the skill's rules went stale twice, and the run followed the stale copy with no error. Precedence must live in the skill, where a run can read it.

## Report anomalies, do not explain them

Four runs explained an unmeasured premise: a permission refusal read as absence, an MCP readback read as a failed write, and a time gap read as clock skew. Each theory was coherent, wrong, and journalled as fact. A harness theory cited as evidence for a code change puts a wrong premise into `main`.

## A blocked run cannot see that it is blocked

An approval prompt in an unattended run does not fail. It waits, and the run resumes with no memory of the gap. One run lost about 75 minutes this way against Claude Code's Protected Paths guard, and six runs burned full leases on an `.npmrc` write. No routine token can read session status, so the sweep charges a stall as `timed out`, and prevention is the only defence (claude-workflow#268 closed unbuilt).

## CI truth lives in check runs

`get_status` returns commit statuses, and GitHub Actions reports check runs, which it cannot see. On SahajCloud#672 it showed Railway's deploy as green for seventeen minutes while tests still ran, so a rung-1 run would have merged untested code.

## Never subscribe to PR activity

Opening a PR auto-subscribes the session, and sessions stay `active` for a day after they finish. So a run can wake without ever having subscribed. The released lock is the backstop, and unsubscribing on the way out only bounds the wakes.

## respondTo is an allowlist

"The author is not me" is a blocklist that fails open on every author the loop has not met. Of the 200 latest issue comments, 93 came from the preview-URL bot, which would have become the largest source of work. So `assignment.respondTo` names the logins whose comments count.

## Issue fields are not searchable

The `field.<name>:<value>` qualifier works in the web UI, but through the REST search endpoint it is accepted without error and matches nothing. Even its negation returned 0. So worklist queries use only indexed qualifiers, and field values are read afterwards from each issue's `issue_field_values`.

## A run with nobody to ask files the finding

Nine sessions read a product guide's "ask before you create an issue" as forbidding an unattended ticket, and hid real defects in unrelated PR bodies. Rejected: PR body only, which loses every merged finding, and one standing ticket per repo, which adds a query exclusion. So findings go to the owning PR, a small ticketless PR, or a ticket (SahajCloud#949).

## Sessions linger

`persist_session: false` controls whether the next fire reuses a session, not whether this one ends. Lingering is platform behaviour, not a fault to work around.

## Reviews are COMMENT-only

GitHub rejects `APPROVE` and `REQUEST_CHANGES` on your own PR, and the loop authors the PRs it reviews. An approving bot review could also be read as merge authority, which belongs to the reviewer alone.

## A rebutted critic thread is resolved

The ruleset merges only with every thread resolved. A critic thread that `address-review` rebutted with evidence stays open only for a question the reviewer must answer. A human's thread is still theirs to resolve.

## The builder keeps the floor, the critic keeps the profile

The reviewer profile records them deleting protections nobody had measured, and never asking for more tests. So the builder keeps Ponytail's floor of validation, data-loss, security and accessibility, and the critic never raises a test, scale or speed point.

## A fresh streamliner justifies every new piece

In a month the reviewer wrote about fifty comments asking new code to justify itself, after the critic had cleared most of those files. So a subagent that never sees the builder's prose justifies each new piece from the code, the ticket and the profile, or returns a concrete sketch (SahajAtlasWeb#450).

## A fresh reader hunts edge cases

The streamliner asks whether a piece should exist, never whether a case inside one should, so guards and fallbacks for inputs nothing sends kept shipping. On 2026-12-23 the owner asked both sides to look for edge cases a redesign or an accepted difference would remove. The builder's run sees only the choices the person settled. The critic's run sees none, because a reader without the builder's reasons judges the design itself.

## The hunter's brief stays short

On five PRs the owner re-read over 2026-12-31 and 2027-01-01, the critic had raised 3 of their 26 proposals, while their own sessions ran on a three-sentence prompt. Replayed on six PRs and scored blind against their 31 proposals, that prompt found 16 to 21, and two hunters on a thousand-word brief 23 between them. The same prompt told to start from the guards found 24 to 26 alone over three runs, at half the cost, and a second hunter beside it added one at most. On two PRs kept aside it found 11 to 14 of 16, against 10 for the two long hunters. Asking the hunter to label each finding cut it to 14 and 16, so the critic gives the kinds. A fresh judge of the findings kept the same 17 as the critic, so there is none.

## The model moves the hunter more than its brief

The owner's prompt found 15 of 31 on Opus 5, 14 on Opus 5.5 and 21 on Opus 5.6, one run each. The loop's commits were signed Opus 5 that week, and the `opus` alias still meant 5.5 in the CLI. So the routine names its version, and a skill never picks one by alias: a subagent takes its session's model, unless `CLAUDE_CODE_SUBAGENT_MODEL` in that person's settings says another.

## A bug is fixed, a trade-off is asked

On 2027-01-01 the owner split the hunter's behaviour changes in two. One that contradicts a written rule has one right answer, so asking only delays it. Any other is theirs to choose, with no cap on how many a PR asks, and nothing is built until they answer. So the critic never settles one by agreeing. The quoted rule keeps a preference from passing as a bug.

## The critic starts before CI is green

The critic waited for green CI. Across 253 PRs merged 2026-11-25 to 12-23, 42 were red before it, and the CI fixes it waited for were a median of about ten lines of budgets, fixtures and pins, while a red CI moved the critic from 17 to 100 minutes after the PR opened (medians). So the critic reads beside CI. Red CI already there is repaired first, because its push restarts CI and the critic then reads during that run. Ready still waits for green CI and answered threads.

## address-review repairs red CI

With the critic reading beside CI, a PR is often red with threads owed. address-review pushing onto red CI spends a CI run that fails again, then fix-ci needs a second session and a second run. So when fix-ci would fire, address-review takes the repair in the same run, and the repair still counts toward `ceilings.ciFixIterations`. Only a fix-ci session stands down on a head, so a repair address-review could not make gets one fix-ci pass on the same head, which then stands down as usual.

## A refactor where the diff works is in scope

The reviewer keeps choosing "in this PR" over a follow-up ticket (SahajCloud#1102), and on 2026-11-20 asked the loop to favour refactoring over small PRs. So a refactor of the touched code, its callers or its siblings is in scope, and unrelated code is still scope creep.

## The critic gives a second opinion on each question

A builder recommends what it already built. The reviewer chose another option than the bot's default about 30 times to 24, usually the one with less code (SahajCloud#1017). So the critic picks on its own, agreement settles the thread, and only a disagreement waits on a person.

# Shipping a pull request

## finalize-pr is the one model-invocable pipeline

With `disable-model-invocation`, a session asked to raise a PR hand-rolled `gh pr create` and skipped simplify, the reviews and the docs sync. SahajCloud#1238 shipped that way with no `## Preview` links. So `finalize-pr` alone drops the flag, and pre-flight exits when nobody asked.

## simplify fans out

`/simplify` edits the working tree, and its fixes can land minutes after dispatch. A second writer in the same files makes a patch fail or a file read back unexpectedly, and the first suspicion is always a corrupted edit.

## The reviews run while simplify does

`/simplify` alone edits, so the other reviews can read while it works. Each skill still runs in the main session, because a subagent cannot start agents of its own. `/security-review` reads the worktree, so it runs once, after the `/simplify` commit.

## Generated files stay out of review

Five SahajCloud PRs each carried a ~29,600-line migration snapshot, and in #1216 it sat beside 91 lines of real change. The skip is opt-in on each `generatedFiles` entry, because that list also names files that need review, such as `pnpm-lock.yaml`, `vendor/` and migration `.ts`. A path the security trigger matches is never skipped.

## A clean review report must carry its evidence

An empty result looks like no failure. One reviewer returned "no correctness bugs" after a single tool call over a ~2,800-line diff, and a manual re-read found a relationship's stored order silently dropped.

## A critic installs what it must read

Gather step 4 forbids a checkout, and eight sessions read that as forbidding an install, so they left findings unverified. The install goes in the default-branch checkout, so the critic runs no code the PR wrote. A finding that needs the branch's own tree built stays out of reach.

## Documentation lives outside .claude/

Writes under `.claude/` hit Claude Code's Protected Paths guard, which needs interactive approval and runs before `permissions.allow`. `.claude/worktrees` is exempt, and the guard also covers `.npmrc` and `.gitconfig`. So the guides are `AGENTS.md` files with a `CLAUDE.md` symlink beside them.

## Contract surfaces are mandatory

`docs/embedding.md` and `CHANGELOG.md` are the only documents an embedding site reads. The SahajAtlasWeb README once told hosts to load a filename the build never emitted.

## Docs say what the code cannot

Docs sync only ever added prose, so each restated fact became one more place a change must reach. A stale doc misleads where a missing one costs a file read. Only an intent, which changes when the purpose does, earns prose.

## Link the branch alias, never a commit alias

A commit alias pins to its SHA, so every later push leaves it stale, and #181 carried links three pushes stale. The alias is discovered, never constructed, because the slug rule is Cloudflare's: its documented 28-character cut does not apply to Workers aliases (52 of 52 recent WeMeditateWeb branches, 2026-12-27), so a host built from it answered 404 for every longer branch.

## Construct a number, discover a slug

A pull request number cannot collide, so Railway's preview host is constructed from it. A branch slug follows a rule Cloudflare owns, so Cloudflare's alias is discovered. A discovery read that has not landed leaves a "preview pending" that is never revisited.

## A preview link is whatever its poster wrote

`review-pr` fires on a stranger's PR, and its body can name any host. A link that is not built from `fixture.link` or `previewUrl.pattern`, and is not a preview on our own Cloudflare account, may be built to mislead, so an off-host link is a finding.

## A preview loads a fixture committed in the diff

SahajCloud#874 linked three admin pages for eighteen phases, and no one opened them. The preview database held one row, so the page the PR was about was unreachable. A disclosure line saying the preview was unseeded read as compliance on 13 of 40 PRs. So every preview loads a fixture committed under `src/fixture/` with pinned ids, and a repo with no `fixture` block keeps plain links (SahajCloud#1078).

## A routine cannot reach the GitHub API

The proxy once blocked `gh` and `curl` by path whatever the credential, and decided on 2026-09-02 against a self-hosted relay. Re-measured on 2026-11-08, `gh` works. A script still never fetches, because it passes on a laptop and fails silently in a routine. The saved search fallback is projected, because the bare command returned 195,787 bytes where `--jq .total_count` returned 2.

## GitHub is `gh api` REST

Since 2026-11-30 routine sessions have no `mcp__github__*`. From then to 2026-12-01, 78 of 79 runs used `gh api` and logged the breach, while the runs that kept the old rule did nothing and held their locks to the deadline. The proxy scopes `gh api` to the session's repositories.

The skills still named MCP calls for another month, beside a rule to translate each into REST. Runs re-derived the translation and got it wrong. The review-thread resolve alone cost 16 friction bullets on 5 days (claude-workflow#396), and runs guessed the issue-field write as a `PATCH` that does nothing. Local sessions meanwhile reached GitHub through the remote Copilot MCP endpoint, which dropped its connection often enough to break sessions. So every skill names the `gh api` REST call itself, the one client that works in both places, and the workspace root's `.mcp.json` configures no GitHub MCP server.

REST, not GraphQL or `gh pr`/`gh issue`, because the proxy refuses both. Review-thread state is the one call with no shared path. `pulls/<n>/ccr/review_threads` and `ccr/comments/<id>/resolve` exist only behind the proxy and 404 against api.github.com. A local session uses GraphQL for it.

## A body is read to disk before it is edited

Neither `update_pull_request` nor `issue_write` takes a patch, and no MCP read puts a body in a file. Runs avoided a 20 KB retype and left known-stale bodies on PRs. So the body is read with `gh api`, edited on disk, written back from the file with `-F body=@`, and the readback diffed. The server rewrites the trailing attribution block, and that is not corruption.

## A routine cannot send SMTP

A routine reaches the network only through an HTTPS proxy, so SMTP to Mailpit's Railway TCP proxy times out whatever the credentials (SahajCloud#807). The preview scripts post to Mailpit's HTTP send API instead.

## Draft is the PR's baton

Pull requests have no fields, so a draft means the loop's turn and ready means a person's turn. It used to depend on the author, and the same flag meant "working" on one PR and "ignored" on the next. The loop never writes an assignee, so a human can delegate a PR to the bot by assigning it.

## A PR question is a thread on the line

A decision in a PR body is read once, above the diff, and nothing makes anyone answer it. A review thread on the line sits inside the diff, blocks the merge while unresolved, and routes to `address-review`. Each question's root carries `review.questionMarker`, because GitHub refuses `REQUEST_CHANGES` from a PR's own author.

## The board is a lens

Routines cannot reach Projects v2, as probed on 2026-09-03. The dispatcher derives `Status` after every plan, and no session reads or writes the board. A run that read it would hit the search lag.

## Budgets, not adjectives

A rule of "fifteen lines outside a `<details>`" left 51% of all bot comment bytes beyond its reach. So `budget.mjs` counts the whole artifact, `<details>` included, and no clause permits an explained overage.

## The marker check belongs in the script

A prose rule to append `identity.commentMarker` did not stop SahajAtlasWeb#233 from shipping a review with no attribution. `--fit --kind comment` also printed `OK` on a comment with no marker, and two runs posted unmarked on it (SahajCloud#1127, #1135, 2026-11-12). So `budget.mjs` checks marker presence, by default, before it cuts.

## Ground from the body, never the thread

Reading a ticket's whole thread cost about 27,000 characters to learn what a 4,854-character body held, and a single `get_comments` call on one day's journal returned 97,279 characters and broke the run. When the body lacks what a run needs, the body is the bug. No run calls `get_comments` on a journal issue, except `nightly-improve-loop`, weekly.

## Lint measures style, not content

`ste-lint.py` scored a rewrite of the `journal` skill as a clear improvement while it silently dropped the rule "Never read the board back". `rule-delta.mjs` diffs the imperatives and named the loss in one line. It is a tripwire, not a proof: a plain-prose rule is invisible to it, and `Never X` weakened to `Avoid X` passes.

## Search lags the review that feeds it

On SahajCloud#679 an approved PR returned zero results from a `review:approved` search 27 minutes after the approval, while `pulls/<n>/reviews` showed it. Search is a derived index and can lag, and an empty result reads as "nothing qualifies". Read `pulls/<n>/reviews` authoritatively before anything irreversible depends on `review:`, `-reviewed-by:` or `commenter:`.

## Only the reviewer's approval counts

The first derivation of approval counted every login except the bot's own. Four of the repos are public, so one drive-by `APPROVED` from any account would have passed the merge gate where a merge is the deploy. A derivation that replaces a GitHub field must stay narrower than it, so `assignment.reviewer` defines who may approve.

## A review list arrives one page at a time

A review list returns 30 without `per_page`, and one inline reply is one `COMMENTED` review. SahajCloud#714 had 60, so the loop read a stale `CHANGES_REQUESTED` and declined an approved PR three runs running. The same happened with check runs on SahajAtlasWeb#562 (139 runs, required ones on page 2). Truncation drops the newest rows, so every reader pages a list to its end: a session with `--paginate`, the dispatcher with Octokit's `paginate`.

## A conflicted PR schedules zero CI runs

A conflicted PR has no computable merge commit, so GitHub silently schedules no workflow runs for it. An empty checks list is not proof of a conflict, since a truncated read looks the same. Read `mergeable` before believing the reason.

## Every revision starts from the current base

`address-review` was once forbidden to merge the base, so on SahajCloud#912 a session could not import code merged an hour earlier and asked a human to click Update branch. The ban came from three conflict essays in 25 minutes on SahajCloud#769, which cost money for the essays, not the merges. Now every run merges the base first, and a clean merge earns one line.

## A test fixture defines the world the test lives in

A fixture declared `Managers.roles` at the top level, while the real collection nests it in a `tabs` field. The fix was inert on the branch while lint, typecheck and 1,527 unit tests passed, and only two integration assertions caught it. A wrong fixture defines the world every assertion in the file runs against, so write a one-line pre-mortem before the fixture.

## A script here never fetches

Four scripts once called `gh`, passed every local test, could not run in a routine, and were abandoned within a day. Keeping them meant two implementations of every rule, which is what made the merge gate unsafe: two readings of "green" with no single home. The run gathers and the script decides, and a script earns its place only when its input is small and its logic subtle.

# The plugin itself

## An installed plugin does not track main

`/plugin install` records a `gitCommitSha` and unpacks into a cache keyed by `version`, and neither is revisited. While `version` read `0.1.0`, a session on 2026-09-04 loaded a `file-ticket` skill 53 commits behind and filed a ticket with no Type or Priority. Bumping the manifest is a required part of any skill change.

## Cleanup touches only its own session

A maintainer runs several sessions at once, so a sweep of "every Ladle" or "every clean worktree" kills a neighbour's work. The first version decided ownership from transcripts and fed itself, until every cleanup refused its own work. Now a hook stamps worktrees and branches at creation, in git itself, and cleanup acts only on what is stamped as its own. A database goes only with its worktree, through `dev-server.sh teardown`, because nothing proves which checkout made a stray one.

## A missed version declaration passes CI

`nightly-release` listed three of the five places SahajAtlasWordpress declares its version. `SAHAJ_ATLAS_VERSION` is the `$ver` on every enqueued asset, so a missed bump runs new PHP against the previous release's cached CSS and JS, and `release.yml` checks only the plugin header, so the build stays green. Grep for the old version, because a list of declarations goes stale.

## Merging a version bump is the release

A cloud session pushes `claude/*` refs only, and no MCP tool creates a tag, so the v0.2.0 bump sat untagged a week while 13 sites stayed on 0.1.0 (SahajAtlasWordpress#31). So `release.yml` runs on every push to `main` and tags, builds and publishes when the header names an unreleased version. It stays one job, because a tag pushed with `GITHUB_TOKEN` starts no other workflow.

## Actions observes, classifies, locks, and fires

The polling loop paid the same census on every fire, including four runs that started nothing because three PRs awaited one Approve click. Routine GitHub triggers see only `pull_request`, `issues` and `release`, never a comment, review or check, and carry no author filter. So the dispatcher is a GitHub Actions workflow that classifies each event with no tokens, locks, and fires one routine.

## GitHub owns the merge

The dispatcher's own merge verdict failed three ways: a stranger's `APPROVED` would have passed, it read 30 of 60 reviews, and "green" lived in two places. Each was a bug in re-deriving what GitHub's ruleset already computes. So the dispatcher only arms auto-merge at mark-ready, the first moment GitHub permits it, and the ruleset decides. Arming no longer skips an approval for `claude-workflow` (2026-11-17).

## finalize-pr pushes, then shows

finalize-pr once showed a visible change and asked before its reviews, then asked again about open decisions after the security review, so a person who had typed the verb to push waited through two stops while the loop waited on the push. On 2026-12-23 the owner made running it the signal to push: a visible change is shown after the push, and the one question before it is the edge-case and open-decision round, because its answers reshape what the critic reads.

## The app has the commands, not the loop

WeMeditateApp kept its own commands, so anyone working on both the app and the web repos had two ways of working to learn (#383). On 2026-12-23 the owner brought the app into the local commands only. The loop would also need the dispatcher, CI rules, branch rules and a cloud Flutter setup, on a private repository. So a repo missing from `repos` opens its PR ready, because no dispatcher would ever mark a draft ready, and a person reviews and merges it. The app has no page to link, so its `show` value names its own Simulator and Widgetbook commands, instead of teaching `dev-server.sh` a second kind of server. None of its 17 commands is replaced. The owner also dropped the app guides' "never commit without asking" rule, which would have overruled *How it ships* there.

## Push and end

`finalize-pr` once polled CI for up to twenty rounds, and one run started five overlapping waiters and called `get_check_runs` eight times while holding the lock. CI completion is an event the dispatcher already acts on, so a session pushes and ends. There is no exception: a failed preview deploy goes to `fix-ci`, never to a session's wait.

## The payload is a pointer

The `/fire` endpoint wraps whatever the caller sends in a block the session is told not to obey, and the bearer token could leak and fire any text. So the dispatch record carries only pointers, `payload.mjs` refuses anything else, and the session re-reads every fact from GitHub.

## One routine per repo, one prompt

The first event-driven design had thirteen routines, one per handler, but nothing that differed needed one: the handler is a record field and `handlers.<handler>.skill` names the skill. A routine fixes which repos it clones, so there is one per repo and one prompt in `docs/routine-setup.md`. The cost is one model and tool grant per repo, so a short `loop-write-ticket` answer runs on Opus.

## A mechanical handler runs on a lighter model

From 2026-11-22 to 25, `resolve-conflicts` and `fix-ci` were 86 of 214 sessions, and the routines account's usage limit had become the loop's throttle. Both are bounded jobs that hand back what they cannot settle, so a weaker model costs a hand-back, never a guess. A lane with no routine id falls back to the repo's routine, and removing the secret is the rollback.

## The critic skips small PRs

On 2026-11-25 the `review.skipWhen` threshold went from 2 files and 40 lines to 3 and 100, while the routines account kept hitting its limit. Only two of the 45 PRs read in the prior four days fall under it. A threshold of 4 files and 120 lines was rejected, because it would skip the critic on SahajCloud#1216, a 91-line migration that must stay reviewed. `@sydevs-bot review` forces a review at any size.

## There is no WIP cap

Under event dispatch nothing starts without a human verb, so whoever types `@sydevs-bot implement` is the throttle, and a queue would add an "approved but waiting" state for a decision already taken. A drag to `Approved` is still not a verb. Visibility replaces the cap: the journal tallies dispatches and the weekly reflect reports usage, as feedback and never a limit.

## A resolved thread fires no workflow

`pull_request_review_thread` is a webhook event, not an Actions trigger, and naming it under `on:` makes GitHub reject the whole workflow file, so every event in that repo stops being handled. Resolving the last thread changes the merge verdict and nothing else, so the sweeper re-derives open bot PRs every 30 minutes. The cost is up to half an hour of latency.

## The board is a lens, so it may fail alone

`projectV2(number: 2)` returns `null` with no GraphQL error when the token cannot see the org project, and the first live dispatch threw on it before the fire ran. The board is a lens over state the status comment already carries, so a failed board write never stops a dispatch. The run fires and one `board-unreachable` anomaly is journaled.

## A converted blocker line is deleted

The dispatcher once left a `Blocked by:` line after making the relationship, so a blocker a reviewer cleared by hand was re-created on the next unrelated edit (SahajAtlasWeb#266). So the line is write-only: the pass that makes the relationship deletes it, and a line whose POST failed stays for the next edit.

## A date belongs in a date field

`Re-check: 2026-10-01` in the notes was parsed by regex, a shape copied from `Blocked by:`, which must be prose because no session tool writes a native relationship. `Hold Until` is an org issue field a session can write with `issue_write`, so it cannot be malformed, and it sorts on the board. `Re-check:` is still read for tickets written before 2026-09-09.

## Our own check runs are not CI

GitHub names a matrix leg `dispatch / act (sydevs, SahajCloud, …)`, so `ci.ignoreCheckNames` never matched it by equality. The dispatcher read its own cancelled jobs as red CI and fired `fix-ci` five times on SahajCloud#742, whose only real check passed. Anything the dispatcher does on a PR becomes input it reads, so every filter must match what GitHub actually emits.

## A stacked PR is never armed

The loop does not stack: a PR based on another PR's branch has no ruleset behind it, and the parent's squash retargets it with the parent's commits back in its diff. SahajAtlasWeb#340 was the only one in 100 PRs, and was merged back into #318. GitHub refused to arm it only because it was clean. With checks pending it arms and merges unreviewed, so a stacked PR is never armed.

## A write we cannot make is handed over, not thrown

`markPullRequestReadyForReview` came back `FORBIDDEN` on SahajCloud#744, and the job died, so the steps after it never ran. A permission we do not hold is not a bug, so the plan finishes, the item gets `awaiting`, and one comment names the step. A GraphQL `UNPROCESSABLE` and a REST 422 are invalid input, which is a bug and must still throw, so other refusals are recognised by GitHub's words, never by type.

## Quote the refusal, do not name a cause

The hand-over comment blamed the dispatch token, but three failed merges were the branch ruleset saying no. A missing scope and a branch rule both answer 403, and only GitHub's sentence tells them apart. A guessed cause sends the reader to the wrong fix, so the comment quotes 220 characters of what GitHub said and names the step.

## A review comment is feedback, whatever its association

GitHub stamps a review comment `CONTRIBUTOR` for the same login it stamps `MEMBER` on issue comments, and a review with inline comments emits five events in one second in one concurrency group, so three were cancelled. A `CHANGES_REQUESTED` review on SahajAtlasWeb#212 dispatched nothing for eleven minutes. Review comments now re-derive through `evaluatePr`, so any surviving leg reads whole state.

## A routine clone is not a developer's checkout

A fresh clone ships no `node_modules`, and 37 sessions in one week paid for it with workarounds such as `npm pack` and `unpkg`. `/security-review` needs `origin/HEAD`, which a clone lacks (fixed by `git remote set-head origin main`), and a stale `origin/<default-branch>` made one critic read 83 files for a 3-file diff. So step 6 fetches first, and `FETCH_HEAD` is no recipe.

## The self-review runs at medium

Every PR over `review.skipWhen` is reviewed twice, by the author's `/code-review` and by the critic. The routines account kept hitting its limit in 2026-11, so the self-review dropped to `medium`, giving up lower-confidence findings the critic repeats or drops. A `TINY` diff keeps `high`, because the critic is skipped there and step 2 is the only reader.

## A skill can name a plugin no routine has

`finalize-pr` step 2 named `/pr-review-toolkit:review-pr all` as its whole review pass for three weeks, but `ListPlugins` returns nothing in a routine. Fourteen sessions in one week each substituted other review skills unprompted. So the step names both options and says to check which exists.

## A comment block has a line cap

On 2026-12-12 comments were 28% to 33% of non-test TypeScript lines in the three web repos, and an agent that opens a file reads all of them. The owner set `review.commentLines` at 4 lines of prose per block and 8 for a file header or an export's doc. `comment-lint.mjs` enforces it in the check `finalize-pr` already runs, so no repo needs its own lint rule.

## The ladder is ported, not installed

Until 2026-10-31 only `review-pr` read the profile, so builders built bloat that the critic then reviewed out, and SahajAtlasWeb#243 and #247 passed clean while the reviewer still asked why the diff needed so many helpers. Installing the plugin reaches no routine, because a cloud session loads no plugin from any settings file. So the prompt is ported, trimmed to the rungs and the floor.

## A contract sync is a PR, not a ticket

A consumer's copy of a producer's file has one correct content, the producer's on `main`. A ticket for a stale copy waited on a review, an `implement` verb and a session to run one command. So `contractSync` in `loop-config.json` makes the dispatcher run the consumer's command on `main` and open one bot PR when a merged producer PR touches a source. A goal's consumer PR takes the re-sync as a commit.

## A contract flows from whichever repo owns the file

`contractSync` named one `producer`, so a copy could only flow outward. SahajAtlasWeb#558 moved each site's translation schema into the site, because the code that reads a key knows whether it is still used, and SahajCloud must now receive a copy. So every source names its own repo and the `producer` key is gone. A repo never syncs from itself, and a `generated` entry is separate from `paths`, which `kindOf` refuses.

## A verified contract sync is approved by Actions

A contract sync has one correct content, yet each one waited on the owner because the ruleset needs an approval and nothing could give it. The PAT is sydevs-bot, the PR's author, whose approval GitHub refuses, and the producer's `GITHUB_TOKEN` cannot approve in the consumer. So a job in the consumer's own event approves, only when the sync vouched for the head with a status from sydevs-bot, and a head the sync did not write has the approval dismissed.

## A rebuilt file is not an unattended merge

SahajCloud's sync rebuilds types from schemas it receives, and the gate checks paths, never content. A schema description carrying `*/` would land a statement in a generated file nobody read. So a re-sync that rebuilt a generated file gets the critic and a human approval, and only a copy-only one skips both.

## A translation key is approved by Actions

SahajCloud#1273 added two atlas strings across eleven files and paid for a critic, a review pass and two 11-minute CI runs, though a key that did not exist cannot break a reader. So a PR is approved by Actions only when its contents are add-only, decided from contents and not paths, since a path check would pass a renamed key. The generated file is matched line by line, so a comment delimiter is allowed only alone on its line. A renamed or removed key still gets a person.

## A schema sync is translated as it opens

Since SahajCloud#1377 machine translations are committed files, and CI fails any whose English has moved, so every schema sync that adds or rewords a key arrives red. The dispatcher fires `translate` on the sync's own head before CI, rather than waiting 11 minutes for a `fix-ci` pass to read a log. The owner decided on 2026-12-08 that a machine re-translation that comes with an English change is still translation-only, so it needs no approval from them.

## English flows back to the repo that declares it

An editor's English override in SahajCloud's admin wins at once, but machine translation and the declaring site read the schema's `default`, so the two drift apart for good. Reading the normal API cannot tell an override from a default, so the weekly sync reads with `?merge=false`. A person reviews each PR, because an override can be older than a default a developer has since reworded.

## A weekly chore takes no audit's night

The English sync needed a weekly slot, and taking a night from an audit would have dropped a whole family's rotation. So a chore runs before that night's audit, whichever it is. The proposal ceiling does not cap it, because a chore opens upkeep PRs, not proposals (owner decision, 2026-12-08).

## A docs-only bot PR is approved by Actions

Of 40 merged bot PRs per repo sampled 2026-12-09, 13 changed only markdown and each waited on the owner. So Actions approves docs-only bot PRs from paths alone, but the critic still runs, since a doc can be wrong. In claude-workflow only `docs/why.md` and the README count, because there skills, guides and rule files are the product and a merge is the deploy.

## The lease is a ref, not a label

A label was taken too late to be a mutex, so two passes both saw `locked: false` and both fired. No concurrency group can serialize cross-repo work, because a group is scoped to the calling repo. `POST /repos/:owner/:repo/git/refs` is a compare-and-swap that returns 422 when the ref exists, so `refs/sydevs-lease/<number>` is the lease, and an orphaned one is a permanent lock.

## A session past its deadline owns nothing

The sweeper's timeout removes the lock and re-fires the handler, but a lingering session may still be running. The old session found the label, pushed onto attempt 2's branch, and stripped attempt 2's lock. A label cannot say whose it is and the record's deadline can, so a session past its deadline neither pushes nor unlocks.

## One target per item

A concurrency group runs one leg, pends one, and lets a newer pending cancel the older. The sweeper once produced three targets for one blocked draft bot PR, so the middle one was silently dropped. So `resolve` emits one target per `repo#number` carrying every reason.

## A fix-ci fire is keyed to its head

A red run emits several `workflow_run`, `check_suite` and `status` events per push, each its own `act` run. Each re-derived the same `fix-ci` plan, so SahajCloud#861 got three serial sessions and the iteration ceiling was spent. Now a session that already ran against this head sha, whatever its outcome, means no second fire, and a new sha asks again.

## A stood-down address-review is not asked again

SahajCloud#1386 spent three `address-review` sessions on one head, because its critic threads could not be answered while the owner had paused the PR, and each stand-down's unlock fired the next. The gate skips a thread no newer than the bot's last word, and a push does not reopen it. That is deliberate: a red check is a fact about a commit, but a thread nobody can answer is a fact about the conversation. Only a person's word reopens it: a mention, a review body or a reply in the thread.

## A queue failure is a CI failure

SahajCloud#959 entered the merge queue about 60 times and failed typecheck each time, because another PR had merged an importer of an export it removed. A queue run tests a temporary `gh-readonly-queue/...` commit no PR points at, so the failed run was dropped and the sweeper re-armed auto-merge into the same failure. Now the branch name maps a queue failure to its PR. Only a `merge_group` workflow run counts, since on SahajAtlasWeb#489 another app's check suite failed while the queue's run succeeded, and a `fix-ci` session was spent on nothing.

## The journal tally needs a writer that cannot stop

On 2026-09-28 the journal reported 22 dispatches against 37 actual, because the tally had one caller, an unguarded scheduled job, and nothing revisited a day after it passed. Scheduled workflows also run only a fraction of the time and hours late, so no tick is guaranteed near midnight. So each step is guarded, a failure posts an anomaly, and every tick re-counts yesterday as well as today.

## Subscribe only to what resolves

The dispatcher removes `awaiting`, `stuck` and `proposal` with a token whose events trigger workflows, so nearly every dispatch paid for a second, empty run from `unlabeled`. The callers' job-level `if:` is evaluated before any runner starts, so it filters those for free. A caller cannot read `loop-config.json`, so the lock's name is literal there, and `labels.lock` changes with the five callers together.

# Roadmap, tickets and audits

## The roadmap tier

When this tier was designed, 25 of 59 open issues had an `## Open questions` section, most waiting on a human, and a technical reader could not build them until someone decided. A product reader could not decide through file paths. So a Roadmap ticket is plain-language with every decision as options, an implementation ticket has no open questions, and bugs and small tickets skip the roadmap.

## A stranger's marker is text

The project went public with a "Suggest a goal" form, and until then every issue body came from a member or the bot. A stranger's `Blocked by:` or `Re-check:` line would be a write nobody chose, such as a relationship to a SahajCloud issue or a paid recheck session. So on `issues.opened` by a non-member the dispatcher converts no marker, and on `issues.edited` the editor decides.

## A private member is not a stranger

GitHub computes `author_association` for whoever asks, and a member with private membership is `CONTRIBUTOR` to a reader that cannot see org members, as the dispatcher's App since 2026-11-23. Nine tickets with `Blocked by:` lines were silently ignored, and on 2026-12-14 three `implement` sessions fired at tickets whose blockers were open. So `byOutsider` reads the people on `assignment.respondTo` first and the association only for everyone else.

## A dispatcher-owned marker is qualified by its author

A marker in a comment needs no association, so anyone could pre-post `<!-- sydevs-dispatcher: blocked -->` to silence that advisory, or start a comment with the record marker to seed a fake dispatch record. Strangers could also inflate the journal tally the improve loop reads as usage evidence. So every reader of a dispatcher-owned marker requires the author to be `identity.expectedLogin`. Comments from a former login are no longer recognised, so each advisory re-posts once, which was chosen over a reconciliation path (sydevs/claude-workflow#205).

## An outsider feeds, a member fires

Opened to the public, a new goal reviewed on arrival would let anyone spend an Opus session by filing an issue, and a stranger's text inside a session with write access is a prompt-injection surface. Ignoring strangers would lose the suggester's answers, often a review's best evidence. So the goal's author is the one non-member whose comments count, as input only, and a non-member's goal waits until a member says `@sydevs-bot revise` or closes it.

## A goal is verified, not assumed

Every child closing is not the goal shipping: SahajCloud#702 was open with every child closed and a piece missing. So the last child closing fires `revise-roadmap` in verify mode, which checks what shipped against `## What success looks like`. A match closes the goal and a gap sets `awaiting`.

## A late decision goes to the goal

A decision found while building a child binds the goal. Left on the child, whoever reads that ticket answers it and the siblings never hear. So the session adds it to the parent's `## Open questions` with options and a recommendation, and the dispatcher sets `awaiting` on the parent only.

## One author writes every implementation ticket

Five skills wrote or rewrote tickets, each with its own idea of a complete body, so every bot-filed proposal got an automatic `revise` session because so many arrived half-specified. sydevs/claude-workflow#160 named two dangling anchors and the revision found seven. So `loop-write-ticket` is the only writer, and the automatic revise is gone.

## A scout challenges the plan before the build

A 2026-12-12 replay found no reviewer prompt catches what the reviewer later flags about existing things, such as a Payload built-in or a generated type, because that needs knowledge of the base. A scout told to challenge the Approach raised about four of the reviewer's nine comments, where one told only to find what exists followed the Approach in seven runs of seven. So the scout runs where the Approach is written and again at build start. Agreement takes the simpler design, and only a disagreement reaches a person.

## A component is looked up, never invented

Rebuilding SahajAtlasWeb's library found what sessions build from the code they happened to read: four looks for an action inside an Alert, a lightbox with buttons of its own, three components drawing one class summary. Storybook 11's `storybook tools` prints a library's components, and one component's props, with no server running. So the scout lists the library, a ticket names the components to use, the builder reads a reference first, and the streamliner checks a new component against the story files. The connector sydevs/claude-workflow#181 first planned was never needed.

## Related findings share a ticket

SahajAtlasWeb#285 and #286 were filed 18 seconds apart by one review, each naming the other as sibling, so the reviewer paid two triages, PRs and critic rounds for one sitting's judgement. So work one reviewer would judge together shares a ticket by default, each change keeping its own Approach part and criteria. Findings are never dropped or capped.

## Decisions come with options

A question like "how should old atlas links behave?" hands the reader a design task, and the ticket waits for a free afternoon. Numbered options with consequences and a recommendation ask for a one-line choice. A recommendation is not a decision, so the bot waits.

## Experiments answer facts

A fact posed as an open question waits for a human and blocks the build. So only a decision becomes a question, and a fact is settled from code, docs or an experiment. Never a production write, since the routine environment has read-only keys. A `claude/spike-*` branch is throwaway, and the dispatcher ignores its PR.

## A docs fix is a PR, not a ticket

Sixteen docs-only fixes became tickets between 2026-08-15 and 2026-10-09, though only three needed one, for a decision, a browser measurement or another repo's copy. The handlers that find most drift never push, and a comment fix fell outside `**/*.md` in `prAllowlistGlobs`. So a docs-only fix where the code is plainly right is a ticketless PR of any size, from any handler. Before opening one, a session widens it to every doc on the same stale premise.

## A test fix is a PR, not a ticket

SahajAtlasWeb#285 and #286 touched only specs, helpers and config, yet became tickets because the ticketless routes covered only docs. So a test-only change takes the docs route, each its own PR. Neither route reaches claude-workflow's own skills, because there a drive-by fix would bypass the version bump and the improve loop's recurrence bar.

## Only required checks are CI

From 2026-08-28 to 2026-10-09, 19 of 53 `fix-ci` runs chased an unrequired red. A Railway outage turned three SahajCloud PRs red by commit status, and six sessions fired with nothing to fix. WeMeditateWeb#144 had one run cancelled by `cancel-in-progress`, and `filter=latest` dedupes only within a suite, so it read as failing. So only the base branch's required contexts count, and if the rules cannot be read every check counts, since calling an untested PR green ships breakage.

## A bot PR answers a mention or a review

Any comment from a `respondTo` human dispatched `address-review`, so a note to a colleague or a thank-you each cost an Opus session hunting for something to answer. So a conversation comment reaches the bot only through `@sydevs-bot`. A review, or a thread reply (which GitHub records as a review), needs no mention.

## A vulnerability is checked before a session is spent

`audit-deps` ran only on Mondays, so a Tuesday alert waited six days. So the dispatcher reads Dependabot alerts daily and fires only for a high or critical runtime alert with no dependency PR open. The first run found `SYDEVS_BOT_PAT` lacked the Dependabot permission, so unreadable alerts fall back to the Monday run, because losing the read must never lose the audit.

## Dependency review checks what a PR adds

A required audit of the whole lockfile failed four SahajAtlasWeb PRs on advisories already on main, none touching a dependency, and `fix-ci` rewrote overrides on them. So `dependency-review-action` compares only what a PR changes. It is a reusable workflow called from each repo's CI, never `dispatcher.yml`, because pausing with `BOT_DISPATCH` skips the dispatcher and an unreported required check blocks every merge.

## A secret scan reads the event's commit range

A live Sentry token and a Cloudflare key sat in SahajCloud's tracked `.env` on a public repo (SahajCloud#877). GitHub push protection knows nothing of a repo's own `PAYLOAD_SECRET`, so a pinned gitleaks scans the event's base..head range. A secret committed then deleted inside one PR is still published, and scanning the tree or history would fail every PR forever on #877's tokens. An event with neither SHA fails the job, because green-on-nothing hid a dead smoke lane for weeks. A repo allowlists a value, never a path.

## A contract check checks what a PR changes

`wisdom_sidetext` was typed into WeMeditateWeb's generated types by hand and passed every check, since nothing compared the copy with its source. The first gate compared every PR's copy with SahajCloud `main`, so one producer merge reddened every open PR and fired `fix-ci` on each. So a PR that touches a copy must leave it exactly as its sync command writes it, and one that leaves the copy alone passes. A mismatch is re-checked twice, 150 s apart, because `raw.githubusercontent.com` serves `main` up to five minutes stale.

## A docs-only change takes the light lane

SahajCloud#1265 changed one line of `.claude/workflow.json` and ran 12 to 16 minutes of CI, twice. A trigger filter cannot fix it, because `paths-ignore` stops a required check from reporting and the PR never merges. So `change-scope` decides inside the run, and a job skipped by `if` reports SKIPPED, which a ruleset accepts. Markdown and `docs/` are not light by default, because SahajCloud pins `tests/PERF.md`'s figures against four consumer docs.

## A moved contract path silences every guard

When a consumer moves its copy, all three contract guards go quiet rather than loud, since an absent path appears in no diff and a clean `git status` reads as current. WeMeditateWeb moved one and the config lagged, so a hand edit to the live copy would have gone uncompared (claude-workflow#298). Failing the consumer's CI on an absent path would redden every PR there, so the audit checks the config, where drift on `main` is already fixed.

## A stood-down repair is not asked again by a merge

A merge of the base gave a stood-down PR a new head, the same check stayed red, and `fix-ci` ran again to the same verdict. From 2026-11-22 to 25, 12 of 25 `fix-ci` sessions stood down. So a new head with the same red check names keeps the hand-back, and a person's push or different red checks asks again. A check name is a job, so a bot commit that breaks the same job a new way is missed.

## An infrastructure failure is re-run, not repaired

`fix-ci` cannot fix a Railway outage or a job time limit, and on 2026-10-07 one outage drew six fires on three PRs (claude-workflow#164). So timeouts and failures annotated as infrastructure are re-run, up to a cap, then go to a person. The PAT lacks Actions scope, so re-runs use the caller's `GITHUB_TOKEN`.

## A failed preview is read from its log

A failing Railway preview arrives as a commit status, not a check run, so the infrastructure path never saw it. The session reads the deployment log through a Railway workspace token, because a project token covers one environment and every preview gets its own. Ignoring the status was ruled out, and the loop never redeploys, since that is a write to a vendor account.

## Technical notes live in the body

The MCP surface edits issue bodies, never comments, so notes kept as a comment per goal could not be edited and each revise run posted another. By 2026-10-11 SahajCloud#902 had five. The notes are therefore the body's last block, in one `<details>`, edited in place.

## A goal is settled in the terminal

A verb posted on GitHub during a lock re-fires on unlock only if newer than the bot's last comment, and the owner's answers to SahajCloud#902 were swallowed that way on 2026-10-09. The owner answered about forty questions in an afternoon through local `AskUserQuestion`. So `groom-roadmap` is preferred, and replying on GitHub still works.

## A roadmap is sorted in one go

Half the open goals (16 of 32, December 2026) belonged to no milestone, and grouping them one question at a time is thirty answers that depend on each other. One table and one yes applies the whole shape. Closing a goal needs evidence, because age alone has been wrong.

## A goal gets one ticket per repo

This supersedes the earlier rule of splitting at reviewability seams. `implement-roadmap` designed the split, so it found seams every time: SahajAtlasWeb#259 became 15 tickets across three repos, and five of them were closed the same day by one PR. Rewording the rule a third time would have kept the step that made the splits, so the step is gone. The repo is the one split no commit can cross.

## One verb plans and approves

With one child per repo, reading the children repeated the goal's Technical notes, so the second verb added nothing. The first `implement` now plans and approves every unstarted child, unless the plan raises a decision, which returns the goal to the reviewer. The approval is still the human's verb, carried forward and never invented.

## A feature is built in one session

This supersedes building a ticket in phases, one session per phase. SahajCloud#874 took ten sessions over about ten hours, and every session re-read the ticket, branch and thread to rebuild what the last one knew. So a session builds the whole ticket on a 360-minute lease, and the draft PR opens once every criterion is met.

## A cross-repo set is built together

When each consumer waited for its producer to merge, the reviewer judged the feature in pieces days apart, and a consumer could ship against a shape that had moved on (SahajAtlasWeb#214). So children blocked only by each other are built in one session. A consumer builds against the producer's branch with generated types copied by hand, because `types:cms` reads `main`.

## A reference carries its repository

GitHub resolves a bare `#N` against whichever repository reads it, and the dispatcher read the
closing references between a PR and its tickets as bare numbers. SahajAtlasWeb#507 closed
SahajCloud#1283, so both its runs died on `GET /repos/sydevs/SahajAtlasWeb/issues/1283 - 404` and
the events were lost. claude-workflow#378 carried a sentence GitHub read as a closing keyword for
three tickets elsewhere: its run died the same way, and `implement` on SahajAtlasWeb#634 was
refused with "#378 is already open for this ticket" — a PR in the wrong repository. Where the
number does exist in the reading repository, nothing fails and an unrelated ticket is acted on.

So a reference travels as `{ repo: { owner, name, full }, number }`, the shape a target takes, and
every read, target and comment uses the reference's own repository. `refText` prints `#N` in the
repository rendering it and `owner/repo#N` in any other, which is what
[Referring to issues in other repositories](../workflow/skills/format-ticket/SKILL.md) asks of a
person. A reference outside `config.repos` is dropped: the dispatcher does not run there, so a
target in it could not be gathered.

## A worktree is entered from its own checkout

The set build for SahajCloud#1078 spent its whole 360-minute lease on 2026-11-16 and left no branch or PR (claude-workflow#268). `EnterWorktree` switches by path only to a worktree of the repo the session stands in, and anything else is a permission prompt that auto mode cannot approve. So `cd` into the repo first.

## The reviewer's ask is the spec

Reviewer asks were deferred as "Filed as #960" or "Not in this PR" (SahajCloud#912, #849, #861), and the reviewer had to repeat them for days. The bot had treated working code as proven and the reviewer's design as optional. So a reviewer's ask is built on its PR whatever its size, and only a fact may be rebutted.

## Docs fixes and re-syncs ride the feature

Of 255 bot PRs in the eight weeks to 2026-10-20, 32 merged at 30 lines or fewer, mostly copied-contract re-syncs and docs-only PRs, each with its own review. So a docs or test fix goes into the PR the run already holds, and a contract re-sync is a commit on the consumer PR built beside the producer.

## A shortcut's trigger is judged by its own condition

A hand review on 2026-12-31 read about ninety markers. Triggers had fired unnoticed: SahajCloud's invitation token kind 16 days past its removal date (`src/plugins/login/token.ts`), its Lectures preview exemption six weeks after sydevs/WeMeditateWeb#287 closed, and SahajAtlasWeb's country-code caveat after SahajCloud began requiring the code. Three more could never fire as written. SahajCloud's `ExpireEvents.ts` only looked fired: its cited ticket is closed, but 29 production rows need the backfill until 2027-03-11. So an agent judges each marker's own condition, and no script lists them by issue state (owner decision, 2026-12-31).

# The Status lifecycle

## Status is derived, never read

Labels were set on transitions, so a missed transition (a 503, a refused fire, a branch no row handled) left an item with none of them. SahajAtlasWeb#328 and #318 and four other items fell into that dead zone on 2026-10-27. So Status is derived from the record on every pass, and the board is never read to decide anything.

## Approval lives in the record

`Approved` was a Status, so writing the board was writing the approval, and a board that failed or lagged lost it. The approval is now stored in the status comment, where it survives a blocker.

## A hold is a date, not a recheck

A recheck session confirmed a fact that a date or a closed issue already held, and re-held quietly. So the date passing makes the ticket the person's, and a blocker closing starts an approved ticket at once.

## A PR is paused by a label

On WeMeditateWeb#412 the owner wrote "Paused" in prose, which nothing reads, and the next thread fired another session minutes later (#380). The `paused` label is the switch: with it on, the dispatcher starts no session, arms nothing, and takes off an arming already made — the ruleset merges past a note, so a pause that only stops new work still lets the PR merge. A date is refused, because `Hold Until` is an issue field.

## A settled choice is written down

The critic reads the diff and the PR body, never the conversation. A choice the owner made in a local session looked like an oversight, and the critic raised it as a finding that the next run then fixed. Naming the choice in the body as settled, with its reason, stops that.

## A sweep waits two days

Cleanup of ended sessions waits two days because a person resumes yesterday's session more often than an older one. Only a stamped worktree with a dead process, every commit pushed and nothing uncommitted is removed, and an unstamped one may be a person's own, so it is only listed.

## A prompt outside the repo names a path

The routine prompts live in claude.ai, not in this repo, so a rename here does not reach them, and the first run after it would look for a skill that is gone. `skills/start-run/SKILL.md` and `skills/run-audit/SKILL.md` are pointers for those prompts alone.

## The reconciler replaces the drift window

The drift sweep read only items updated in the last two hours, on a cron that lands every two to seven, so WeMeditateWeb#124 and #150 sat unlisted for days. GitHub drops or delays `schedule` runs most at the top of the hour, and from 2026-11-13 to 20 the product repos got about 3.4 runs a day. So `reconcile.mjs` reads every open item, and the cron is only the backstop.

## A lease past its deadline is reclaimed

A 503 between the lease and the label left a ref past its deadline, and every later fire read it as contention, silently, for days. A rate limit on 2026-11-20 also dropped an `unlabeled` run, and a later `address` was refused by the ref it left. So any event on an item with a session on record but no lock reads that unlock first.

## A timeout that gives up stays given up

The last timeout takes the lock label off itself, and `unlock` read that removal as a session's unlock and fired `review-pr` again, 19 seconds after the "I have stopped retrying" comment (claude-workflow#340, 2026-12-01). So the hand-back names the handler that ran out, and only a person's verb, mention, review or push clears it.

## A rate-limited call waits for the reset

On 2026-11-20 a burst of member mentions grew into 486 dispatcher runs in an hour, sydevs-bot's 5,000 REST calls ran out, and all 35 runs until the reset failed. Each would have finished after a ten-minute wait. So a 403 or 429 with `x-ratelimit-remaining: 0` waits for the reset, and a 403 with neither header is a permission refusal and throws at once.

## The dispatcher has its own GitHub App

GitHub gives a PAT and an App installation separate 5,000-call budgets, but an App acting on a user's behalf spends that user's, and cloud sessions act as sydevs-bot, so they cannot use an App. The dispatcher uses an App and sessions keep the bot's budget. The App is trusted only as `<slug>[bot]`, because trusting the bare slug would let anyone who registered that username forge a status marker and fire a privileged session.

## A member's PR gets the loop

A member's PR got nothing unless mentioned, so their own PRs sat outside every lane. It is now worked from its first push as the bot's is. The reviewer is the other member, because GitHub refuses a review request to the author (SahajAtlasWeb#318).

## The owner's PR is approved by the bot

GitHub refuses an author's own approval, so the owner disabled auto-merge and merged with the admin bypass. That skipped the merge queue, and on SahajCloud 4 of 16 such merges landed before `Lint, Test & Smoke` finished, then went red. So the bot approves the owner's PR, pinned to the head it read and never covering a commit of the bot's own.

## The owner arms their own PR

The first cut also armed auto-merge, so a ready PR meant "the loop reviews this first" and was read as "merge this". SahajCloud#1192 merged eleven minutes after opening, unread, and four more followed within two hours. So the bot approves and never arms: enabling auto-merge is the owner's decision to merge.

## The owner's arming vouches for the bot's commits

SahajCloud#1219 was armed by its owner, then the bot's own review commits made it hold its approval and ask for `@sydevs-bot approve` anyway. The owner had already said to merge it. So an arming by the author vouches for the bot's later commits, except while a thread waits on them.

## The branch decides where a session pushes

address-review asked who authored a PR and opened a stacked PR on any other, which produced #340 with 15 commits that could have gone straight to #318. A cloud session can push to any `claude/*` branch, whoever opened the PR, and to nothing else. So the branch is the only fact that answers it.

## The relay

A session cannot push to a member's own branches, and a suggested change covers only lines in the diff. Actions' token can write any branch, so the session pushes `claude/relay-<pr>-<sha>` and the dispatcher lands it. Two runs can try to land one request, so a request already in the PR's head is skipped (SahajCloud#1167).

## A conflict waits for the base to settle

Each merge to a base fired `resolve-conflicts` on every conflicted PR, so a burst of merges resolved one branch once per merge. The WeMeditateWeb reorganisation on 2026-11-22 set off 35 sessions in an afternoon, about a fifth of the loop's session time that week. A conflicted PR now waits until the base has been still for a set time.

That wait was an hour, and nothing ended it: GitHub ran the half-hourly cron about every 14 hours in the product repos. From 2026-11-25 to 12-17 a conflict waited a median of 165 minutes for a session that then took 6. So each merge starts the `settle` job, which sweeps the repo when the wait is over. Within ten minutes of a merge another follows 11 to 23% of the time, within an hour about half.

## A bot commit buries an approval, a conflict merge does not

On 2026-11-17 the rulesets turned on `dismiss_stale_reviews_on_push`, and GitHub dismissed every approval on each conflict resolution, with no setting that spares a merge of the base. The setting went off on 2026-11-20 and the dispatcher dismisses what it should itself. A false dismissal costs a review round, while a missed one merges code nobody read.

## Unknown mergeability is not clean

GitHub computes `mergeable` lazily, answering null in REST and `UNKNOWN` in GraphQL. Both were read as clean, so an approved PR whose conflict was never computed waited forever.

## A grounding read goes stale inside one lease

Authors are awake while the loop works, and thirteen sessions over four days found the item changed under them. SahajAtlasWeb#482 shipped two wrong writes from a head fetched 23 minutes earlier. So the lock re-check also re-grounds the session on the item's current body and branch.

## Read the clock, never estimate it

Three sessions guessed elapsed time from their own step durations and were each about 35 minutes pessimistic. On SahajCloud#1243 a review was submitted believing the streamliner had timed out, and it returned three minutes later, taking one verified finding with the lock.

## A discovered preview is checked against our account

The off-host check once answered `NO_PREVIEW` wherever a repo's config named no host, so it was inert on WeMeditateWeb and on SahajAtlasWeb's component library: their Cloudflare aliases are discovered, not constructed. Every Cloudflare account gets a `workers.dev` host, so the account subdomain, `cloudflare.workersSubdomain`, is what shows a discovered link is ours, and the check now accepts exactly that besides the repo's own pattern.

## A roadmap ticket has no status

A lane taken from ticket rules misdescribed a goal, so goals once carried no Status, and a goal awaiting plan approval was invisible on the board's Awaiting view. A goal's Status is now derived from its own verdict first and its children after.
