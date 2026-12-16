# claude-workflow

How the [sydevs](https://github.com/sydevs) team works with
[Claude Code](https://claude.com/claude-code). It has two halves:

- **Commands** you type in Claude Code on your laptop, to start, show and ship a change.
- **The loop**, a set of cloud sessions that pick up approved tickets and look after open pull
  requests while you do something else.

It covers **SahajCloud**, **SahajAtlasWeb**, **WeMeditateWeb**, **SahajAtlasWordpress** and this repo.
In WeMeditateApp the commands load, but nothing there is set up for them, and the loop does not run.

## Set up your laptop

You need a GitHub login in the `sydevs` organization, Claude Code, and [Homebrew](https://brew.sh).

```bash
brew install gh && gh auth login
mkdir WeMeditate && cd WeMeditate
gh repo clone sydevs/claude-workflow
./claude-workflow/workspace/setup.sh
```

The script clones the other repos, links the files they share, installs the plugin, and lists what is
still missing: a tool, a secret, a sign-in. Run it again whenever you like. It never changes a repo
you already have. Ask the owner for the secrets it names.

Then open `WeMeditate.code-workspace` in VS Code, start Claude Code, and type `/workflow-help`.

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
only real decisions, shows you links to the running change, and waits for your yes before it pushes
anything you can see.

**The row above the prompt** shows this session's pull requests and what each one waits on. It also
counts what the session left on your laptop, with a button to clean it up.

## The life of a pull request

> **A draft is the loop's turn. Ready is a person's turn.**

1. **You push.** Every pull request opens as a draft, whoever made it.
2. **The loop works on it.** It fixes failing checks and conflicts, reviews the code once, and answers
   the review. You don't need to watch.
3. **The loop marks it ready** and asks for a review. From here it is a person's turn.
4. **A person reviews it.** Each comment they leave goes to the loop, which changes the code and
   replies. An open thread is the loop's turn unless the loop spoke last.
5. **It merges** once it is approved, every thread is resolved and the checks are green. The owner
   turns on auto-merge for their own pull requests. Everyone else's has it on already.

**To keep the loop off a pull request**, add the `paused` label, or comment `@sydevs-bot hold`. Remove
the label when it should carry on. Turning it back into a draft does the opposite.

## Who does what

| Who | Does |
| --- | --- |
| **Anyone on the team** | Starts changes, files tickets, answers questions, reviews with comments. |
| **The reviewer** | Approves pull requests. The owner does this today. |
| **The owner** | Approves goals and tickets for the loop, holds the secrets, and merges their own work after the loop's review. |
| **The loop** (`sydevs-bot`) | Builds approved tickets, repairs and reviews pull requests, and checks the code every night. It never approves its own code changes. |

## Asking the loop on GitHub

Start a comment with `@sydevs-bot`:

| On | Say | It will |
| --- | --- | --- |
| a ticket | `implement` | build it and open a pull request |
| a ticket | `revise <what to change>`, or `revise 1A 2B` to answer its questions | rewrite the ticket |
| a pull request | what you want, in your own words | change the code and reply |
| a pull request | `review` | review it again |

A comment without the mention does nothing. A code review, or a reply in a review thread, needs none.

## Read more

- [How the loop works](docs/loop.md): every verb, status, label and automated skill, and how to stop it
- [The plugin, for maintainers](docs/plugin.md): per-repo settings, hooks, developing and testing
- [Why each rule exists](docs/why.md)
- [Setting up the loop on a new account](docs/routine-setup.md)
- [Changing this repo](AGENTS.md). Merging here is the deploy

## Licence

MIT. `finalize-pr/change-outline.md` is adapted from humanlayer's `visual-pr` (MIT), and
`loop-implement-ticket/ladder.md` from DietrichGebert's `ponytail` (MIT).
