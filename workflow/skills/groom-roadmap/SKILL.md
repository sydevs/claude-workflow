---
name: groom-roadmap
description: Answer open questions on roadmap goals, group goals into milestones, and find goals that are finished or out of date.
argument-hint: '[owner/repo#N | milestone title]'
disable-model-invocation: true
allowed-tools: Bash(gh api:*), Bash(gh issue:*), Bash(gh search:*), Bash(node *parse-questions.mjs*), Read, Grep, Glob, Task, WebFetch, WebSearch, AskUserQuestion
---

# Groom roadmap

A goal waits on its open questions, and a person owns every one. This skill is the quick way to
answer them: in the terminal, with options to pick, and no cloud session spent. Replying on GitHub
still works. This is the alternative, and the preferred one. (why: docs/why.md#a-goal-is-settled-in-the-terminal)

It writes the answers into the body itself, the way shared-format-ticket defines, and never posts a bot
verb except `implement`, and only on your yes. Read `/workflow:shared-format-ticket` first.

**Ask everything with `AskUserQuestion`**, under file-ticket's rules: the recommended option first,
labelled `(Recommended)`, its consequence in the description; at most four questions a call, of
two to four options each. The tool adds a free-text answer itself. The person may see only the
dialog, so every question says what it decides and why it matters: step 5 says how.

## 0. Who is answering

```bash
gh api user --jq .login
gh api "repos/sydevs/claude-workflow/contents/loop-config.json" -H 'Accept: application/vnd.github.raw'
```

Every value below — `org` (`$ORG`), `repos`, `labels`, `assignment.respondTo`,
`roadmap.settledMarker` — comes from that file, read once.

The login must be in `assignment.respondTo`. Anyone else's answers are data, not decisions: say
so, and stop.

## 1. Find the goals

| Argument | Goals |
| --- | --- |
| `owner/repo#N` | that one |
| a milestone title | its open Roadmap tickets |
| none | every open Roadmap ticket across `repos`: step 2 sorts them all, then the rest answers those with an unticked open question |

Search once per repo in `repos`, with `gh search issues --repo "$ORG/<repo>" --state open --
'type:"Roadmap"'`, excluding `labels.journal`. Never `--owner`: it reaches retired repositories. Roadmap tickets only; an implementation ticket's questions are answered on it.

- **Skip a goal labelled `labels.lock`.** A session holds it, and would write over you. Name it,
  and say when to try again.
- **Order them.** A goal that blocks another comes first. Within a goal, keep the question
  numbers, and ask a conditional question after the one it depends on.

## 2. Sort the list (no argument only)

Read every open goal once: title, body, milestone, sub-issues, linked PRs, last activity. Draft two
tables and **write nothing yet**.
(why: docs/why.md#a-roadmap-is-sorted-in-one-go)

**Goals to close or merge.** Only with evidence a person can check:

| Looks like | Evidence |
| --- | --- |
| finished | the merged PRs, or the code, that meet each line of *What success looks like* |
| repeated | the other goal, and which of the two says more |
| out of date | what replaced it, or the decision that ended it |

Old is not evidence. A goal nobody touched for months may only be waiting its turn.

**Goals with no milestone.** For each: the milestone you suggest, any repo it has to move to, and why
in a few words. Prefer an open milestone. Suggest a new one only where two or more goals share an
outcome a visitor, manager or editor would name. **No fit → say "leave it"**, which is a good answer.

- A milestone belongs to one repo, and so do its goals. Moving a goal means transferring it.
- **Only a goal with no sub-issue and no open PR can be transferred.** Otherwise suggest a milestone
  in the repo it is in, or leave it.

Show both tables in one message, with links. Then ask once: `Apply all (Recommended)`,
`Let me change some`, or `Skip`. On a change, redraft the tables and ask again. On the yes, re-read each goal and leave out any that moved since or carries `labels.lock`,
then:

```bash
gh api "repos/$ORG/<home>/milestones" -f title="<name>" -f description="<one line>"   # a new one
gh issue transfer <n> "$ORG/<home>" --repo "$ORG/<repo>"                              # before the milestone
gh issue edit <n> --repo "$ORG/<home>" --milestone "<title>"
gh issue close <n> --repo "$ORG/<repo>" --reason completed --comment "<the evidence>"
gh issue close <n> --repo "$ORG/<repo>" --reason "not planned" --comment "<what replaced it>"
```

A repeated goal's own decisions and open questions go into the goal that stays, as a diff shown with
the tables. Then carry on with the open questions, or stop there if the person is done.

## 3. Read each goal

```bash
gh api "repos/$ORG/$REPO/issues/$N" --jq '{body, updated_at, labels: [.labels[].name]}'
gh api "repos/$ORG/$REPO/issues/$N" --jq .body | node "${CLAUDE_PLUGIN_ROOT:-<claude-workflow>/workflow}/skills/groom-roadmap/parse-questions.mjs"
```

The parser returns each question with its options, its recommendation, its `Reopened` line, and
any `only if` condition. Read the rest of the body for context: `## Decisions`, and the Technical
notes block. Read the thread only since the last bot or `roadmap.settledMarker` comment, for a
person reopening something there.

Keep `updated_at`. Step 7 compares it.

## 4. Brief

Five lines at most per goal, before its questions:

1. Its link and title.
2. The goal, in one line.
3. What waits on these answers: its `implement`, and any ticket it blocks.
4. Which questions reopen an earlier decision, and what was chosen then.
5. Which questions are conditional, and on what.

## 5. Ask

- **One `AskUserQuestion` per round**, up to four questions, from one goal or several.
- **Each question stands alone.** The person may see only the dialog, never the brief above it.
  So its text carries, in plain words and three or four sentences:
  - the goal it belongs to, as `repo#N` and a short title;
  - what the choice decides, from the question's own context and the body around it;
  - why it matters: what it changes, and what waits on it;
  - the earlier answer it reopens, or the answer that made a conditional question apply.

  Then the question itself, word for word. Its `header` names the goal and number, such as
  `SC#902 Q3`.
- **Condense, never change.** An option's label is its own short label. Its description is its
  consequence, as a pro and a con in two sentences at most. The full text is behind the link.
- **Mark the earlier answer.** The option the `Reopened` line names gets `(your previous)` after
  its label, whether or not it is also `(Recommended)`.
- **More than four options** → ask the recommended one, the previous one and the next most
  likely. Name the rest in the question.
- **A conditional question** is asked only when its condition holds. Otherwise it stays as it is.
- **A free-text answer** is one of two things:
  - **A question back**, such as "is this built in?" — find the fact: code, docs, the web, or a
    `Task` subagent for anything large. Explain only what the choice turns on, then ask the
    same question again with the options the finding changes. A fact is yours to settle, never theirs.
    (why: docs/why.md#experiments-answer-facts)
  - **An answer** — record it in their words, with a one-line summary for `## Decisions`.
- **"Skip"** leaves a question exactly as it is.

## 6. Draft one change

For each goal touched:

- **Each answered question**: remove it from `## Open questions`, and add
  `- **<question>** → <answer> (<login>, <YYYY-MM-DD>)` to `## Decisions`. The answer is the chosen
  option's label and its consequence, in plain language. Keep the remaining questions' numbers,
  because `only if` conditions and replies name them.
- **What the answers change elsewhere**: the lines under `## What success looks like`, the costs,
  `## Not included`, and the Technical notes block in shared-format-ticket's notes style. Change the
  fewest lines that keep the goal true.
- **Other goals** an answer changes: their bodies and their `Blocked by:` relationships,
  drafted the same way. Never edit an implementation ticket here — `loop-write-ticket` is its one
  author. When answers change a planned goal's children, name them, and offer step 8's
  `@sydevs-bot revise` on the goal instead of `implement`: its review requests the replan.

Show the whole change at once: a short diff per ticket, then every relationship to add or remove.
Ask `Write these changes (Recommended)`, `Change something`, or `Discard`. On a change, redraft and
ask again.

## 7. Write

Per ticket, on the yes:

1. **Re-read it.** If `updated_at` moved, or it now carries `labels.lock`, write nothing to it. Say
   so, re-read, and redraft that ticket.
2. **Write the body** in one call:
   ```bash
   gh api -X PATCH "repos/$ORG/$REPO/issues/$N" -F body=@<draft file>
   ```
3. **Relationships**: `gh issue edit <n> --repo "$ORG/$REPO" --add-blocked-by <url>` or
   `--remove-blocked-by <url>`. Write the `Blocked by:` line too (shared-format-ticket).
4. **One comment**, opening with `roadmap.settledMarker`, then
   `Answered in the terminal by @<login>:` and one line per answer, with free text quoted. **No bot
   mention**, so no session starts. A later revise reads it as already applied.

## 8. Hand over

A goal with no unticked question left can be built. Ask:

> All questions on sydevs/SahajCloud#902 are settled. Post `@sydevs-bot implement` as you now?

On a yes, post exactly that comment. It is the authorisation. When the answers changed a planned
goal's children, offer `@sydevs-bot revise` instead, so the review replans them first. Those two
are the only verbs this skill posts.

## Hard rules

- **Never answer for the person.** A recommendation is not a decision, and silence is not an answer.
- **Never close, move or group a goal** outside the tables the person said yes to.
- **Never write a body you have not shown as a diff**, or one that changed since you read it.
- **Never write to a goal while `labels.lock` is on it.**
- **Never post a bot verb** except `implement`, or `revise` for a replan, and only on an explicit yes.
- **Never put technical detail outside the Technical notes block.** Decisions stay plain language.
- **Never write a label, a Status, or an assignee.** The dispatcher does.
