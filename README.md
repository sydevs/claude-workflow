# claude-workflow

How the [sydevs](https://github.com/sydevs) team works with
[Claude Code](https://claude.com/claude-code). It has two halves:

- **Commands** you type in Claude Code on your laptop, to start, show and ship a change.
- **The loop**, a set of cloud sessions that pick up approved tickets and look after open pull
  requests while you do something else.

It covers **SahajCloud**, **SahajAtlasWeb**, **WeMeditateWeb**, **SahajAtlasWordpress** and this repo.
In WeMeditateApp the commands work too, but the loop does not run there: a person reviews and merges
each pull request, and a change is shown on the Simulator or in Widgetbook, not by a link.

## Set up your laptop

You need a GitHub login in the `sydevs` organization, Claude Code, and [Homebrew](https://brew.sh).

```bash
brew install gh && gh auth login
mkdir WeMeditate && cd WeMeditate
gh repo clone sydevs/claude-workflow
./claude-workflow/workspace/setup.sh
```

The script clones the other repos, links the files they share, installs our two plugins, and lists what
is still missing: a tool, a secret, a sign-in. Run it again whenever you like. It never changes a repo
you already have. Ask `Ardnived` for the secrets it names.

Then open `WeMeditate.code-workspace` in VS Code, start Claude Code, and pick one of the
commands above the prompt.

## Which command, when

| You want to | Type |
| --- | --- |
| Change something small, or fix a bug | `/workflow:start-change the map flickers when zooming on Safari` |
| Build something larger, and agree on it first | `/workflow:start-feature let visitors save a class for later` |
| Look at, or carry on with, an open pull request | `/workflow:continue-pr <link>` |
| Put up a branch you built another way | `/workflow:finalize-pr` |
| Merge pull requests that are done | `/workflow:land-prs` |
| Write something down for later, or for the loop | `/workflow:file-ticket add a search box to the events list` |
| Answer open questions, and tidy the roadmap | `/workflow:groom-roadmap` |
| Finish for the day | `/workflow:cleanup` |

You don't need to explain how to work. Each command already makes its own copy of the code, asks you
only real decisions, and shows you links to the running change.

### The status row

The row above the prompt comes from our own `sydevs-status` plugin. In a new session it offers the commands
that start work, and `/workflow:file-ticket`: press one to put it in the prompt box. After that it has one
line for each of this session's pull requests and unpushed branches, with what needs you on top (●).

| Status | What it means |
| --- | --- |
| ● `ready to merge` | Approved. Press its name, and merge it on GitHub |
| ● `needs approval` | Waits for a person's review |
| ● `check comments` | `sydevs-bot` answered a comment. Read it, and resolve the thread |
| ● `not pushed` | Work that is only on your laptop. Press **Push for review** |
| ● `paused` | The loop leaves it alone until someone takes the `paused` label off |
| ○ `sydevs-bot working` | The loop is on it now |
| ○ `sydevs-bot queued` | It is the loop's turn: a review, a fix or a conflict |
| ○ `CI running` | GitHub is running its checks |
| ○ `merging` | Approved, and GitHub merges it |
| ○ `no PR` | A branch with a server running, and nothing to push |

Where the loop does not run, or gave the pull request back to you, you can also see ● `CI failed`,
`has conflicts` and `draft`.

A line ends with links to what is running: `preview` (deployed), `local` (your dev server) and
`storybook` (your component library). In VS Code they open in its own browser; sign in to GitHub there
once. A button shows only when it has work, with how much: **Clean up (3)**.
`/workflow-help` lists every command.

## The loop

The loop is a Claude Code session in the cloud that writes on GitHub as
[`sydevs-bot`](https://github.com/sydevs-bot). It does one job at a time, then stops. It builds a
ticket when someone asks it to, and looks after every open pull request.

> **A draft is the loop's turn. Ready is a person's turn.**

1. **You push.** Every pull request opens as a draft, whoever made it.
2. **The loop works on it.** It fixes failing checks and conflicts, reviews the code once, and answers
   the review. You don't need to watch.
3. **The loop marks it ready** and asks for a review. From here it is a person's turn.
4. **A person reviews it.** Each comment they leave on the code goes to the loop, which changes the code
   and replies. An open thread is the loop's turn unless the loop spoke last.
5. **It merges** once it is approved, every thread is resolved and the checks are green. `Ardnived` turns
   on auto-merge for their own pull requests. Everyone else's has it on already.

**If you turn a ready pull request back into a draft**, the loop takes it as its turn again: it repairs
what is broken, then marks it ready again. To keep the loop away instead, say `@sydevs-bot hold`.

## Asking the loop for something

Start a comment with `@sydevs-bot` and one of these words.

| Say | On a ticket | On a pull request |
| --- | --- | --- |
| `implement` | Approves it. The loop builds it and opens a pull request. | — |
| `revise <what to change>` | Rewrites the ticket. `revise 1A 2B` answers its numbered questions. | Changes the code and replies. `fix` and `address` mean the same. |
| `review` | — | Reviews the code again. |
| `hold` | Puts it away until later: `hold 3 weeks`, `hold until 2027-02-01`, `hold until sydevs/SahajCloud#632`, or `hold until legal signs off`. | Pauses the loop there until you remove the `paused` label. |
| `approve` | — | Only for `Ardnived`, on their own pull request: accepts what the loop last pushed. |

- **No word at all** means `revise`.
- **A comment without `@sydevs-bot` does nothing.** A code review, or a reply in a review thread, needs no
  mention.
- **You never ask for a failing check or a conflict to be fixed.** The loop does that by itself. A
  conflict waits until `main` has been quiet for ten minutes, so several merges are handled at once.
- **It listens only to the people listed below.** Anyone else's comment starts nothing.

## What the statuses and labels mean

Every ticket and pull request has a **Status** on the [project board](https://github.com/orgs/sydevs/projects/2).
The loop sets it, so moving a card by hand does nothing.

| Status | Means | What moves it on |
| --- | --- | --- |
| **Awaiting** | A person's turn. The loop's newest comment says what for. | Your answer, review, or a word from the table above. |
| **Blocked** | Waits for another ticket. | That ticket closes. |
| **Hold** | Waits for a date. | The date passes, or someone says `implement`. |
| **Pending** | The loop's turn, or GitHub's: a build about to start, checks, the merge queue. | Nothing to do. If it gets stuck, it comes back to you with the reason. |
| **Working** | A session is on it now. | The session ends. |
| **Done** | Closed, or a ticket whose pull request is open. | — |

| Label | Means |
| --- | --- |
| `bot:working` | A session is on it. Removing the label stops that session. |
| `paused` | The loop leaves this pull request alone, and takes auto-merge off it, until a person removes the label. |
| `proposal` | The loop suggested this ticket, and nobody has answered yet. |

## What runs each night

One check of the code every night at 08:00 UTC. What it finds becomes a ticket or a small pull request.

| Night | Checks |
| --- | --- |
| Monday | Library updates one week, and the next week whether the repos still agree on what they share |
| Tuesday | Risk. One each week: bugs, security, error handling, missing tests |
| Wednesday | Errors that visitors hit in production |
| Thursday | Experience. One each week: speed, accessibility, translations, consistency, search engines |
| Friday | Writes the changelog and opens the release pull request |
| Saturday | Tidiness. One each week: needless complexity, comments, unused code, wrong docs, a library that could replace our code. Every week: whether a shortcut noted in the code is now due to be fixed |
| Sunday | How the loop itself did this week, and what to change about it |

A serious security alert in a library doesn't wait for Monday. It is checked every day.

## Who does what

| Who | Role | Does |
| --- | --- | --- |
| [`Ardnived`](https://github.com/Ardnived) | Owner | Is asked to review and approve every pull request. Decides what goes on the roadmap. Holds the secrets. |
| [`LeonardoSforza`](https://github.com/LeonardoSforza) | Developer | Builds changes, files tickets, asks the loop, reviews with comments. |
| [`antontcymbal`](https://github.com/antontcymbal) | Designer | Designs and changes screens, files tickets, asks the loop, reviews with comments. |
| [`sydevs-bot`](https://github.com/sydevs-bot) | The loop | Builds tickets that a person approved, looks after pull requests, runs the nightly checks. It approves `Ardnived`'s own pull requests for them, because GitHub won't let anyone approve their own. It never approves code it wrote. |

A new person is added to `assignment.respondTo` in [`loop-config.json`](loop-config.json).

## Read more

- [How the loop works](docs/loop.md): the path from an idea to a release, each automated skill, and how
  to stop it
- [The plugin, for maintainers](docs/plugin.md): per-repo settings, hooks, developing and testing
- [Setting up the loop on a new account](docs/routine-setup.md)
- [Changing this repo](AGENTS.md). Merging here is the deploy

## Licence

MIT. `finalize-pr/change-outline.md` is adapted from humanlayer's `visual-pr` (MIT), and
`loop-implement-ticket/ladder.md` from DietrichGebert's `ponytail` (MIT).
