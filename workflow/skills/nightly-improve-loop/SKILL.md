---
name: nightly-improve-loop
description: Grade last week's changes to the loop, report its usage, and propose improvements. Sunday.
disable-model-invocation: true
user-invocable: false
allowed-tools: Bash(*), Read, Edit, Write, Grep, Glob
---

# Improve loop

Sunday's slot in `auditCalendar`. The loop reads its own week and proposes changes to itself, through the same
review-and-merge path as everything else — the loop's behaviour never changes without the user's
approval. Because routines clone `main` fresh each run, a merged change takes effect on the next
dispatch with no redeploy.

## Start by grading last week

**Before you look at this week at all, read the previous reflection PR and say whether it
worked.** Find it in this repo's merged PRs. For each change it made, state in one line whether
the failure it addressed recurred in the week just gone, with the count from the journals below.

A reflection that never checks its own past changes is not learning — it is opinion with a PR
attached. This section has three verdicts per change:

| Verdict | Then |
| --- | --- |
| **Held** — the failure did not recur | Say so and move on. This is the common case, and it should be boring |
| **Did not hold** — same failure, same shape | Do **not** re-propose the same fix harder. Say the model behind it was wrong, and propose a different one or nothing |
| **Too early** — the situation never arose | Say so. This is not evidence of anything, and licenses no follow-up |

With no previous reflection, say so in one line and continue.

## Evidence

Read. Do not recall. Every run starts with no memory of the last. Fill `<org>`, `<journalRepo>`,
`<bot>` and `<reviewer>` from `loop-config.json` (`org`, `journalRepo`, `identity.expectedLogin`,
`assignment.reviewer`), never from memory.

**A journal day is one issue: a title with the counts, a body with the usage tally, and one
comment per session.** The week is seven titles and seven bodies. Open a day's comments only when
its title reports a failure or an anomaly, or its tally block lists `audit-nightly` — that night's
entry carries what the proposal ceiling refused, and no title ever flags it.

```
# the week's journal issues — one per day, all still open
# title: "<Day> — <n> dispatches · <n> failed · <n> anomalies". Body: the <!-- tally --> block.
gh api -X GET search/issues -f q="repo:<org>/<journalRepo> is:issue is:open label:<labels.journal>" \
  --jq '.items[] | {number, title, comments, body}'
# a flagged day only: one comment per session, newest first, small pages
gh api "repos/<org>/<journalRepo>/issues/<n>/comments?per_page=20&page=<from the comments count>" --jq '.[].body'
# an audit night: page 1, where its entry sits — the audit fires at the top of the journal day
gh api "repos/<org>/<journalRepo>/issues/<n>/comments?per_page=20&page=1" --jq '.[].body'

# what actually happened to the PRs, in each repo of `repos`
gh api "repos/<org>/<repo>/pulls?state=all&per_page=40" \
  --jq '.[] | {number, title, user: .user.login, merged_at, closed_at, draft}'

# what the reviewer actually said — the loop's only window into their judgement
# <repo qualifiers> = repo: qualifiers built from `repos` — never a bare org:, which reaches retired repositories
gh api -X GET search/issues -f q="<repo qualifiers> is:pr author:<bot> reviewed-by:<reviewer> updated:><window>" \
  -f per_page=100 --jq '.items[].html_url'
# per hit, --paginate with per_page=100: pulls/<n>/reviews (submitted_at) and pulls/<n>/comments
# (created_at), --jq kept to .user.login == "<reviewer>" inside the window — and READ THE TEXT, not the count
```

**`per_page` on a journal never exceeds 20.** One oversized reply once broke the run that read it.
(why: docs/why.md#ground-from-the-body-never-the-thread)

`<window>` is the creation date of the oldest open journal issue: the journals are closed every
week, so the open ones are exactly the unread week. With none open, use seven days.

Each session comment starts with a `<!-- sydevs-dispatch-done v1 {…} -->` marker naming the
handler, the item, the session, and its failure count. Each dispatcher line starts with
`<!-- sydevs-dispatcher-anomaly v1 {…} -->`. **The title and the tally block are the count.**
Read a day's markers only on a day you opened anyway, and then count markers, never prose.

## What to look for

The useful signals are about **friction**, not volume, and the journal states them directly.
Count across the seven days before you conclude anything.

**Recurrence gates every change, not just profile edits.** One occurrence is weather — name it in
the PR body as observed, and nothing else. Propose a change only when the same failure, anomaly,
or friction appears **on two or more distinct days**, and state the count in the proposal. A rule
added for one bad night outlives its cause.

| Signal | What it suggests |
| --- | --- |
| The same `⚠️ Failed` bullet on 2+ days | A real defect, not an environment blip |
| A `🧭 Friction` entry repeating | The rule misfires in practice. The rule is usually wrong |
| `timed-out` anomalies for one handler | Its `dispatch.timeoutsMinutes` is wrong, or the skill does not push and end |
| `session ended silently` anomalies | A handler skipped its journal or its summary comment |
| `ci-capped` on 2+ PRs | A flaky gate, or a change class the lean gate misses |
| `429` or `paused` anomalies on 2+ days | Usage is the binding constraint — say so in the usage report |
| PRs needing 3+ `address-review` sessions | Tickets are underspecified, or `loop-implement-ticket` is guessing |
| Rebuttals the reviewer then overrode | The bot argues where it should adopt — a profile gap |
| The same reviewer comment theme on 2+ PRs | A missing profile value, or a missing skill rule |
| The reviewer flagged something the adversarial review passed clean | A profile gap. Where the profile already holds that value, the gap is in `review-pr`'s steps: propose a skill change, not more profile text |
| Adversarial-review findings the reviewer resolved without change | The bot review over-flags — trim the profile, not the code |
| A PR under `review.skipWhen` that the reviewer then changed | The threshold is too generous |
| Proposals sitting unreviewed | Audits outrun review capacity — lower `ceilings.maxProposalsPerSurvey` |
| Escalations or post-plan revisions on 2+ roadmap tickets | Planning misses decisions — `implement-roadmap` re-research, or a `revise-roadmap` lens, is the gap |
| A recheck storm on one item | Humans comment while the bot works — a note for the usage report, not a rule |
| `pending-overdue` or `board-drag` anomalies | A wait nothing owns, or a board someone edits by hand — read the reason, then the handler or the habit |

Prefer **removing** a rule to adding one. Every dispatch reads its skill in full, and a skill that
grows a paragraph per incident becomes unreadable.

**When your PR edits a skill, run the rule delta and account for every removal in the body:**

```bash
node workflow/lib/rule-delta.mjs --base origin/main workflow/skills
```

It exits non-zero on a directive that vanished with no close match. Each one is a rule you meant
to drop, or a rule that fell out — only you can say which, since this repo cannot validate a skill
by running it. (why: docs/why.md#lint-measures-style-not-content)

## Report usage — feedback, never a gate

There is no WIP cap. The people who type the verbs are the throttle, and this report is what
they see. (why: docs/why.md#there-is-no-wip-cap)

From the seven titles and `<!-- tally -->` blocks, with no comment reads:

- dispatches per repo and per handler, beside last week's reflection PR's numbers,
- sessions per merged PR — the week's dispatches on PR items divided by the PRs merged,
- every item with **three or more sessions**, with its count and handlers,
- `address-review` sessions per PR, where a review arrived one comment at a time.

**Critic recall** needs the reviewer reads from *Evidence*. Count the reviewer's substantive inline
comments in the window, leaving out a bare option pick and any answer to the bot's question. Then
count how many sit on a file the critic reviewed without raising the same point. Report the second
as a share of the first, by theme, beside last week's numbers.

**Planning quality** needs reads the tally does not carry. Find the roadmap tickets with children
active in the window,
`gh api -X GET search/issues -f q="<repo qualifiers> is:issue type:<roadmap.type> updated:><window>
-label:<labels.journal>" --jq '.items[].html_url'`, read each one's sub-issues (`gh api
repos/<org>/<repo>/issues/<n>/sub_issues --jq '.[] | {number, state, title}'`), and count two things beside last week's numbers:

- **escalations** — child comments carrying `<!-- sydevs-request {"escalated":true} -->`, each a
  decision the plan should have settled on the parent;
- **post-plan revisions** — children a member sent back with `revise` after `implement-roadmap`
  filed them, each a child that was not ready to build.

(why: docs/why.md#the-roadmap-tier)

Then **one or two concrete suggestions to the humans**, each tied to a number: batch review
comments into one review, one verb at a time, a
`Hold Until` date on a ticket that was revised three times. Never a rule for the loop. Never a cap.

**The report also carries what the proposal ceiling refused.** A night's audit over
`ceilings.maxOpenProposals` records its best unfiled findings in its journal entry, and closing
that journal drops them, because `labels.journal` is excluded from every worklist. They are the
one part of this report that needs the audit nights' comments, read as Evidence says. List them
here, each naming its audit and its day. On a week with no PR they ride tonight's entry, itself an
audit night, so the same read reaches them next Sunday and the close loses none of them.

The report fills `pr-template.md`'s `## 📊 Usage` section. With no PR this week, it goes
into tonight's journal entry as its own `### 📊 Usage` section, which `budget.mjs --fit` never
cuts. An `OVER` the report alone causes is expected: post the entry, and report nothing under
`⚠️ Failed` for it. The report is written every
week, even when nothing else is.

## Refining the reviewer profile

`review.profilePath` is the adversarial review's model of how `<reviewer>` reviews. Refining it is
this run's job, gated on recurrence: edit it only when **the same theme appears in the
reviewer's comments on two or more distinct PRs in the window**, or **they caught something
substantive the adversarial review had passed clean**. One comment is weather.

When the gate opens, work at the level of **intent, not incident**. Do not append "DON'T do X" —
ask what value made the reviewer write those comments, and state *that*, so the review
generalises to cases the week never showed. A profile that absorbs every remark verbatim
converges on a checklist nobody weighs. Each edit is one dated bullet under **Recent
refinements**, citing the PRs behind it. When several bullets turn out to be one value, fold them
into that value's section and delete the bullets. Profile edits ride the weekly reflection PR,
never a second one.

## Proposing

At most one PR to `claude-workflow` per week. Ticketless (`prAllowlistGlobs`). Scope it to changes
the evidence supports: a timeout, a threshold, a clarified instruction, a removed rule that never
fired, a profile refinement. Open it through `/workflow:finalize-pr` — it is a draft bot PR like
any other, and the dispatcher takes it through the critic to the reviewer.

The PR body must show the evidence **as arithmetic over the week, not impression**. Count the
anomaly markers rather than characterise them: "raise `timeoutsMinutes.implement` to 180: 4 of 9
implement sessions timed out at 150, and each resumed session finished." A proposal with no count
is a guess the reviewer cannot check.

**Put the grading section in `pr-template.md`'s `## Grading last week`.**

**Lessons that belong to a product repo, not the loop**, follow the evidence to that repo. A
recurring reviewer comment is often a convention nobody wrote down, and the fix belongs where the
next author reads it:

- **A small documentation fix** — a `CLAUDE.md`/`AGENTS.md` correction, a missing convention, a
  stale instruction — becomes a direct ticketless PR to that repo (its `prAllowlistGlobs` covers
  `**/*.md`). **Never write a protected path** — `.claude/` (bar `.claude/worktrees`), `.npmrc`,
  `.gitconfig` and the rest of the list in `AGENTS.md`. The prompt stalls an unattended run until
  its lease expires. Propose the change instead.
- **Anything structural** — new tooling, a hook, a workflow change, anything beyond prose — is a
  proposal ticket in that repo instead, filed through the `create` mode of
  `${CLAUDE_PLUGIN_ROOT:-<claude-workflow>/workflow}/skills/loop-write-ticket/SKILL.md`,
  under `ceilings.maxOpenProposals` like every audit proposal. The
  dispatcher derives its Status.

**A recurring theme across the week's work** — the same kind of finding, request or friction on
two or more distinct days, which no single ticket owns — may become a **Roadmap ticket proposal**.
Apply `/workflow:file-ticket`'s steps 2 and 4a.1–2: search for a duplicate goal and a contrary
decision first, then write the plain-language roadmap template in `/workflow:shared-format-ticket`, in the
repo that skill places the goal in. Skip its Ask: nobody is there to answer, so each decision
stays an open question with options. It counts under `ceilings.maxOpenProposals`, and it lands as a bot proposal that nothing
acts on until a member's `@sydevs-bot revise` accepts it. Never file its children.
(why: docs/why.md#the-roadmap-tier)

If the week gives no clear signal, **say so and open no PR.** A quiet week is a legitimate
outcome, and an unneeded change to the machinery costs more than none. The usage report still
goes in the journal.

## Close the week's journals

Once the usage report is written, close every `label:<labels.journal> is:open` issue you read,
each with a one-line comment linking the reflection PR or tonight's journal entry — a quiet week
included. **Except when an unreviewed reflection PR held this week's back:** leave them open, so
next Sunday reads both weeks. They are working memory for a week, not a permanent
record — left open, they make next Sunday's read grow without bound and clutter the issue list.

Close them **last**. A crash midway through the reflection should leave the journals intact — they
are the only input that cannot be reconstructed. Leave today's issue open: tonight's entry still
goes on it.

## Hard rules

- **Never** change loop behaviour outside a reviewed PR.
- **Never** raise a timeout or a threshold without evidence it was the binding constraint.
- **Never** open a reflection PR while a previous one is unreviewed — stack findings into next week.
- **Never** propose a change on a single occurrence. Name it as observed and wait for a second.
- **Never** open the reflection PR without `## Grading last week` filled.
- **Never** ship a skill change and a ceiling change in one PR — split across weeks if both apply.
- **Never** turn the usage report into a rule or a cap. It is feedback to people.
- **Never** read a journal's comments with `per_page` above 20.
