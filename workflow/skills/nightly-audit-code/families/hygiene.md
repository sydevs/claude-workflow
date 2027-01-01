# Hygiene — where to look

Saturday's rotation. Look where cost accrues quietly: code nobody reads twice, documents nobody
re-checks, and things we maintain that someone else already does.

- **Simplicity and abstraction reduction** — an indirection with one caller, a config option
  nobody sets, a wrapper that only renames, two helpers doing one job (name both paths and the
  one to keep), near-copies that must change together. File a ticket that names what to collapse.
- **Code comments** — follow [`../comment-sweep.md`](../comment-sweep.md). Pick the area by
  comment density, or a directory a recent PR's review flagged.
- **Dead code and unused dependencies** — exports with no importer, routes and components with no
  caller, dependencies no source file imports. Proof that permits a ticketless PR: no static
  import, no string or dynamic reference (`grep` the name across the repo), not a public entry
  point or a framework-discovered file (routes, collections, migrations, config), not consumed by
  another repo (search all five), and the lean gate passes after removal. Short of all of that,
  file a ticket.
- **Docs vs reality** — every command, path, script, environment variable and default a
  `README`, `CLAUDE.md`, `AGENTS.md` or `docs/` page states is checked against the code. Commands
  resolve against `package.json`:

  ```bash
  grep -ohE 'pnpm [a-z:-]+' CLAUDE.md AGENTS.md docs/*.md 2>/dev/null | sort -u   # vs package.json scripts
  ```

  Wrong doc, right code → a doc-fix PR. Cross-repo contracts are `nightly-audit-contracts`' job, not this.

  Then weigh the docs. In each repo, run
  `node "${CLAUDE_PLUGIN_ROOT:-<claude-workflow>/workflow}/lib/doc-weight.mjs"` and put its first
  line in the journal: the number is tracked there and nowhere else. Read the docs it says are
  touched most against `docs/documentation.md` in `claude-workflow`. Mechanism, a restated fact
  or a guide that is only a listing → a doc-fix PR, kept to what that rule says to delete.
- **Build vs buy** — custom code a maintained package, a Payload plugin or a platform feature
  (Cloudflare, Railway, Sentry) already provides. File a ticket naming the replacement, what it
  removes, and what it costs: migration, bundle size, lock-in. Check the repo has not already
  argued it.
- **Best practice research** — compare one area against current upstream guidance for its
  framework version (Payload, Vike, React, Tailwind). File only a gap with a concrete cost.

## Every hygiene night: `shortcut:` triggers

**Always read every `shortcut:` marker, whatever tonight's angle.** A marker names a limit and
when to lift it, and nothing else reads that condition again. In each repo `repos` lists:

```bash
git grep -n 'shortcut:'
```

Leave out the code-comments rule and its copies, test fixtures, and prose that only mentions the
word. The grep only finds a marker: read its whole comment before you judge it. Judge each by the
condition it states. Two kinds are findings:

- **Fired** — the condition holds now, and you can quote the evidence. A ticket, PR, date or
  version it cites is only where to look. **Never call a marker fired because a ticket it cites
  closed.** (why: docs/why.md#a-shortcuts-trigger-is-judged-by-its-own-condition)
- **No usable trigger** — it names none, or one that can no longer happen. Ask for a trigger
  that can fire, or for the limit to go.

Every other marker stands. One whose condition you cannot settle tonight stands as unsettled.

Each finding is a ticket. **Never route one as a comment or docs fix**: it is about a limit the
code carries. `nightly-run`'s proposal rule counts these tickets with the angle's own. Apply it
before you file, best first. Pass what it allows to
`${CLAUDE_PLUGIN_ROOT:-<claude-workflow>/workflow}/skills/loop-write-ticket/SKILL.md`, a repo's
findings in one `create` call. Quote each marker at its `file:line`, with the evidence. That
skill's duplicate hunt and join rule apply.

Put one line in the journal: per repo, the markers read, fired, with no usable trigger, and
unsettled. Name each unsettled marker at its `file:line`, with what settling it needs, and each
finding the proposal rule held back. Never list the markers that stand.
