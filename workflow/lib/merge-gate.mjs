/**
 * Is this PR safe to merge? Is its CI actually green?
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
 * fetched (the dispatcher through Octokit, a session through `gh api`) and
 * return a decision.
 * That split is the right one anyway. The bugs above were never in the
 * fetching. They were in deciding what the fetched values meant, and that
 * half had no single home.
 *
 * `normalizeMcp()` accepts exactly what the three documented MCP calls
 * return. There is no second, fetching path. One implementation runs
 * identically in a routine and on a laptop. That is the only way to test
 * the routine path at all.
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

/**
 * `{ verdict: 'MERGE' | 'HOLD', reason, ci }`. Order matters. This reports
 * the first wall the PR hits.
 *
 * `loopMayNotMerge` is checked FIRST. It is not a gate the loop can satisfy.
 * It exists because treating "no CI" as green (#29) had an edge the ticket
 * did not ask for: `claude-workflow` runs no Actions, so an approved PR
 * there would read as green and get merged. Merging there IS the deploy of
 * the instructions every later run executes. This repo is also ticketless
 * now, so review is the only gate its changes pass through.
 */
export function mergeVerdict(pr, repo, policy = {}) {
  const unresolved = (pr?.reviewThreads?.nodes || []).filter((t) => !t.isResolved).length
  const ci = ciVerdict(pr, repo)
  const name = repo.split('/')[1]

  if ((policy.loopMayNotMerge || []).includes(name))
    return { verdict: 'HOLD', reason: `${name} is merged by a human, never by the loop`, ci, unresolved }
  if (pr.isDraft) return { verdict: 'HOLD', reason: 'draft', ci, unresolved }
  if (pr.reviewsTruncated)
    return {
      verdict: 'HOLD',
      reason:
        `the ${pr.reviewsCount} reviews given land exactly on a page boundary, so this is probably page 1 of ` +
        'several — refetch with perPage:100, page until one comes back short, then add "reviewsComplete": true',
      ci,
      unresolved,
    }
  if (pr.reviewDecision !== 'APPROVED')
    return { verdict: 'HOLD', reason: `no approving review (${pr.reviewDecision || 'NONE'})`, ci, unresolved }
  if (unresolved) return { verdict: 'HOLD', reason: `${unresolved} unresolved review thread(s)`, ci, unresolved }
  if (pr.mergeable === 'CONFLICTING' || pr.mergeStateStatus === 'DIRTY')
    return { verdict: 'HOLD', reason: 'conflicts with the base branch', ci, unresolved }
  if (!ci.green) return { verdict: 'HOLD', reason: ci.reason, ci, unresolved }
  return { verdict: 'MERGE', reason: ci.reason, ci, unresolved }
}


/**
 * Page sizes a review list arrives in. 30 is what `pull_request_read
 * method:get_reviews` returns when the call omits `perPage`; 100 is the API's
 * maximum. A total landing exactly on either boundary cannot be told apart
 * from a first page with more behind it.
 */
const REVIEW_PAGE_SIZES = [30, 100]

/**
 * Might this review list be page 1 of several?
 *
 * Truncation always hides the NEWEST reviews, and only the newest decides.
 * So a partial list is not a weaker input, it is a wrong one, in both
 * directions: a stale CHANGES_REQUESTED hides a later approval and holds a
 * merge forever, and a stale APPROVED hides a later change request and merges
 * work the reviewer has since rejected. Neither is recoverable by reading
 * more carefully — the answer is simply not in the data. The gate refuses
 * instead of deriving. (why: docs/why.md#a-review-list-arrives-one-page-at-a-time)
 */
export function reviewsLookTruncated(reviews) {
  const n = (reviews || []).length
  return n > 0 && REVIEW_PAGE_SIZES.some((size) => n % size === 0)
}

/** Review states that carry a decision. `COMMENTED` never changes or clears one. */
export const STATE_BEARING = new Set(['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED'])

/**
 * The review decision, derived from what `pull_request_read method:get_reviews`
 * returns. This comment is the canonical rationale for that derivation. Other
 * files should cite it, not restate it.
 *
 * ## Why this is a function
 *
 * No MCP call carries `reviewDecision`. The loop must derive it. The only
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
    const login = String(r?.user?.login || r?.author?.login || '').toLowerCase()
    const state = String(r?.state || '').toUpperCase()
    if (!login || !allow.has(login) || !STATE_BEARING.has(state)) continue
    const at = String(r?.submitted_at || r?.submittedAt || '')
    const prev = latest.get(login)
    if (!prev || at >= prev.at) latest.set(login, { state, at })
  }

  const states = [...latest.values()].map((v) => v.state)
  if (states.includes('CHANGES_REQUESTED')) return 'CHANGES_REQUESTED'
  return states.includes('APPROVED') ? 'APPROVED' : null
}

/**
 * Build the shape `mergeVerdict` wants from what the MCP tools return. This
 * lets a routine reach the same decision code a local `gh` run does.
 *
 * Inputs are the three documented calls:
 *   get               → draft, mergeable, mergeable_state, requested_reviewers
 *   get_check_runs    → { check_runs: [{ name, status, conclusion }] }
 *   get_review_comments → { review_threads: [{ is_resolved }] }
 *
 * ⚠ That key is snake_case. The MCP tool returns `is_resolved`. GraphQL
 * returns `isResolved`. Reading only the camelCase spelling once made EVERY
 * thread read as unresolved, so any PR ever reviewed inline was held
 * forever, fail-safe and silent. This code accepts both spellings. When
 * neither is present, a thread counts as unresolved, the safe direction.
 *
 * `reviewDecision` has no MCP call of its own, and no MCP call carries the
 * field: `pull_request_read method:get` omits it, and `list_pull_requests`
 * has no such member in its `fields` enum. So pass `reviews` (what
 * `pull_request_read method:get_reviews` returned) and `reviewAuthority`
 * (`assignment.reviewer`). `reviewDecisionFrom`, above, derives the decision
 * from those and carries the full rationale. An explicit `reviewDecision`
 * still wins, for a local `gh` caller that has the real field. Absent both,
 * the decision is NOT approved, the safe direction: the only error that can
 * merge something bad is one that invents an approval.
 *
 * ⚠ `reviews` must be EVERY page. `get_reviews` returns 30 without `perPage`,
 * and one inline reply is one `COMMENTED` review, so 30 arrives on an ordinary
 * PR. A page-boundary total is reported as `reviewsTruncated` and refused
 * above, unless the caller passes `reviewsComplete: true` to say it paged to a
 * short page itself. That only applies where the decision is DERIVED here: a
 * caller handing over a real `reviewDecision` never reads the list at all.
 */
export function normalizeMcp({
  pr,
  checkRuns,
  statuses,
  reviewThreads,
  reviews,
  reviewAuthority,
  reviewDecision,
  reviewsComplete,
}) {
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

  const derived = !reviewDecision && !pr?.reviewDecision

  return {
    number: pr?.number,
    title: pr?.title,
    reviewsCount: (reviews || []).length,
    reviewsTruncated: derived && reviewsComplete !== true && reviewsLookTruncated(reviews),
    isDraft: Boolean(pr?.draft ?? pr?.isDraft),
    mergeable: pr?.mergeable === false ? 'CONFLICTING' : pr?.mergeable === true ? 'MERGEABLE' : 'UNKNOWN',
    mergeStateStatus: (pr?.mergeable_state || pr?.mergeStateStatus || '').toUpperCase(),
    reviewDecision:
      reviewDecision || pr?.reviewDecision || reviewDecisionFrom(reviews, { authorized: reviewAuthority }),
    reviewThreads: {
      nodes: (reviewThreads?.review_threads || []).map((t) => ({
        // Accept either spelling. See the is_resolved note above.
        isResolved: Boolean(t.is_resolved ?? t.isResolved),
      })),
    },
    commits: { nodes: [{ commit: { statusCheckRollup: { contexts: { nodes: checks } } } }] },
  }
}
