/**
 * Is this PR's CI actually green, and has its reviewer approved it?
 *
 * ## Why this is a script and not a table in a skill
 *
 * The prose table got the answer wrong twice, in opposite directions. One
 * error was dangerous:
 *
 *   - `pull_request_read method:get_status` returns COMMIT STATUSES. Our CI
 *     posts CHECK RUNS instead. On SahajCloud#672 the only commit status was
 *     Railway's deploy. That status went green at 21:14, while `Lint, Test &
 *     Smoke` ran until 21:31. For seventeen minutes an approved PR read as
 *     green while its tests still ran. A run merging there would have
 *     followed the skill exactly. (sydevs/claude-workflow#26)
 *   - The same call reported SahajAtlasWeb#181 as `pending` forever, even
 *     with five of five check runs green. The loop would decline it on
 *     every pass. (#26)
 *   - `claude-workflow` runs no CI at all, so no PR here can ever read as
 *     "green". The loop would comment "checks unfinished" every run, about
 *     checks that do not exist, on its own self-improvement PRs. (#29)
 *
 * ## Why it does no fetching
 *
 * A script that fetches from GitHub passes on a laptop and fails silently in
 * a routine, whichever clients the network allows that week. Four such
 * scripts shipped here once and were abandoned within a day
 * (why: docs/why.md#a-script-here-never-fetches). The 2026-09-02 measurement
 * that made the ban look like a network fact, and its 2026-11-08
 * re-measurement, are in docs/why.md#a-routine-cannot-reach-the-github-api.
 *
 * So the verdict functions here are PURE. They take data the caller already
 * fetched and return a decision.
 * That split is the right one anyway. The bugs above were never in the
 * fetching. They were in deciding what the fetched values meant, and that
 * half had no single home.
 *
 * `normalizeRest()` turns the REST reads into the shape the verdict reads.
 * There is no second, fetching path, so the tests exercise the same code the
 * dispatcher runs.
 */

/** Terminal check-run conclusions that do not block a merge. */
const OK_CONCLUSIONS = new Set(['SUCCESS', 'NEUTRAL', 'SKIPPED'])
/** Terminal statuses that do. Anything else is still running. */
const BAD_CONCLUSIONS = new Set(['FAILURE', 'TIMED_OUT', 'CANCELLED', 'ACTION_REQUIRED', 'STARTUP_FAILURE', 'STALE'])

const workflowCache = new Map()

/**
 * Does this repo run GitHub Actions at all?
 *
 * The caller seeds this from the checkout: `ls <repo>/.github/workflows/*.yml`.
 * Unknown defaults to TRUE. The two errors are not symmetric. Assuming a
 * repo has CI makes a missing check block a merge. Assuming it has none
 * would call an untested PR green. Only the second error can ship something
 * broken.
 */
export function setRepoWorkflows(repo, hasWorkflows) {
  workflowCache.set(repo, Boolean(hasWorkflows))
}

export function repoHasWorkflows(repo) {
  return workflowCache.has(repo) ? workflowCache.get(repo) : true
}

/**
 * The newest check run of each name. Two workflow runs on one head — a
 * re-run, or a `cancel-in-progress` pair — leave two rows with one name, and
 * the older one stays cancelled forever (WeMeditateWeb#144). Newest is the
 * highest `id`, which GitHub assigns in creation order.
 */
export function latestPerName(runs) {
  const newest = new Map()
  for (const r of runs || []) {
    const prev = newest.get(r.name)
    if (!prev || Number(r.id || 0) >= Number(prev.id || 0)) newest.set(r.name, r)
  }
  return [...newest.values()]
}

/**
 * Keep only what the branch ruleset requires, so the loop's green is
 * GitHub's green. `required` is the list of contexts, or null when the
 * ruleset could not be read or names none: then every check counts, as before, since
 * calling an untested PR green is the error that ships something broken.
 *
 * A required context with no row yet is reported as queued, not absent, so
 * one late check cannot read as green. When none has reported at all, the
 * rows stay empty and `ciVerdict` reports its usual "no check runs".
 *
 * `advisory` lists the red checks the ruleset does not require — a preview
 * deploy, a Railway status — as `{name, kind, targetUrl}`. They inform the
 * reviewer and fire nothing. `targetUrl` is a status's `target_url` or a check
 * run's `details_url`, else null: the failing deployment.
 * (why: docs/why.md#only-required-checks-are-ci)
 */
export function requiredOnly({ checkRuns, statuses, required }) {
  const runs = latestPerName(checkRuns?.check_runs || [])
  const sts = statuses?.statuses || []
  if (!Array.isArray(required)) return { checkRuns: { check_runs: runs }, statuses: { statuses: sts }, advisory: [] }
  const need = new Set(required)
  const red = (c) => BAD_CONCLUSIONS.has(String(c.conclusion || '').toUpperCase())
  const advisory = [
    ...runs.filter((c) => !need.has(c.name) && red(c)).map((c) => ({ name: c.name, kind: 'check', targetUrl: c.details_url || null })),
    ...sts
      .filter((s) => !need.has(s.context) && ['failure', 'error'].includes(String(s.state).toLowerCase()))
      .map((s) => ({ name: s.context, kind: 'status', targetUrl: s.target_url || null })),
  ]
  const keptRuns = runs.filter((c) => need.has(c.name))
  const keptSts = sts.filter((s) => need.has(s.context))
  const seen = new Set([...keptRuns.map((c) => c.name), ...keptSts.map((s) => s.context)])
  const missing = seen.size ? required.filter((n) => !seen.has(n)).map((name) => ({ name, status: 'queued', conclusion: null })) : []
  return { checkRuns: { check_runs: [...keptRuns, ...missing] }, statuses: { statuses: keptSts }, advisory }
}

/**
 * Does this check's name sit on an ignore list? A matrix job's run is named
 * `<job> (<params>)`, so an exact match never sees it.
 * (why: docs/why.md#our-own-check-runs-are-not-ci)
 */
export const ignoresCheck = (ignored = []) => (name) => (ignored || []).some((i) => name === i || String(name).startsWith(`${i} (`))

/**
 * Which of these `checksOf` rows are red, and which have not finished. The one
 * place that reads a conclusion: a check run and a commit status spell the
 * same two answers differently.
 */
export function splitChecks(checks) {
  return {
    failing: checks.filter((c) => (c.kind === 'check' ? BAD_CONCLUSIONS.has(c.state) : c.state === 'FAILURE' || c.state === 'ERROR')),
    running: checks.filter((c) => (c.kind === 'check' ? !OK_CONCLUSIONS.has(c.state) && !BAD_CONCLUSIONS.has(c.state) : c.state === 'PENDING')),
  }
}

/** One rollup context as a `{name, kind, state}` row. */
export const checkRow = (n) =>
  n.__typename === 'CheckRun'
    ? { name: n.name, kind: 'check', state: n.conclusion || n.status || 'PENDING' }
    : { name: n.context, kind: 'status', state: n.state }

/** Flatten the rollup into rows. */
export const checksOf = (pr) => (pr?.commits?.nodes?.[0]?.commit?.statusCheckRollup?.contexts?.nodes || []).map(checkRow)

/**
 * `{ green, reason, running, failing }`.
 *
 * There are three ways to be non-green, kept distinct because the loop
 * responds to each differently. Red means rung-2 work. Running means "come
 * back later." Absent-when-expected usually means a conflict: a conflicted
 * PR schedules ZERO workflow runs, silently.
 * (why: docs/why.md#a-conflicted-pr-schedules-zero-ci-runs)
 */
export function ciVerdict(pr, repo) {
  const checks = checksOf(pr)
  const hasWorkflows = repoHasWorkflows(repo)

  if (!hasWorkflows && checks.length === 0) {
    return { green: true, reason: 'no CI configured in this repo', running: [], failing: [] }
  }

  const { failing, running } = splitChecks(checks)

  if (failing.length) {
    return { green: false, reason: `failing: ${failing.map((c) => c.name).join(', ')}`, running, failing }
  }
  if (running.length) {
    return { green: false, reason: `still running: ${running.map((c) => c.name).join(', ')}`, running, failing }
  }
  // This requires at least one CHECK RUN, not just one context. A Railway or
  // Cloudflare deploy posts its own status. Without this check, that status
  // would stand in for the test job that never got scheduled.
  if (hasWorkflows && !checks.some((c) => c.kind === 'check')) {
    return {
      green: false,
      reason: 'this repo runs Actions but the PR has no check runs — usually a merge conflict, which schedules none',
      running,
      failing,
    }
  }
  return { green: true, reason: `${checks.length} check(s) green`, running, failing }
}

/** Review states that carry a decision. `COMMENTED` never changes or clears one. */
export const STATE_BEARING = new Set(['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED'])

/**
 * The review decision, derived from the PR's REST review list. This comment is the canonical rationale for that derivation. Other
 * files should cite it, not restate it.
 *
 * ## Why this is a function
 *
 * The REST pull request carries no `reviewDecision`, and GitHub's own field
 * counts any reviewer with write access. The loop derives it. The only
 * derivation error that can ship something bad is one that INVENTS an
 * approval. That error causes a merge that should not happen, in four repos
 * where merging is the deploy. We cannot afford that risk, so this rule runs
 * here once, instead of being re-derived from prose on every run.
 *
 * ## `authorized` is an allowlist, and it is the security property
 *
 * Approval authority belongs to `assignment.reviewer`. Four of the five
 * repos are PUBLIC, so any GitHub account can submit an `APPROVED` review on
 * an open PR. "Count everyone except ourselves" would let a stranger's
 * drive-by approval satisfy the gate. An allowlist is also strictly
 * narrower than the `reviewDecision` field it replaces, never wider.
 *
 * Excluding the agent's own login follows from this rule: the agent is not
 * the reviewer, so its own reviews never count.
 *
 * An empty or absent `authorized` returns `null`. No configured authority
 * means no derived approval. That is the safe direction.
 */
export function reviewDecisionFrom(reviews, { authorized = [] } = {}) {
  const allow = new Set((authorized || []).map((l) => String(l).toLowerCase()))
  if (!allow.size) return null

  // Latest state-bearing review per authorized login.
  const latest = new Map()
  for (const r of reviews || []) {
    const login = String(r?.user?.login || '').toLowerCase()
    const state = String(r?.state || '').toUpperCase()
    if (!login || !allow.has(login) || !STATE_BEARING.has(state)) continue
    const at = String(r?.submitted_at || '')
    const prev = latest.get(login)
    if (!prev || at >= prev.at) latest.set(login, { state, at })
  }

  const states = [...latest.values()].map((v) => v.state)
  if (states.includes('CHANGES_REQUESTED')) return 'CHANGES_REQUESTED'
  return states.includes('APPROVED') ? 'APPROVED' : null
}

/**
 * The PR as the dispatcher reads it, from REST reads:
 *   pr         → `pulls/<n>`: mergeable, mergeable_state
 *   checkRuns  → `{ check_runs: [{ name, status, conclusion }] }`
 *   statuses   → `{ statuses: [{ context, state }] }`
 *   reviews    → every page of `pulls/<n>/reviews`
 *
 * `reviewAuthority` is `assignment.reviewer`. `reviewDecisionFrom`, above,
 * derives the decision from those and carries the full rationale.
 */
export function normalizeRest({ pr, checkRuns, statuses, reviews, reviewAuthority }) {
  const checks = [
    ...(checkRuns?.check_runs || []).map((c) => ({
      __typename: 'CheckRun',
      name: c.name,
      conclusion: (c.conclusion || '').toUpperCase() || null,
      status: (c.status || '').toUpperCase(),
    })),
    ...(statuses?.statuses || []).map((s) => ({
      __typename: 'StatusContext',
      context: s.context,
      state: (s.state || '').toUpperCase(),
    })),
  ]

  return {
    mergeable: pr?.mergeable === false ? 'CONFLICTING' : pr?.mergeable === true ? 'MERGEABLE' : 'UNKNOWN',
    mergeStateStatus: (pr?.mergeable_state || '').toUpperCase(),
    reviewDecision: reviewDecisionFrom(reviews, { authorized: reviewAuthority }),
    commits: { nodes: [{ commit: { statusCheckRollup: { contexts: { nodes: checks } } } }] },
  }
}
