---
name: shared-finish-run
description: 'Last steps of every loop and nightly run: the journal, then the lock. Read by those skills, never on its own.'
user-invocable: false
allowed-tools: Read, Grep, Glob, Bash(node:*), Bash(gh api:*)
---

# Finish run

Every run ends here. **One comment on the day's journal issue, then the lock comes off, then
stop.** The unlock is the event Actions acts on, so the journal comes first.

## Find the issue

The record names it: `journal.repo` and `journal.issue`. Never search for it. **Never read a
journal issue's comments.** (why: docs/why.md#ground-from-the-body-never-the-thread)

**`journal.issue` of 0 means the dispatcher could not name it.** Find it yourself, as in cron
mode, and say so under `🧭 Friction`.

Cron mode (the nightly audit) has no record. A repo-mode record (`kind: "repo"`) has a
`journal.issue` like any other, and no `number`: link the repo in place of an item. Search open `labels.journal` issues in `journalRepo`, take
the one created today in `journal.timezone`, and create it with a one-line body if absent.

## The entry

````markdown
<!-- sydevs-dispatch-done v1 {"id":"<record.id>","handler":"<handler>","repo":"<org/repo>","number":<n>,"session":"<session url>","outcome":"<glyph>","failed":<count>,"friction":<count>} -->
<glyph> **<handler>** · [<org/repo>#<n> — <title>](url) · [session](<session url>) · `<HH:MM>`–`<HH:MM>`

### ⚠️ Failed
- none

### 🧭 Friction
- <a rule that misfired, a tool that refused> — <the call that showed it>

### 📄 Did
- 📦 [<org/repo>#<pr> — <title>](url) — pushed `<sha>`, draft
````

Your session URL is `https://claude.ai/code/${CLAUDE_CODE_REMOTE_SESSION_ID/#cse_/session_}`.

- **`⚠️ Failed` always appears.** "none" is complete.
- Omit `🧭 Friction` and `📄 Did` when empty.
- **Evidence for failures and friction: name the call.** None for pushes, CI, or review counts —
  GitHub records those.
- Glyphs: 🔀 merged · 📦 built · 💬 replied · 🧐 reviewed · 🔬 investigated · 🔍 audited ·
  🩹 fixed CI · 🧶 resolved conflicts · ✍️ revised · ⏭️ stopped · 🛑 not started.
- Full `org/repo#N` everywhere. Say `attempt <n>` on the first line when resuming.

Fit it with the script. Never trim by hand:

```bash
node <claude-workflow>/workflow/lib/budget.mjs --fit --kind journalEntry < entry.md > fitted.md
```

The verdict prints to stderr. `OVER` → cut prose from Friction, and never a failure. Any other
verdict → report it under `⚠️ Failed` and post unfitted. Post with
`gh api -X POST repos/<org>/<journal.repo>/issues/<journal.issue>/comments -F body=@fitted.md
--jq .html_url`. Trust the 201. (why: docs/why.md#details-survives-the-write-path)

## Release the lock — the last GitHub write

`gh api -X DELETE repos/<org>/<repo>/issues/<number>/labels/<labels.lock>` — this works for a PR
too, and touches no other label. That event tells Actions the item is free.

**Past the record's `deadline`, leave the lock alone.** The dispatcher has already reclaimed it,
and the label on the item now belongs to the next attempt. Post the journal entry and stop.

## Stop

No polling. No timers. Do not try to end the session — a run cannot. Leave nothing that could
wake you: where this run opened a PR, call `unsubscribe_pr_activity` on it. That drops this
session's event delivery, not a label, so it is the one call that follows the unlock. Cron mode
and repo mode have no lock to release.
(why: docs/why.md#sessions-linger, docs/why.md#never-subscribe-to-pr-activity)

## Local mode

No journal comment and no lock. Report the same three sections to the person who invoked you.
