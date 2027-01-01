---
name: nightly-run
description: Run tonight's audit from the calendar, then write the journal. Started by the nightly routine.
argument-hint: '[--dry-run]'
disable-model-invocation: true
effort: max
user-invocable: false
allowed-tools: Bash(*), Read, Edit, Write, Grep, Glob, Task
---

# Run audit

The once-a-night pass across the five sydevs repos. It is one task: tonight's audit. The dispatcher
owns Status drift, expired holds and unheard replies.
(why: docs/why.md#the-reconciler-replaces-the-drift-window)

**Begin with `/workflow:shared-start-run` in cron mode, and end with
`/workflow:shared-finish-run` in cron mode.**

`--dry-run`: do everything read-only. Print what the audit *would* file, then stop. Never
comment, commit, push, or label.

`<repo qualifiers>` are `repo:` qualifiers built from `repos`, never a bare `org:` — the org still holds
retired repositories. Every hand-written query carries `is:issue` or `is:pr`, and
`-label:<labels.journal>`.

## Audit

```bash
node <claude-workflow>/workflow/skills/nightly-run/calendar.mjs
```

It prints tonight's `skill`, and for `nightly-audit-code` its `family` and `angle`. Read
`${CLAUDE_PLUGIN_ROOT:-<claude-workflow>/workflow}/skills/<skill>/SKILL.md` and follow it, passing
`family` and `angle` to `nightly-audit-code`. A `null` skill means skip. **Read and follow each of its
`chores` the same way first, in order:** weekly upkeep that the proposal rule below does not cap.
(why: docs/why.md#a-weekly-chore-takes-no-audits-night) Never re-derive the day or the angle by hand: the script is the one reader of
`auditCalendar` and `auditAngles`. Name each chore, the
audit and its angle, each with its one-line verdict, in the journal entry.

**File and stop — the dispatcher does the rest.** Everything filed here is bot-authored, so
`issues.opened` adds `proposal` and derives Status Awaiting within seconds. **Never set either,
and assign nobody** — a proposal exists to be judged, and Awaiting says so.

Before filing, check the standing proposal ceiling with one indexed search:

```bash
gh api -X GET search/issues -f q="<repo qualifiers> is:issue is:open label:<labels.proposal>" -f per_page=1 --jq .total_count
```

The dispatcher applies `proposal` only to bot-filed tickets, and removes it on the first human
verb, so the count is exactly the unreviewed proposals. **The proposal rule, which every audit
cites:** file at most `ceilings.maxProposalsPerSurvey`, best first, and stop once the open count
reaches `ceilings.maxOpenProposals`. Record the rest in the journal, to wait for review capacity.

**The ceiling governs proposals you went looking for, not defects you tripped over.**

| Where it came from | Capped? |
| --- | --- |
| An audit — you set out to find candidates | **Yes.** The proposal rule above |
| A real defect found while implementing, reviewing, or investigating | **No. File it, every time, even over the ceiling** |

An audit manufactures candidates on demand, so a cap fits. An incidental finding is evidence you
already hold, and a proposal commits nobody to anything. Each ticket still costs a review, so
shared-format-ticket's join rule applies. **Never discard a real finding to respect a number.**
`shared-start-run` routes it.

Say where the finding came from, and keep the bar: what is wrong, what it costs, and what to do. A
finding you cannot point at a line for is a journal note, not a ticket.

## Journal

Hand off to `/workflow:shared-finish-run` in cron mode. The handler is `audit-nightly`, the glyph
is 🔍, and `📄 Did` carries the audit's one-line verdict and every ticket or PR it filed.
