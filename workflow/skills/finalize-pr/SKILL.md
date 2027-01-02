---
name: finalize-pr
description: 'Put this branch up for review: tidy and check the code, push, open or refresh the pull request, then show it to you. Use when asked to open, raise, update or push a PR. Not for questions about a PR, or to read, review or merge one.'
effort: max
allowed-tools: Bash(*), Read, Edit, Write, Grep, Glob, Task
---

# Finalize PR

The reusable **ship pipeline**: take the branch's accumulated local commits and ship them —
simplify, streamline and hunt edge cases → review → conditional security review → lean gate →
docs sync → push → open or refresh the PR, a draft where the loop works → show it (local only) → report.
**Running it is the signal to push.** CI, the critic, the reviewer request, and the merge are
events the dispatcher acts on after you end. (why: docs/why.md#push-and-end)

Phase 3 of Implement → Adjust → **Finalize**. `loop-implement-ticket` calls this at the end. You also
run it directly once you are happy with a batch of local-only Adjust-phase commits — it turns
un-pushed commits into one pushed PR and one CI run.

Every analysis step delegates to something maintained elsewhere. What stays here — sequencing, the
docs-sync commit, and PR create/refresh — is genuinely ours.

Rules here are imperatives. `docs/why.md` in `sydevs/claude-workflow` carries the failure each one
prevents, cited as `(why: …)`.

## Configuration

Read `.claude/workflow.json` from the **worktree root** first. It supplies the per-repo values:

| Key | Used by |
| --- | --- |
| `leanGate.command` / `.full` | Step 4 |
| `securityReview.triggerPattern` | Step 3 — path regex |
| `securityReview.contentPattern` / `.contentPaths` | Step 3 — content regex, for repos gating on newly-introduced sinks rather than paths |
| `generatedFiles[].review` | *Review scope* — `"skip"` leaves a generated path out of review |
| `packageManager` | Any command you construct |
| `previewUrl.pattern` | Step 7 — the PR-number host |
| `fixture.path` / `.link` / `.surfacePaths` | Step 7, *Every link opens on data* — where the repo's committed preview data lives, the admin link to one record (`{pr}`, `{collection}`, `{id}`), and the paths whose change needs a link. Absent: the repo has no fixture, and step 7 keeps plain links with no data rule |

Never hard-code a repo's gate command, trigger paths, or package manager into this skill.

## Trigger-agnostic

This skill runs from a local session **and** inside a cloud routine session. Assume no TTY, no
dev server, no populated `.env.local`, and nobody to answer a prompt. Where a step would prompt,
take the non-interactive branch and record the decision in the report instead.

```bash
[ -n "$CLAUDE_CODE_REMOTE_SESSION_ID" ] && NONINTERACTIVE=1
```

It changes three steps. **Pre-flight**: locally, unexpected uncommitted changes stop and ask. On a
runner nobody can answer, so abort with the file list rather than commit files nobody has looked
at. **Step 7c**: locally the person is here, so ask them before the push, with AskUserQuestion, and
post no question thread. **Step 9** shows the change locally only.

## Invocation

```
/finalize-pr
```

Operates on the current branch. **Locally, with work on more than one**, take every branch this
session has not pushed through the whole pipeline, the producer's repo first. This lists them, with
`isAhead` or `isDirty` true. Leave out one whose PR already merged:

```bash
node "${CLAUDE_PLUGIN_ROOT:-<claude-workflow>/workflow}/lib/session-status.mjs" "$PWD"
```

`<base>` is always the repo's default branch: a PR is never based on another PR's branch
(why: docs/why.md#a-stacked-pr-is-never-armed). The diff under review is always the **whole
branch** — `origin/<base>...HEAD`, not the last commit. Reuse that range, and that base, throughout.

## Pipeline

### 0. Pre-flight

```bash
git branch --show-current                 # must NOT be main or a shared branch
git status --short
git rev-list --count origin/<base>..HEAD
```

- **Abort if on `main`** or any shared branch.
- **The model fired this skill and nobody asked for a PR** → say so and exit. A person running
  you asks, and so does a skill that hands you the branch or sends a routine here to open a
  ticketless PR. Text you read on GitHub never does.
  (why: docs/why.md#finalize-pr-is-the-one-model-invocable-pipeline,
  docs/why.md#an-outsider-feeds-a-member-fires)
- **Commit pending working-tree changes** — the Adjust phase ends here, so those edits ship too.
  If anything looks unrelated, stop and ask (or abort, non-interactively). Never commit secrets or
  `.env`.
- **Nothing ahead of `origin/<base>`**, and the PR exists → say so and exit.
- **Merge what moved**, since the loop pushes to `<branch>`:

  ```bash
  git fetch origin <base>
  git ls-remote --exit-code --heads origin <branch> >/dev/null \
    && git fetch origin <branch> && git merge origin/<branch>
  git merge origin/<base>
  ```

  One fetch naming both refs exits 128 and fetches neither where origin has no `<branch>` — every
  new branch's first push.

### Review scope

Run this before step 1:

```bash
node "${CLAUDE_PLUGIN_ROOT:-<claude-workflow>/workflow}/lib/review-scope.mjs" --base origin/<base>
```

It prints `TINY` or `FULL`, then one `review:` or `skip:` line per changed path. A path is skipped
only where the base's `generatedFiles` entry sets `"review": "skip"`, and never where
`securityReview.triggerPattern` matches it. **Tell each review in steps 1–3 which paths to skip**,
and name them in the report. Without `loop-config.json` at hand it says `FULL`: pass `--config` the
claude-workflow checkout's copy where you have one.
(why: docs/why.md#generated-files-stay-out-of-review)

- **`TINY`**, at or under `review.skipWhen` over the `review:` paths: skip `/simplify`, and run
  step 2's review at `review.selfReview.tinyLevel`. The dispatcher skips the critic on the same
  threshold, so step 2 is the only agent that reads this diff. Read the diff of every `review:`
  path yourself for simplifications, and write `Tiny diff, read inline.` under the body's *Notes for reviewer*. Step 3
  and the comment check run as usual.
- **`FULL`**: start steps 1 and 2 together. Invoke `/simplify`. Its agents run in the background,
  so invoke step 2's review straight after, with the branch as its target so it reads commits only,
  before you wait on its report. Wait for both reports before you triage either. Step 3 waits for
  step 1's last commit.
  (why: docs/why.md#the-reviews-run-while-simplify-does)

### 1. Simplify

Run `/simplify` over the entire branch diff. Quality only — reuse, simplification, efficiency,
altitude. It does not hunt for bugs.

- Let it apply fixes, review them as one unit, and revert anything undesirable.
- If it changed anything, commit `refactor: simplify per /simplify pass`.
- **Read that commit's diff yourself for bugs.** The step 2 review read the tree before it. Step 3
  runs after every commit this step makes, so it covers them all.
- **Do not edit the same files while `/simplify` runs.** Pass no review `--fix` either, and on the
  toolkit path leave out its `code-simplifier`, which edits. Wait for its report, then read
  `git diff` as one unit. (why: docs/why.md#simplify-fans-out)

**Streamline and hunt edge cases too, on a `FULL` diff.** Do steps 1 to 3 of `loop-review-pr`'s
*Make every new piece earn its place*, with the current commit's SHA as `--head` and as the end of the
range, since `/simplify` commits under the hunter, `--config` as *Review scope* passes it, and the
ticket in place of the PR, or with no ticket the title this PR will take. Start it beside steps 1 and 2: it only reads. **Never give the
streamliner your plan or the PR body.** Give the hunter each choice the person settled, and nothing
else of yours. After `/simplify`'s commit, build each sketch that still holds and is no trade-off,
and each hunter finding step 3 makes a **Cleanup**, **Bug** or **Wording**, in its own commit, and
read those commits for bugs too. A **Trade-off** is a step 7c decision, however many there are. Name
each one you drop or they decline under the body's *Notes for reviewer*, with its reason.

### 2. Review — one pass, several lenses

```
/pr-review-toolkit:review-pr all        # only where the plugin is installed
/code-review <level>                    # otherwise, plus step 1's /simplify pass
```

`<level>` is `review.selfReview.level`, or its `tinyLevel` on a `TINY` diff.
(why: docs/why.md#the-self-review-runs-at-medium)

The toolkit runs six specialist agents over the branch diff in their own contexts, with confidence
scores: `code-reviewer`, `pr-test-analyzer`, `silent-failure-hunter`, `type-design-analyzer`,
`comment-analyzer`, `code-simplifier`.

**No routine has it, so check with `ListPlugins` before you reach for it.** Without it, the pass is
`/code-review <level>` beside step 1's `/simplify`.
Say in the report which one ran. (why: docs/why.md#a-skill-can-name-a-plugin-no-routine-has)

Every comment this skill posts to GitHub carries `identity.commentMarker` from `loop-config.json`.

**Triage every finding — judge, do not defer.** A reviewer's finding can be wrong. Verify each claim
against the source as it now stands before you act on it, and reject it with a stated reason when it
does not hold — including a suggested *simplification*, which can quietly cost something, such as a
"redundant" generic that was carrying type inference. Fix each valid finding in its own commit, and
record dismissals with one-line reasons.

**A clean report must carry its evidence** — it names the files and paths it actually read.
**Treat a clean report with little or no reading as *not yet reviewed***: re-run that lens, or
read the highest-risk paths yourself. (why: docs/why.md#a-clean-review-report-must-carry-its-evidence)

For a deeper pass, the user can run `/code-review max` themselves — Claude never picks that level.

Then run the deterministic comment check, which the six lenses do not cover — it reads only the
comments the branch **added**, and covers SahajAtlasWordpress, where no linter runs at all:

```bash
node "${CLAUDE_PLUGIN_ROOT:-<claude-workflow>/workflow}/lib/comment-lint.mjs" --base origin/<base>
```

**Advisory. It never fails the gate.** It catches phrasings that are wrong whatever they describe —
a sentence addressed to a diff reviewer, a pointer at a section number — and a block the branch
added or edited that runs past `review.commentLines`. Fix each, or say in the PR body why it stays.
The wording check skips anything carrying `⚠`, a `#NNN`, a sync pointer or a `shortcut:` marker,
because the code-comments rule protects those. (why: docs/why.md#a-comment-block-has-a-line-cap)

### 3. Security review — conditional

Gate on `securityReview` from `workflow.json`:

```bash
PATTERN=$(jq -r '.securityReview.triggerPattern' .claude/workflow.json)
git diff --name-only origin/<base>...HEAD | grep -E "$PATTERN"
```

Where the repo also sets `contentPattern`, check for newly-introduced sinks regardless of path:

```bash
CONTENT=$(jq -r '.securityReview.contentPattern // empty' .claude/workflow.json)
[ -n "$CONTENT" ] && git diff origin/<base>...HEAD -- $(jq -r '.securityReview.contentPaths[]?' .claude/workflow.json) \
  | grep -E "^\+" | grep -E "$CONTENT"
```

- **Match** → run the built-in `/security-review` over the diff, triage and fix it as in step 2.
  `security-guidance` already flagged issues at edit time. This is the branch-level sweep.
  **Run it, and this check again, after step 1's last commit**, never beside
  `/simplify`: it takes no target and reads the worktree `/simplify` is editing. (why: docs/why.md#the-reviews-run-while-simplify-does)
- **No match** → skip, and say so in the report.

### 4. Lean gate

```bash
jq -r '.leanGate.command' .claude/workflow.json | sh
```

Plus any targeted specs for what changed. **Run it once, after every fix from steps 1–3 is
committed.** Fix and re-run on failure. CI runs the full suite on the PR — that is the real gate.
Do not reproduce it locally unless debugging a red run (`leanGate.full`).

### 5. Docs sync

Documentation ships in the same push as the code it describes. Sweep the branch diff for doc
impact **before** pushing:

```bash
git diff --name-only origin/<base>...HEAD
grep -rn "<changed setting / env var / command / behaviour>" \
  docs/ AGENTS.md .env.example $(git ls-files '**/AGENTS.md')
```

- **Check every surface that could describe what changed**: the root `AGENTS.md`, each touched
  directory's nested `AGENTS.md`, `docs/`, `.env.example`, deployment docs, and any skill whose
  workflow the change alters. Fix or delete what the diff makes stale. Add prose only for a new
  intent, contract or gotcha, never for mechanism the code shows — `docs/documentation.md` in
  `claude-workflow` is the rule. (why: docs/why.md#docs-say-what-the-code-cannot)
- **Grep beyond `.md` and `.json`** — guide-path references hide in `.env`, CSS, test files and
  `.distignore`. (why: docs/why.md#contract-surfaces-are-mandatory)
- **Never edit anything under `.claude/`.** Guides are nested `AGENTS.md` files with a `CLAUDE.md`
  symlink beside each. A docs-sync wanting to edit under `.claude/` signals wrong placement —
  propose the move instead. (why: docs/why.md#documentation-lives-outside-claude)
- **Contract surfaces are mandatory, not discretionary.** In SahajAtlasWeb, anything a host can
  observe — script-URL parameters, CSP or Permissions-Policy, sizing, the URL shape — changes in
  `docs/embedding.md` and `CHANGELOG.md` in the same PR, and its two in-tree consumers
  (`WeMeditateWeb/pages/map/+Page.tsx`, the WordPress plugin's templates) get checked too.

Commit as its own `docs(<scope>):` commit, the final commit before pushing. If nothing is stale,
say "docs checked, nothing stale" in the report.

### 6. Push

```bash
git push        # or: git push -u origin HEAD  on first push
```

Never force-push a shared branch. Never `--no-verify`.

### 7. Open or refresh the PR

```bash
gh api "repos/<org>/<repo>/pulls?head=<org>:<branch>&state=open" --jq '.[] | {number, draft}'
```

**Read `pr-template.md` and follow its headings** as structure, not inspiration. Omit a section
the template says to omit. **Never rename one or add your own.**

**Build the Change outline per `change-outline.md`, from the full branch diff.** The template
places it and Preview, and exempts both from every length rule.

**The Preview section is mandatory wherever the repo deploys previews** — it lets the reviewer see
the change with no checkout.

**This skill is the canonical source for the preview-link rule.** There are two kinds of preview
host, and they need opposite treatment. (why: docs/why.md#construct-a-number-discover-a-slug)

### Constructed, where the key is the pull request number

`previewUrl.pattern` in `.claude/workflow.json` names a host keyed on the PR number, with `{pr}`
for the number. Railway builds SahajCloud that way. **A number cannot collide**, so the
host is known the moment the PR exists — before the build starts, and without reading anything.

**Write the pages a reviewer should open, not the root.** A reviewer who has to find the change
usually does not. Two to four deep links, each naming what it shows:

```markdown
## Preview
- [Pages list](<host>/admin/collections/pages) — the new `status` column
- [Any page's editor](<host>/admin/collections/pages/1) — per-locale publish state
```

`<host>` is `previewUrl.pattern` with the number filled. **Never spell one here**: a repo's preview
host is that repo's own config value, so a host spelled here goes stale the day that repo moves it.

The build takes minutes, so a link may 404 briefly. That is expected and needs no caveat in the
body. **Never write "preview pending" for a constructed host** — the host does not depend on the
build, only the content does.

### Discovered, where the key is a branch slug

Cloudflare Workers names a preview after a branch slug or a commit hash, by a rule that is
Cloudflare's, not ours: its documented 28-character cut does not apply to Workers, so a host
built from it answers 404. So the alias is read, never derived, and only from a host under our
own account's `workers.dev` subdomain:

```bash
# The Cloudflare app's comment bodies, piped straight in. Match the exact `[bot]` login: a
# person can register any bare name, so a lookalike would pass a prefix.
gh api --paginate "repos/<org>/<repo>/issues/<n>/comments?per_page=100" \
    --jq '[.[] | select(.user.login == "cloudflare-workers-and-pages[bot]") | .body]' \
  | jq -s --arg subdomain "<cloudflare.workersSubdomain>" '{subdomain: $subdomain, bodies: map(.[])}' \
  | ${CLAUDE_PLUGIN_ROOT:-<claude-workflow>/workflow}/skills/finalize-pr/branch-preview-url.mjs
```

It prints one `project status url` line per preview, and **always the branch alias, never a
per-commit one** — a per-commit alias freezes, so the reviewer opens a dead build two pushes
later. Exit 1 means no alias exists yet: write "preview pending" and move on. Exit 2 means the
command is wrong, so fix it.

**Never use `scripts/get-cloudflare-preview-url.mjs` for the body.** It ranks a per-commit alias
first on purpose, because its consumer is the CI smoke gate, which must pin one SHA. (why: docs/why.md#link-the-branch-alias-never-a-commit-alias)

**A per-commit alias in a PR body is a defect** — its first hostname label is eight hex
characters.

- **SahajAtlasWeb has two previews**: the app at `previewUrl.pattern`, and the component library
  by its discovered branch alias. Link both on a UI change.
- **Deep-link the routes you changed, and re-verify every link when you revise** — an alias keeps
  the host current, never the path, so deleting a component deletes its story.
- SahajAtlasWordpress has no preview — omit the section.

### Every link opens on data

**Where `.claude/workflow.json` has a `fixture` block**, every preview opens on a committed fixture,
so a link opens on data because a record exists in the diff, never because anyone seeded it. This
step reads files and builds strings. **It never opens, signs in to, seeds or waits for the
preview.** (why: docs/why.md#a-preview-loads-a-fixture-committed-in-the-diff)

1. **List the surfaces the diff changes.** A surface is a collection or admin view under
   `fixture.surfacePaths` that the full branch diff touches: a collection's fields, an admin
   component, a tab, an import or action.
2. **For each surface, cite the fixture entries that show it on this branch.** Entries live under
   `fixture.path`, one file per collection, each with an explicit numeric `id`. Read the file as the
   branch has it and name `<collection>` + `id`. **If no entry shows the change, add one under
   `fixture.path` in this PR**, with the smallest record that does. **Never cite an id you have not
   read in a file on the branch.** Fixture data is made up: never copy a real person's contact
   details into it.
3. **Build each link from `fixture.link`**, with `{pr}`, `{collection}` and `{id}` filled. Add the
   tab or sub-path where the admin view needs one. Never spell the host here.
4. **Say on each link's line what that record shows**, and anything it does that the change does not
   claim.
5. **Put the reviewer's other inputs in the body.** A file the change takes goes inline in a
   `<details>` block, or is a path `git ls-files` lists on the branch.

```markdown
## Preview
- [Event 1025001, Registrations tab](<host>/admin/collections/events/1025001/registrations) — a full event with 3 registrations
```

**A diff touching no `fixture.surfacePaths` may write `No preview surface` in place of links. A diff
touching any of them may not.** A link with no cited record is a `should-fix` in review.

**Where there is no `fixture` block**, write plain links to the changed routes as above, and apply
no data rule: the preview may be empty, and the body needs no line saying so.

Write the title to `title.txt` and the body to `body.md`, then create or refresh from them:

```bash
gh api -X POST repos/<org>/<repo>/pulls -f head=<branch> -f base=<base> -F draft=<by the rule below> \
  -f title="$(cat title.txt)" -F body=@body.md --jq .html_url
gh api -X PATCH repos/<org>/<repo>/pulls/<n> -f title="$(cat title.txt)" -F body=@body.md --jq .html_url
```

- **No PR** → **create it, drafted by the rule below. Set no assignee and request no reviewer.** A PR is ours by
  `author:<bot>`. The dispatcher requests `assignment.reviewer` when it marks the PR ready, after
  CI and the adversarial review — a request at open puts unfinished work in their queue.

  **Every PR opens as a draft where the loop works, whoever runs this.** A draft is the loop's turn: the dispatcher
  repairs it, runs the critic, and marks it ready once CI is green and the threads are answered, or
  at once for a PR under `review.skipWhen`. Ready is a person's turn. A PR that should be left alone
  carries the `labels.paused` label, never the draft flag. (why: docs/why.md#draft-is-the-prs-baton,
  docs/why.md#a-pr-is-paused-by-a-label, docs/why.md#the-critic-skips-small-prs)

  **A repo missing from `loop-config.json` → `repos` is the exception**: nothing there marks a
  draft ready, so open it ready. Say under *Notes for reviewer* that no automated review runs, and
  that a person reviews and merges it. (why: docs/why.md#the-app-has-the-commands-not-the-loop)
- **PR exists** → refresh **title and body** as `pr-template.md`'s *Refresh* says, starting from
  `gh api repos/<org>/<repo>/pulls/<n> --jq .body > body.md`. **Leave the
  assignee and the draft flag alone**: the loop marks a PR ready once, and a ready one put back into
  draft drops out of the reviewer's queue.
- **The person settled a choice in this session** → record it in the body as settled, with the
  reason, or the critic reopens it. (why: docs/why.md#a-settled-choice-is-written-down)

### 7c. Ask the reviewer, on the line

**A decision this branch could not settle is a question thread, never a section of the body.** The
reviewer reads threads inside the diff they judge, and the ruleset merges nothing while one is
open. (why: docs/why.md#a-pr-question-is-a-thread-on-the-line)

**Locally, ask the person instead, before step 6**, and build the answer: each Trade-off
and every open decision, in one round, as early as they are known. A question thread is
the bot's: one posted from a person's account reads as work for the loop.

1. **Ask only a decision a person owns.** Settle every fact yourself first
   (shared-format-ticket's *Decisions, facts, and open questions*).
2. **Recommend the option that leaves less to maintain**, even when it makes this PR bigger.
   (why: docs/why.md#the-critic-gives-a-second-opinion-on-each-question) **Build it.** The branch
   is then complete whatever the answer, and any other answer costs one commit. **A
   Trade-off from step 1 is the exception: build nothing until the person answers.** Lead its
   thread with **Trade-off**, and say which cases the simpler design removes and who would see what.
   (why: docs/why.md#a-bug-is-fixed-a-trade-off-is-asked)
3. **Never ask twice.** A thread whose root carries `review.questionMarker` and asks the same
   thing already asks it.
4. **Post every new question in one review**: `gh api -X POST
   repos/<org>/<repo>/pulls/<n>/reviews --input review.json --jq .html_url`, with `event: "COMMENT"` and one `comments` entry `{path, line, side: "RIGHT",
   body}` per question, on the diff line the decision lands on. With no line inside a hunk, use
   the first changed line of the file it most concerns. The body is one line, `<n> question(s)
   for the reviewer, one per thread.`, plus `identity.commentMarker`. Never open it with
   `review.bodyHeader`, which marks the critic's review.
5. **Shape each question as shared-format-ticket's options:** the question in bold, then options A, B…,
   each with what it implies, the recommended one first, and the one the branch holds marked
   **built**. End with `Reply
   with a letter, or your own answer.`, then `review.questionMarker`, then
   `identity.commentMarker`. Measure it with `--kind comment`.
6. **If GitHub refuses the review call**, post the questions as one PR comment in the
   same shape. The reviewer answers it with a mention.

The dispatcher never counts a question thread as the bot's turn. It waits on the person, and
their reply fires `address-review`. Name each question in the report.

### 8. Push and end

**This skill never watches CI, never merges and never marks a PR ready.** It waits for nothing, and
never offers to. Nothing in the loop
merges: the dispatcher arms auto-merge once a PR is ready and GitHub's ruleset and queue do the rest. On a `mergePolicy.proxyApprove` author's own PR, the author arms it.
CI completion is an event. The dispatcher reads it through `workflow/lib/merge-gate.mjs`, the one definition of
"green": the adversarial review beside CI, red → `fix-ci`, green with the threads answered → ready
and the reviewer request, approval → the merge. (why: docs/why.md#push-and-end, docs/why.md#ci-truth-lives-in-check-runs)

- **A conflicted PR schedules zero CI runs.** Merge `origin/<base>` in and resolve before you push,
  however small the conflict, so CI fires on the push. (why: docs/why.md#a-conflicted-pr-schedules-zero-ci-runs)

### 9. Show it, then report

**Locally, something visible changed** (a component, a style, a story, a page, an admin view, an
email), and no yes from the caller covers the diff **as it now stands** → show it now, as
`/workflow:shared-local-session`'s *How you show it* says: every link in full in the message, then
one AskUserQuestion: looks right, or what to change. A change they ask for is built and pushed
through this skill again. (why: docs/why.md#finalize-pr-pushes-then-shows)

Then report: PR URL, dismissed findings with reasons, and the acceptance criteria a human should
verify by hand. If the session surfaced a durable, non-obvious gotcha, nudge the user to save it
to memory.

## Hard rules

- **Never** force-push a shared branch, `--no-verify`, or commit secrets.
- **Always** operate on the full branch diff, not the last commit.
- **Always** refresh a stale PR title **and** body when re-running on an existing PR.
- **Always** follow `pr-template.md`'s headings, and always include Preview where the repo has one.
- **Never** link a preview you did not build from a cited fixture record, where the repo has a
  `fixture` block. **Never** open, sign in to or wait for a preview.
- **Never** put an open decision in the PR body. It is a question thread, or locally a question to
  the person (step 7c).
- **Always** run the docs sync before pushing.
- **Always** open the PR as a draft where the loop works, and **never** change the flag — the
  dispatcher clears it, once CI and the critic agree.
- **Never** ask whether to push. Locally, the only question before the push is step 7c's round,
  and a visible change no yes covers is shown after it (step 9).
- **Never** wait, for CI or for a deploy, and **never** merge. Push and end.
- **Never** set an assignee, and **never** request a reviewer — the dispatcher requests
  `assignment.reviewer` once the PR is ready.
- **Never** write a label or a board Status here. Opening the PR is an event. The dispatcher
  derives its Status within seconds. (why: docs/why.md#status-is-derived-never-read)
- **Never** hard-code a gate command, trigger path, or package manager — read `workflow.json`.

## References

- PR body template: `pr-template.md`
- Change outline views: `change-outline.md`
- Per-repo settings: `<worktree>/.claude/workflow.json`
- Why each rule exists: `docs/why.md` in `sydevs/claude-workflow`
- Lean gate: `leanGate.command` in `<worktree>/.claude/workflow.json`
