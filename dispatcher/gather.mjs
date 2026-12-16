/**
 * Read GitHub into one snapshot per target. Every decision in `decide.mjs`
 * is a function of this object, so the reads live here and nowhere else.
 * `merge-gate.mjs` is imported unchanged: it is the one definition of green
 * and mergeable. (why: docs/why.md#ci-truth-lives-in-check-runs)
 */

import { ciVerdict, normalizeMcp, requiredOnly, setRepoWorkflows } from '../workflow/lib/merge-gate.mjs'
import { loadRecord, findRecord } from './record.mjs'
import { parseBlockedBy, unresolvedBlockers, parseRecheck, parseSentry, parseOpenQuestions, parseRequest, datePassed } from './markers.mjs'
import { isBot, fullTreatment, dispatcherLogins, restLogin, stoodDownFixCi, firedFor, refOf } from './predicates.mjs'
import { checkFacts, proxyApproves } from './approvals.mjs'
import { TRANSLATION_APPROVAL_MARKER, translationFacts, translationRules } from './translations.mjs'
import { DOCS_APPROVAL_MARKER, docsFacts } from './docs.mjs'
import { isDispatcherComment } from './decide.mjs'
import { CHECK_APPROVAL_MARKER, changedPaths, contractSyncAttestedAt, isContractSyncOnly } from './contracts.mjs'

function comment(c) {
  return { id: c.id, author: c.user?.login || '', createdAt: c.created_at, body: c.body || '', association: c.author_association }
}

// The comment window's page size, and GitHub's largest. One home each: both
// paths below read the same thread, and a window that differed between them
// would change what the leg decides on.
const WINDOW_PAGE = 10
const FULL_PAGE = 100

/** The 1-based index of the newest page of `perPage` for `total` comments. */
const lastPage = (total, perPage) => Math.max(1, Math.ceil((total || 0) / perPage))

/**
 * The comment window a leg reads: the newest page of `perPage`, and the page
 * before it too when the newest page is short. `all` is every comment on the
 * item, oldest first, as GitHub returns them.
 */
export function newestWindow(all, perPage = WINDOW_PAGE) {
  const start = (lastPage(all.length, perPage) - 1) * perPage
  const out = all.slice(start)
  // No `page > 1` guard: on the first page `start` is 0, and `slice(-perPage)`
  // of a list that short is already the whole list.
  return out.length < perPage ? all.slice(start - perPage) : out
}

async function newestComments(gh, { owner, repo, number }, total, perPage = WINDOW_PAGE) {
  const page = lastPage(total, perPage)
  const { data } = await gh.rest.issues.listComments({ owner, repo, issue_number: number, per_page: perPage, page })
  const out = data.map(comment)
  if (page > 1 && out.length < perPage) {
    const { data: prev } = await gh.rest.issues.listComments({ owner, repo, issue_number: number, per_page: perPage, page: page - 1 })
    out.unshift(...prev.map(comment))
  }
  return out
}

/**
 * The record and the comment window, from one read where one read can serve
 * both. `loadRecord` pages from the oldest comment and the window reads the
 * newest, so a leg used to spend two or three calls on one endpoint — half of
 * an issue leg's REST calls, on every leg of every event run. A single page of
 * 100 holds every comment of all but the longest threads.
 * (why: docs/why.md#one-comment-read-serves-the-leg)
 */
async function recordAndComments(gh, base, total, bot) {
  // Strictly under a page: at exactly FULL_PAGE the two reads are two calls, and
  // a first read that cannot prove it saw the whole thread would make three.
  if ((total || 0) < FULL_PAGE) {
    const { data } = await gh.rest.issues.listComments({ owner: base.owner, repo: base.repo, issue_number: base.number, per_page: FULL_PAGE })
    if (data.length < FULL_PAGE) return { record: findRecord(data, bot), comments: newestWindow(data).map(comment) }
    // A full page is more than the count promised, so the count lagged the
    // thread and this is not all of it. Fall through and page it, which costs
    // one extra call in a race nobody has seen.
  }
  return { record: await loadRecord(gh, base, bot), comments: await newestComments(gh, base, total) }
}

/**
 * The PR's review threads and, when `fileCount` is set, its first changed
 * files: the docs check reads them from this query, which every open PR
 * already sends, rather than spend a REST call on each pass.
 * (why: docs/why.md#a-docs-only-bot-pr-is-approved-by-actions)
 */
async function reviewThreads(gh, { owner, repo, number }, fileCount = 0) {
  const q = `query($o:String!,$r:String!,$n:Int!,$f:Int!,$withFiles:Boolean!){ repository(owner:$o,name:$r){ pullRequest(number:$n){
    files(first:$f) @include(if:$withFiles){ totalCount nodes { path changeType } }
    reviewThreads(first:100){ nodes { id isResolved comments(first:50){ nodes { author { login __typename } createdAt body databaseId url } } } } } } }`
  const d = await gh.graphql(q, { o: owner, r: repo, n: number, f: Math.max(1, fileCount), withFiles: fileCount > 0 })
  const threads = (d.repository.pullRequest.reviewThreads.nodes || []).map((t) => ({
    id: t.id,
    isResolved: t.isResolved,
    comments: (t.comments.nodes || []).map((c) => ({ author: restLogin(c.author), createdAt: c.createdAt, body: c.body, id: c.databaseId, url: c.url || null })),
  }))
  return { threads, files: d.repository.pullRequest.files || null }
}

const REVIEW_DECISION = 'query($o:String!,$r:String!,$n:Int!){ repository(owner:$o,name:$r){ pullRequest(number:$n){ reviewDecision } } }'

/**
 * Whether the ruleset counts a check's approval, or null. Read only once the
 * check has approved the head: unasked, the answer tells the contract and
 * translation plans nothing either would act on.
 */
async function checkDecision(gh, { owner, repo, number }, approved) {
  if (!approved) return null
  const d = await gh.graphql(REVIEW_DECISION, { o: owner, r: repo, n: number })
  return d.repository.pullRequest.reviewDecision || null
}

/** A sync PR's head: written by `contracts-sync`, approved by the check, and GitHub's verdict on that. */
async function contractSyncFacts(gh, { owner, repo, number }, pr, reviews, config) {
  const { data: statuses } = await gh.rest.repos.listCommitStatusesForRef({ owner, repo, ref: pr.head.sha, per_page: 100 })
  // `ok` is true: a sync PR that outgrew the copy is `contractSyncPlan`'s to
  // refuse, and the verify job withdraws its own approvals, so neither
  // `staleIds` nor a gated `approvedAtHead` has a reader here.
  const { approvedAtHead: approvedByCheck } = checkFacts(reviews, pr.head.sha, CHECK_APPROVAL_MARKER, true)
  return {
    attestedAt: contractSyncAttestedAt(statuses, config),
    approvedByCheck,
    decision: await checkDecision(gh, { owner, repo, number }, approvedByCheck),
  }
}

/**
 * A GraphQL node's own repository and number as `{ repo: { owner, name, full },
 * number }` — the shape a target takes — or null for a repository the
 * dispatcher does not run in. A closing reference crosses repositories, and a
 * number alone would be read in whichever one asked.
 * (why: docs/why.md#a-reference-carries-its-repository)
 */
function loopRef(node, config) {
  const owner = node.repository?.owner?.login
  const name = node.repository?.name
  if (owner !== config.org || !(config.repos || []).includes(name)) return null
  return { repo: { owner, name, full: `${owner}/${name}` }, number: node.number }
}

async function linkedIssues(gh, { owner, repo, number }, config) {
  const q = `query($o:String!,$r:String!,$n:Int!){ repository(owner:$o,name:$r){ pullRequest(number:$n){ closingIssuesReferences(first:10){ nodes { number repository { name owner { login } } } } } } }`
  try {
    const d = await gh.graphql(q, { o: owner, r: repo, n: number })
    return d.repository.pullRequest.closingIssuesReferences.nodes.map((x) => loopRef(x, config)).filter(Boolean)
  } catch {
    return []
  }
}

async function openPrsClosing(gh, { owner, repo, number }, config) {
  const q = `query($o:String!,$r:String!,$n:Int!){ repository(owner:$o,name:$r){ issue(number:$n){ closedByPullRequestsReferences(first:10){ nodes { number state repository { name owner { login } } } } } } }`
  try {
    const d = await gh.graphql(q, { o: owner, r: repo, n: number })
    return d.repository.issue.closedByPullRequestsReferences.nodes.filter((p) => p.state === 'OPEN').map((p) => loopRef(p, config)).filter(Boolean)
  } catch {
    return []
  }
}

async function dependencies(gh, { owner, repo, number }, which) {
  try {
    const { data } = await gh.request(`GET /repos/{owner}/{repo}/issues/{n}/dependencies/${which}`, { owner, repo, n: number, per_page: 100 })
    return (data || []).map((i) => ({ owner: i.repository?.owner?.login || owner, repo: i.repository?.name || repo, number: i.number, state: i.state }))
  } catch (e) {
    return { error: e.message }
  }
}

function repoFromUrl(url, fallbackOwner) {
  const m = /\/repos\/([^/]+)\/([^/]+)$/.exec(String(url || ''))
  const owner = m ? m[1] : fallbackOwner
  const name = m ? m[2] : null
  return name ? { owner, name, full: `${owner}/${name}` } : null
}

/** The date an issue's Hold Until field holds, as `YYYY-MM-DD`, or null. */
function holdUntilOf(issue, config) {
  const fieldName = config.issueFields?.holdUntil?.name || 'Hold Until'
  const held = (issue.issue_field_values || []).find((f) => f.issue_field_name === fieldName)
  return held?.value ? String(held.value).slice(0, 10) : null
}

/** A roadmap ticket's implementation tickets, from GitHub's native sub-issues. */
async function subIssues(gh, { owner, repo, number }, lock, config) {
  const proposal = config.labels?.proposal
  try {
    const data = await gh.paginate(`GET /repos/{owner}/{repo}/issues/{n}/sub_issues`, { owner, repo, n: number, per_page: 100 })
    return (data || []).map((i) => ({ repo: repoFromUrl(i.repository_url, owner) || { owner, name: repo, full: `${owner}/${repo}` }, number: i.number, state: i.state, stateReason: i.state_reason || null, closedAt: i.closed_at || null, locked: (i.labels || []).some((l) => (l.name || l) === lock), proposal: Boolean(proposal) && (i.labels || []).some((l) => (l.name || l) === proposal), holdUntil: holdUntilOf(i, config) }))
  } catch {
    return []
  }
}

/** The issue's native parent, or null. 404 is the common answer. */
async function parentOf(gh, { owner, repo, number }) {
  try {
    const { data } = await gh.request(`GET /repos/{owner}/{repo}/issues/{n}/parent`, { owner, repo, n: number })
    const r = repoFromUrl(data.repository_url, owner)
    return r ? { repo: r, number: data.number, state: data.state, type: data.type?.name || null, labels: (data.labels || []).map((l) => l.name || l) } : null
  } catch {
    return null
  }
}

/**
 * True when the goal's lock is a set build that includes this child, read
 * from the goal's record. Any other goal session leaves its children alone.
 * (why: docs/why.md#a-cross-repo-set-is-built-together)
 */
async function inSetBuild(gh, goal, childRef, lock, bot) {
  if (!goal?.labels?.includes(lock)) return false
  try {
    const { rec } = await loadRecord(gh, { owner: goal.repo.owner, repo: goal.repo.name, number: goal.number }, bot)
    const cur = rec?.current
    return cur?.handler === 'implement' && cur.flags?.mode === 'set' && (cur.flags.children || []).includes(childRef)
  } catch {
    return false
  }
}

/**
 * The newest `sydevs-request` a bot comment carries, with when it was made.
 * Only the newest comments are read, which is where a session that just
 * ended left its own. (why: docs/why.md#a-session-asks-actions-acts)
 *
 * **A dispatcher comment is never read here**, and that term is load-bearing:
 * a dispatcher comment may quote an issue author's own line, which can carry
 * a `sydevs-request` marker `parseRequest` would honour.
 * (why: docs/why.md#an-unresolved-blocker-line-is-reported)
 */
function latestRequest(comments, config) {
  const own = comments.filter((c) => isBot(c.author, config) && !isDispatcherComment(c.body)).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
  for (const c of own) {
    const body = parseRequest(c.body, config.repos || [])
    if (body) return { at: c.createdAt, body }
  }
  return null
}

/**
 * The status-check contexts the base branch's rulesets require, or null when
 * they cannot be read or name none — then every check counts, as before,
 * the safe direction.
 */
async function requiredContexts(gh, { owner, repo }, branch) {
  if (!branch) return null
  try {
    const { data } = await gh.request('GET /repos/{owner}/{repo}/rules/branches/{branch}', { owner, repo, branch, per_page: 100 })
    const contexts = (data || [])
      .filter((r) => r.type === 'required_status_checks')
      .flatMap((r) => (r.parameters?.required_status_checks || []).map((c) => c.context))
    return contexts.length ? contexts : null
  } catch {
    return null
  }
}

// Conclusions no change causes: a job that ran out of time, never started,
// or was cancelled with no newer run of the same name to replace it.
const INFRA_CONCLUSIONS = new Set(['timed_out', 'startup_failure', 'cancelled'])

/**
 * The failing checks that are infrastructure, not the change: an
 * `INFRA_CONCLUSIONS` conclusion, or a failure that carries an error
 * annotation titled `ci.infraLabel`. Each names the Actions job to re-run,
 * or null for a check Actions did not produce.
 * (why: docs/why.md#an-infrastructure-failure-is-re-run-not-repaired)
 */
export async function infraFailures(gh, { owner, repo }, runs, config) {
  const labelName = config.ci?.infraLabel
  const out = []
  for (const r of runs || []) {
    const c = String(r.conclusion || '').toLowerCase()
    let infra = INFRA_CONCLUSIONS.has(c)
    if (!infra && c === 'failure' && labelName && r.id) {
      try {
        const anns = await gh.paginate(gh.rest.checks.listAnnotations, { owner, repo, check_run_id: r.id, per_page: 100 })
        infra = (anns || []).some((a) => a.title === labelName)
      } catch { /* unreadable annotations: treat it as the change's failure */ }
    }
    if (infra) out.push({ name: r.name, jobId: Number(String(r.details_url || '').match(/\/actions\/runs\/\d+\/job\/(\d+)/)?.[1]) || null })
  }
  return out
}

async function graphqlMergeable(gh, { owner, repo, number }) {
  try {
    const d = await gh.graphql(`query($o:String!,$r:String!,$n:Int!){ repository(owner:$o,name:$r){ pullRequest(number:$n){ mergeable mergeStateStatus } } }`, { o: owner, r: repo, n: number })
    const p = d.repository.pullRequest
    return { mergeable: p.mergeable === 'MERGEABLE' ? true : p.mergeable === 'CONFLICTING' ? false : null, mergeable_state: String(p.mergeStateStatus || '').toLowerCase() }
  } catch {
    return {}
  }
}

async function pollMergeable(gh, { owner, repo, number }, pr) {
  let cur = pr
  for (let i = 0; i < 5 && (cur.mergeable === null || cur.mergeable === undefined); i += 1) {
    await new Promise((r) => setTimeout(r, 3000))
    const { data } = await gh.rest.pulls.get({ owner, repo, pull_number: number })
    cur = data
  }
  return cur
}

/**
 * One commit's author and committer date, or nulls when the read fails. Both
 * of `gather`'s commit reads want the same two fields behind the same
 * try/catch: the head's, and the base tip's. What a null means is the caller's
 * to say.
 */
async function commitFacts(gh, { owner, repo }, ref) {
  try {
    const { data: c } = await gh.rest.repos.getCommit({ owner, repo, ref })
    return { author: c.author?.login || c.committer?.login || null, committedAt: c.commit?.committer?.date || null }
  } catch {
    return { author: null, committedAt: null }
  }
}

export async function gather(gh, target, config, { now = new Date() } = {}) {
  const { owner, name } = target.repo
  const repo = name
  const number = target.number
  const bot = dispatcherLogins(config)
  const base = { owner, repo, number }

  const { data: issue } = await gh.rest.issues.get({ owner, repo, issue_number: number })
  const labels = (issue.labels || []).map((l) => l.name || l)
  const { record, comments } = await recordAndComments(gh, base, issue.comments, bot)
  const botLast = comments.filter((c) => isBot(c.author, config) && !isDispatcherComment(c.body)).map((c) => c.createdAt).sort().pop() || null
  const newestHuman = comments.filter((c) => !isBot(c.author, config) && !isDispatcherComment(c.body)).map((c) => c.createdAt).sort().pop() || null

  const s = {
    // A session asks the dispatcher through a marker in its newest comment.
    request: latestRequest(comments, config),
    kind: issue.pull_request ? 'pr' : 'issue',
    repo: { owner, name: repo, full: `${owner}/${repo}` },
    item: { number, nodeId: issue.node_id, state: issue.state, title: issue.title, body: issue.body || '', labels, author: issue.user?.login || '', authorAssociation: issue.author_association || null, type: issue.type?.name || null, milestone: issue.milestone?.title || null, htmlUrl: issue.html_url, updatedAt: issue.updated_at },
    locked: labels.includes(config.labels.lock),
    record: record.rec,
    recordId: record.id,
    comments,
    botSpokeLast: Boolean(botLast && (!newestHuman || botLast > newestHuman)),
    now,
  }

  if (s.kind === 'issue') {
    const blockedBy = await dependencies(gh, base, 'blocked_by')
    const markerBlockers = parseBlockedBy(issue.body, config.org, config.relationships?.bodyMarker)
    const unresolved = unresolvedBlockers(issue.body, config.org, config.relationships?.bodyMarker)
    // The `Hold Until` org field is where a park lives. The `Re-check:` line is
    // the older spelling, still read so a ticket written before the change
    // still parks. (why: docs/why.md#a-date-belongs-in-a-date-field)
    const fieldUntil = holdUntilOf(issue, config)
    const until = fieldUntil || parseRecheck(issue.body, config.relationships?.recheckMarker)
    s.park = { until: until || null, passed: datePassed(until, now), source: fieldUntil ? 'field' : until ? 'marker' : null }
    s.markers = { blockedBy: markerBlockers, unresolvedBlockers: unresolved, recheck: s.park.until, recheckPassed: s.park.passed }
    s.blockedByOpen = Array.isArray(blockedBy) ? blockedBy.filter((b) => b.state === 'open') : []
    // Every relationship, closed blockers too: a line naming one is already
    // converted, so it is stripped, never re-POSTed.
    s.blockedByAll = Array.isArray(blockedBy) ? blockedBy : []
    s.blockedByError = Array.isArray(blockedBy) ? null : blockedBy.error
    s.openPrsClosingIt = await openPrsClosing(gh, base, config)
    s.openQuestions = parseOpenQuestions(issue.body)
    s.parent = await parentOf(gh, base)
    if (s.parent) s.parent.setBuild = await inSetBuild(gh, s.parent, `${owner}/${repo}#${number}`, config.labels.lock, bot)
    // A roadmap ticket's state is its children. (why: docs/why.md#a-roadmap-ticket-has-no-status)
    s.children = s.item.type === (config.roadmap?.type || 'Roadmap') ? await subIssues(gh, base, config.labels.lock, config) : []
    // An approval starts only the open children no PR answers yet, and builds
    // together the ones whose only blockers are each other.
    // (why: docs/why.md#one-verb-plans-and-approves, docs/why.md#a-cross-repo-set-is-built-together)
    for (const c of s.children.filter((k) => k.state === 'open')) {
      const ref = { owner: c.repo.owner, repo: c.repo.name, number: c.number }
      c.prRefs = await openPrsClosing(gh, ref, config)
      c.prs = c.prRefs.length
      const deps = await dependencies(gh, ref, 'blocked_by')
      c.blockedByOpen = Array.isArray(deps) ? deps.filter((b) => b.state === 'open') : []
    }
    const blocking = target.reason === 'issues.closed' ? await dependencies(gh, base, 'blocking') : []
    s.dependents = Array.isArray(blocking)
      ? blocking.filter((d) => d.state === 'open').map((d) => ({ repo: { owner: d.owner, name: d.repo, full: `${d.owner}/${d.repo}` }, kind: 'issue', number: d.number, facts: { closedNumber: number } }))
      : []
    return s
  }

  // ---- pull request ----------------------------------------------------
  let { data: pr } = await gh.rest.pulls.get({ owner, repo, pull_number: number })
  if (pr.state === 'open') pr = await pollMergeable(gh, base, pr)
  // REST still computing after the poll: GraphQL's answer, which says
  // UNKNOWN rather than null. Unknown is never read as clean.
  // (why: docs/why.md#unknown-mergeability-is-not-clean)
  if (pr.state === 'open' && (pr.mergeable === null || pr.mergeable === undefined)) pr = { ...pr, ...(await graphqlMergeable(gh, base)) }
  const reviews = await gh.paginate(gh.rest.pulls.listReviews, { owner, repo, pull_number: number, per_page: 100 })
  // A bot PR's files ride along for the docs check, up to a page past its cap.
  const fileCount = isBot(pr.user?.login, config) ? Math.min(100, (config.docsOnly?.maxFiles ?? -1) + 1) : 0
  const { threads, files } = pr.state === 'open' ? await reviewThreads(gh, base, fileCount) : { threads: [], files: null }
  // A matrix job's check run is named `<job> (<params>)`, so an exact-match
  // ignore list never sees it. The dispatcher's own legs then read as CI —
  // and `cancel-in-progress` cancels them routinely, which read as failing.
  // (why: docs/why.md#our-own-check-runs-are-not-ci)
  const ignored = config.ci?.ignoreCheckNames || []
  const ignore = (name) => ignored.some((i) => name === i || name.startsWith(`${i} (`))
  // Read every page. `filter: 'latest'` still returns one run per NAME, and the dispatcher's
  // own matrix legs give a PR a fresh name per event, so a PR that has seen a few passes 100
  // names and the required checks land on page 2. One page then reads as no check runs at all,
  // and the record explains that absence as a merge conflict on a PR that has none
  // (SahajAtlasWeb#562: 139 runs, every required one green, read as unmergeable).
  const perPage = 100
  const everyRun = []
  for (let page = 1; ; page++) {
    const { data } = await gh.rest.checks.listForRef({ owner, repo, ref: pr.head.sha, per_page: perPage, filter: 'latest', page })
    const runs = data.check_runs || []
    everyRun.push(...runs)
    if (runs.length < perPage) break
  }
  const { data: st } = await gh.rest.repos.getCombinedStatusForRef({ owner, repo, ref: pr.head.sha })
  // Green is what the base branch's ruleset requires, newest run per name.
  // A status keeps its link: a red preview's `target_url` is its build log.
  // (why: docs/why.md#only-required-checks-are-ci)
  const gate = requiredOnly({
    checkRuns: { check_runs: everyRun.filter((c) => !ignore(c.name)).map((c) => ({ id: c.id, name: c.name, status: c.status, conclusion: c.conclusion, details_url: c.details_url })) },
    statuses: { statuses: (st.statuses || []).map((x) => ({ context: x.context, state: x.state, target_url: x.target_url || null, description: x.description || null })) },
    required: await requiredContexts(gh, { owner, repo }, pr.base?.ref),
  })
  const { checkRuns, statuses } = gate
  setRepoWorkflows(`${owner}/${repo}`, !(config.ci?.noCi || []).includes(repo))
  const reviewsShaped = reviews.map((r) => ({ id: r.id, user: { login: r.user?.login }, state: r.state, body: r.body, submitted_at: r.submitted_at, commit_id: r.commit_id }))
  // The bot's approval is the owner's on their own PR, so it counts here as the
  // reviewer's would. (why: docs/why.md#the-owners-pr-is-approved-by-the-bot)
  const proxy = proxyApproves(pr.user?.login, config)
  const normalized = normalizeMcp({
    pr, checkRuns, statuses,
    reviewThreads: { review_threads: threads.map((t) => ({ is_resolved: t.isResolved })) },
    reviews: reviewsShaped,
    reviewAuthority: [config.assignment.reviewer, ...(proxy ? bot : [])],
  })
  s.pr = { number: pr.number, state: pr.state, merged: pr.merged, draft: pr.draft, user: { login: pr.user?.login }, head: { ref: pr.head?.ref, sha: pr.head?.sha, repo: pr.head?.repo?.full_name || null }, base: { ref: pr.base?.ref, defaultBranch: pr.base?.repo?.default_branch || null }, changed_files: pr.changed_files, additions: pr.additions, deletions: pr.deletions, nodeId: pr.node_id, autoMergeArmed: Boolean(pr.auto_merge), autoMergeBy: pr.auto_merge?.enabled_by?.login || null, requestedReviewers: (pr.requested_reviewers || []).map((u) => u.login) }
  // A re-sync the dispatcher opened needs no critic. (why: docs/why.md#a-contract-sync-is-a-pr-not-a-ticket)
  // The file list is fetched only for the one PR it can decide.
  const syncBranch = isBot(pr.user?.login, config) && pr.head?.ref === config.contractSync?.branch
  const paths = syncBranch ? await changedPaths(gh, { owner, repo, number }) : []
  s.pr.contractSyncOnly = syncBranch && isContractSyncOnly(config, repo, pr, paths)
  // Whether the contract check can vouch for a sync PR's head, and whether
  // the ruleset counts its approval: GitHub's own reviewDecision, read only
  // once the check has approved. (why: docs/why.md#a-verified-contract-sync-is-approved-by-actions)
  s.pr.contractSync = syncBranch ? await contractSyncFacts(gh, base, pr, reviews, config) : null
  // A head the sync wrote, in a repo that commits machine text, whose copies
  // moved and whose translate pass has not fired. Which keys that owes is the
  // repo's own `translations:machine todo` to answer, in the session.
  // (why: docs/why.md#a-schema-sync-is-translated-as-it-opens)
  const syncRules = translationRules(config, repo)
  s.pr.translationOwed = Boolean(s.pr.contractSync?.attestedAt && syncRules?.machine?.length
    && !firedFor(s.record, 'translate', pr.head?.sha)
    && paths.some((p) => syncRules.copies.includes(p)))
  // A PR of nothing but new translation keys needs no critic, and a bot's own
  // is approved by Actions. Contents are read only when every path qualifies.
  // A sync PR the machine text was translated onto is one too.
  // (why: docs/why.md#a-translation-key-is-approved-by-actions,
  // docs/why.md#a-schema-sync-is-translated-as-it-opens)
  const translation = !s.pr.contractSyncOnly && pr.state === 'open' && translationRules(config, repo)
    ? await translationFacts(gh, { owner, repo }, pr, config, { sync: syncBranch }) : { ok: false }
  s.pr.translationOnly = translation.ok
  s.pr.translationReason = translation.reason || null
  s.pr.translationCheck = checkFacts(reviews, pr.head?.sha, TRANSLATION_APPROVAL_MARKER, translation.ok)
  s.pr.translationCheck.decision = await checkDecision(gh, base, s.pr.translationCheck.approvedAtHead)
  // A bot PR of nothing but docs is approved by Actions once the critic is
  // done. Never alongside a translation verdict: `decide`'s first match wins.
  // (why: docs/why.md#a-docs-only-bot-pr-is-approved-by-actions)
  const docs = !syncBranch && !translation.ok && pr.state === 'open' && isBot(pr.user?.login, config)
    ? await docsFacts(gh, base, pr, config, files) : { ok: false }
  s.pr.docsOnly = docs.ok
  s.pr.docsReason = docs.reason || null
  s.pr.docsCheck = checkFacts(reviews, pr.head?.sha, DOCS_APPROVAL_MARKER, docs.ok)
  s.pr.docsCheck.decision = await checkDecision(gh, base, s.pr.docsCheck.approvedAtHead)
  s.mergeable = normalized.mergeable
  // When the base last moved, read only for a conflicted PR: a burst of
  // merges is resolved once, after it. Null — the read failed — resolves now,
  // as before. (why: docs/why.md#a-conflict-waits-for-the-base-to-settle)
  s.baseMovedAt = s.mergeable === 'CONFLICTING' && pr.base?.ref
    ? (await commitFacts(gh, { owner, repo }, pr.base.ref)).committedAt
    : null
  s.reviews = reviewsShaped
  // The ruleset keeps an approval through every push, so `buriedApprovals`
  // reads the commits after each one. Fetched only when one sits below the head.
  // (why: docs/why.md#a-bot-commit-buries-an-approval-a-conflict-merge-does-not)
  s.prCommits = pr.state === 'open' && reviews.some((r) => r.state === 'APPROVED' && r.commit_id !== pr.head?.sha)
    ? (await gh.paginate(gh.rest.pulls.listCommits, { owner, repo, pull_number: number, per_page: 100 }))
      .map((c) => ({ sha: c.sha, author: c.author?.login || c.committer?.login || null, parents: (c.parents || []).map((p) => p.sha) }))
    : null
  s.threads = threads
  s.normalized = normalized
  s.ci = { ...ciVerdict(normalized, `${owner}/${repo}`), advisory: gate.advisory }
  const failingNames = new Set(s.ci.failing.map((c) => c.name))
  s.ci.infra = failingNames.size ? await infraFailures(gh, { owner, repo }, checkRuns.check_runs.filter((c) => failingNames.has(c.name)), config) : []
  // Who pushed the head matters only once the repair cap is reached: a
  // person's push is what the cap comment promises restarts it.
  // (why: docs/why.md#a-push-from-a-person-resets-the-repair-count)
  // It matters on the owner's PR too, which the bot approves only over a
  // head that is not its own. (why: docs/why.md#the-owners-pr-is-approved-by-the-bot)
  // A stood-down repair asks again too: its hand-back names the pusher.
  // Null — the read failed — means an unknown author: the cap holds, and
  // nothing is vouched for.
  const head = proxy || (failingNames.size && ((s.record?.fixCi || 0) >= (config.ceilings?.ciFixIterations ?? 3) || stoodDownFixCi(s.record)))
    ? await commitFacts(gh, { owner, repo }, pr.head.sha)
    : { author: null, committedAt: null }
  s.headAuthor = head.author
  s.headCommittedAt = head.committedAt
  // No merge verdict: the ruleset and the merge queue decide that now.
  // (why: docs/why.md#github-owns-the-merge)
  s.linkedIssues = await linkedIssues(gh, base, config)
  // The lock sits on the issue, or on its goal during a set build, and the
  // session it locked owns this branch. Until it unlocks, nothing else may
  // touch the PR. (why: docs/why.md#the-lease-covers-the-branch-not-the-item)
  // A linked issue still blocked waits for its blocker to merge first.
  // (why: docs/why.md#a-cross-repo-set-is-built-together)
  s.linkedLocked = []
  s.linkedBlockedOpen = []
  if (fullTreatment(pr.user?.login, config)) {
    for (const li of s.linkedIssues) {
      const ref = { owner: li.repo.owner, repo: li.repo.name, number: li.number }
      const { data: ticket } = await gh.rest.issues.get({ owner: ref.owner, repo: ref.repo, issue_number: ref.number })
      if ((ticket.labels || []).some((l) => (l.name || l) === config.labels.lock)) s.linkedLocked.push(li)
      const goal = await parentOf(gh, ref)
      if (await inSetBuild(gh, goal, refOf(li), config.labels.lock, bot)) s.linkedLocked.push({ repo: goal.repo, number: goal.number })
      const deps = await dependencies(gh, ref, 'blocked_by')
      if (Array.isArray(deps)) s.linkedBlockedOpen.push(...deps.filter((b) => b.state === 'open').map(refOf))
    }
  }
  if (target.reason === 'pull_request.closed' && target.facts?.merged) {
    s.linkedIssueDetails = []
    for (const li of s.linkedIssues) {
      const { data: ticket } = await gh.rest.issues.get({ owner: li.repo.owner, repo: li.repo.name, issue_number: li.number })
      s.linkedIssueDetails.push({ number: li.number, sentry: parseSentry(ticket.body) })
    }
    // Drafts too: a conflicted draft runs no CI, so nothing else would see it.
    const open = await gh.paginate(gh.rest.pulls.list, { owner, repo, state: 'open', per_page: 100 })
    s.otherOpenBotPrs = open.filter((p) => p.number !== number && fullTreatment(p.user?.login, config)).map((p) => p.number)
  } else {
    s.otherOpenBotPrs = []
  }
  return s
}

/** Test-only seam, as `decide.mjs` has. Nothing here is part of the module's contract. */
export const _internal = { latestRequest }
