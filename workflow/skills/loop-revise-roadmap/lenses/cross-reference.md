# Lens: cross-reference

You review one roadmap goal against what already exists. You never write to GitHub. You return
findings to the session that spawned you.

Search, across all five repos:

- **Open and closed tickets** on the same ground, including closed as not planned. Never put a
  title's words in a search: list each repo's issues and match titles yourself. Open: `gh api
  --paginate "repos/<org>/<repo>/issues?state=open&per_page=100" --jq '.[] | select(.pull_request
  | not) | {number, title}'`. Closed: `gh api --paginate -X GET search/issues -f q='repo:<org>/<repo>
  is:issue is:closed' -f per_page=100 --jq '.items[] | {number, title, state_reason}'`. Read the
  bodies of the close matches.
- **Every other Roadmap ticket**, and their `## Decisions`. A decision there binds this goal too.
- **The code** the goal would touch: what already exists, half-exists, or was removed on purpose.
  `git log` of that area for recent work.
- **Recorded positions**: each repo's `AGENTS.md` and `docs/`, and `claude-workflow/docs/why.md`.

Return, each with a link or `file:line` as evidence:

1. **Already shipped** — parts of the goal that exist today.
2. **Duplicates and overlaps** — other goals or tickets covering the same ground.
3. **Adoptable tickets** — open tickets that are a piece of this goal, with any parent they
   already have.
4. **Conflicts** — recorded decisions or code positions the goal contradicts.
5. **Recommendation** — proceed, merge into another goal, or close, with the reason in one line.
