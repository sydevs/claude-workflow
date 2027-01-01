---
name: nightly-audit-code
description: 'Examine the code from tonight''s angle: risk, experience or hygiene. Tuesday, Thursday and Saturday.'
disable-model-invocation: true
user-invocable: false
allowed-tools: Bash(*), Read, Edit, Grep, Glob, Task
---

# Audit code

Three rotations, one per day this runs: **risk**, **experience**, **hygiene**. Each advances one
angle per run of its own day, so a week always mixes the three and the codebase is seen from
every direction over a quarter.

## The angle

`nightly-run` passes `family` and `angle`, from `calendar.mjs`. Run locally, take them from
`node <claude-workflow>/workflow/skills/nightly-run/calendar.mjs [--date YYYY-MM-DD]`. Never pick an
angle by hand. Name the family and the angle in the journal.

## Choosing where to look

Do **not** sweep all five repos — that produces shallow findings everywhere. Pick the one or two
areas where this angle has the most purchase, and say why in the journal. Hygiene's `shortcut:`
check is the one exception: it reads every repo, every hygiene night. Read
`families/<family>.md` (`risk.md`, `experience.md`, `hygiene.md`) for where each angle pays.
Always useful:

- What changed recently (`git log --since='3 months ago' --name-only`) — new code has had the
  least scrutiny.
- What the repo's own docs flag as delicate: nested `AGENTS.md` guides, `docs/`.

## The bar for filing

Propose something only when you can state all three: what is wrong, what it costs, and what to do
instead. A finding that fails any of those is an observation. File it in the journal, not the
backlog.

Do not file:

- Style preferences with no functional consequence.
- "Consider adding tests" without naming the untested behaviour and why it matters.
- Refactors whose only argument is that the code is old.
- Anything an open ticket already covers — search first.

Deliberate decisions are not findings. These repos record their reasoning in nested `AGENTS.md`
guides, `docs/`, and ticket bodies — read those first. Re-proposing an argued position (`auto.js`
vs `embed.js`, the CSS reset instead of shadow DOM) as a discovery wastes review time and costs
trust in the rest of your findings.

## Filing a ticket

**File through the `create` mode of
`${CLAUDE_PLUGIN_ROOT:-<claude-workflow>/workflow}/skills/loop-write-ticket/SKILL.md`, never by hand.**
(why: docs/why.md#one-author-writes-every-implementation-ticket) Risk files a `Bug` for a defect
and a `Task` for the rest. Experience and hygiene set the type by the work, usually `Task`. Set
priority by consequence, honestly: most findings are `Medium` or `Low`, and inflating one makes
the field useless.

**Attach to the roadmap.** When a finding clearly serves an open ticket of type `roadmap.type`
(`gh api -X GET search/issues -f q="<repo qualifiers> is:issue is:open type:<roadmap.type>
-label:<labels.journal>" --jq '.items[] | {id, number, title}'`), pass it to
`loop-write-ticket` as the parent, which links a native sub-issue (`parent_issue_id`),
under shared-format-ticket's attach rule. Never file a roadmap ticket from an audit: shared-format-ticket says
what to do with roadmap-sized work.

Respect `nightly-run`'s proposal rule. Fewer, better
findings win — the user is the only reviewer.

## Ticketless PRs

**Any family:** a docs- or test-only finding where the product code is plainly right joins the work in
flight, or is a ticketless PR, as shared-start-run's incidental-finding table routes it — never a ticket.
(why: docs/why.md#a-docs-fix-is-a-pr-not-a-ticket)

Hygiene also prefers a ticketless draft PR where the change is **provably** safe. The proof stands
in for the ticket, and these three are hygiene's deliberate exception to `prAllowlistGlobs`, beside the docs and test routes: each
still waits for a human approval before it merges.

- **Code comments** — run [`comment-sweep.md`](comment-sweep.md) on the chosen area. The PR is
  proven comment-only by `comment-fingerprint.mjs`, with its verdict pasted in the body.
- **Dead code and unused dependencies** — a ticketless PR only when the removal is provably
  unreferenced (`families/hygiene.md` says what proves it). Anything short of proof → a ticket.
- **Docs vs reality** — a doc that misdescribes correct code gets a doc-fix PR. When the code may
  be the wrong side, file a ticket.

Branch `claude/chore-<angle-slug>-<scope>`, then `/workflow:finalize-pr`. One PR per repo. Never mix a
code change into a comment or doc PR.

## Hard rules

- **Never** file a finding you have not traced to specific code.
- **Never** re-propose a documented decision without new evidence that changes it.
- **Never** fill the quota for its own sake. Zero findings is a valid, honest result.
- **Never** open a ticketless PR on a judgement call. No proof, no PR — file a ticket.
