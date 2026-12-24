# How the loop works

For someone changing the loop, or asking why it did something. [The README](../README.md) has what
everyone needs: the words you can say to it, and what each status, label and nightly check means. Why a
rule exists is in [why.md](why.md), cited from the rule itself.

## From an idea to a release

```
 ROADMAP — needs a decision, or spans repos           DIRECT — a bug or one repo's change

 a goal is filed: /workflow:file-ticket, the          /workflow:file-ticket
 public "Suggest a goal" form, or the weekly               │
 review's own proposal                                     ▼
      │                                               write-ticket writes the spec
      ▼                                                    │
 revise-roadmap ⇄ you answer: @sydevs-bot revise 1A        │
 (the build plan, one line per repo, is in its notes)      │
      │                                                    │
      ▼                                                    ▼
 you: @sydevs-bot implement                           you: @sydevs-bot implement
      │                                                    │
      ▼                                                    │
 implement-roadmap files one ticket per repo,              │
 approved by that same verb                                │
      │                                                    │
      ▼                                                    ▼
 implement-ticket builds the set in one session       implement-ticket builds it in one session
      │                                                    │
      └──────────────────────────┬─────────────────────────┘
                                 ▼
     draft PR(s) ─► review-pr, beside CI ─► address-review ─► green ─► ready ─► you approve ─► GitHub merges
                                 │                         (a consumer merges after its producer)
                                 ▼
     a goal's last child closes ─► revise-roadmap verifies it ─► goal closed, or Awaiting
```

Every skill named here starts with `loop-`: `loop-implement-ticket`, and so on.

- **Anyone can suggest a goal** through the public form. Nothing runs on it until a member says
  `@sydevs-bot revise`. The author's later replies are read then, but never start a session.
- **`implement` on a goal** files at most one ticket per repo and approves them all. The ones that are
  free are built together, in one session. One that is blocked starts by itself when its blocker closes.
- **`implement` is refused** while the ticket has an unticked open question.
- **A session near its deadline** pushes, says what remains, and asks for the next one, which starts at
  once. A pull request opens only when every criterion is met.
- **A change you ask for in review** is built on that pull request and written into the ticket. The loop
  proposes a separate ticket only as options for you to choose from.
- **When a goal's last ticket closes**, the loop compares what shipped with what the goal asked for. It
  closes the goal, or names the gap.
- **A hold withdraws the approval. A blocker keeps it.** So a held ticket comes back to you, and an
  approved one starts when its blocker closes.

**How it asks you to decide.** Numbered options, with one recommended. Answer `@sydevs-bot revise 1A`, or
in your own words:

```markdown
- [ ] **1. Should old atlas links redirect permanently?**
  - **A — Permanent redirect (recommended):** links in old emails keep working.
  - **B — Temporary until 2027:** the old paths can be reused later.
```

**Declining a suggestion:** close it as *not planned*.

## On a pull request

- **Only the repo's required checks count.** A red preview deploy is noted, and starts nothing except one
  repair per push of a failed Railway preview.
- **A fix lands on your branch.** On a branch not named `claude/*`, the session pushes to a relay branch
  and GitHub Actions moves yours to it. Pull before your next push.
- **It never stacks a pull request on another.**
- **`Ardnived`'s own** are approved by the loop once the checks are green and its review has run, but it
  never turns on auto-merge there.
- **Small changes skip steps.** A tiny one skips the review (`review.skipWhen`). One of only translations
  (`translationOnly`) skips it too, and one of only docs (`docsOnly`) is approved without a person.
- **A contract file that SahajCloud changes** is copied to each repo that uses it, with no ticket.

On a pull request from someone the loop does not work for, it answers when mentioned and builds nothing.

## The automated skills

| Skill | Starts on | Produces |
| --- | --- | --- |
| `loop-revise-roadmap` | a new goal, `revise`, a hold with a reason, a goal's last ticket closing | a goal in plain language with its decisions as options, or the check of what shipped |
| `loop-implement-roadmap` | `implement` on a goal | one ticket per repo, in merge order |
| `loop-write-ticket` | `revise` on a ticket, a hold with a reason | the ticket rewritten, or an answer from the code |
| `loop-implement-ticket` | `implement`, or an approved ticket's blocker closing | a draft pull request |
| `loop-review-pr` | a pull request opening, once, beside its CI, or `review` | one code review |
| `loop-address-review` | a review, a thread reply, or `revise` | a commit per request, or a reply that disputes a fact, and a CI fix when CI is red too |
| `loop-fix-ci` | a failed required check, up to three times | one fix, or a comment naming the log line |
| `loop-resolve-conflicts` | a conflict, once per push | `main` merged in |
| `loop-translate-sync` | a contract sync that owes translations | the machine translations |
| `nightly-run` | 08:00 UTC | that night's check, as in the README |

Each run writes one comment on the day's `ops-journal` issue in this repo.

## Stopping it

To set it up on a new account, follow [routine-setup.md](routine-setup.md). To stop it, narrowest first:

- **Remove `bot:working`** from an item. Its session checks the label before each write and push,
  and stops. The dispatcher then re-derives the item, so a verb still pending can start it again.
- **`dispatch.enabledHandlers`** in `loop-config.json`: a list of the handlers allowed to fire
  (`null` = all).
- **`BOT_DISPATCH`** org variable: `dry` logs every plan and writes nothing. `off` runs nothing.
- **Pause the routines** at claude.ai/code/routines. That stops every session. Fires fail, read
  Pending, and retry later.
