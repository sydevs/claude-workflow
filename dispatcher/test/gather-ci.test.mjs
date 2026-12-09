import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gather } from '../gather.mjs'
import { buildRecord } from '../fire.mjs'

const config = JSON.parse(readFileSync(new URL('../../loop-config.json', import.meta.url), 'utf-8'))
const bot = { login: config.identity.expectedLogin }

// Verbatim from sydevs/SahajCloud#742 on 2026-09-09: the product's own CI
// passed, and every "failure" was one of the dispatcher's own matrix legs,
// cancelled by cancel-in-progress. The exact-match ignore list never saw them.
const CHECKS = [
  { name: 'Lint, Test & Smoke', status: 'completed', conclusion: 'success' },
  { name: 'dispatch / act (sydevs, SahajCloud, sydevs/SahajCloud, pr, 742, review, x)', status: 'completed', conclusion: 'cancelled' },
  { name: 'dispatch / act (sydevs, SahajCloud, sydevs/SahajCloud, pr, 742, issue_comment, x)', status: 'completed', conclusion: 'cancelled' },
  { name: 'dispatch / act (sydevs, SahajCloud, sydevs/SahajCloud, pr, 742, unlock, x)', status: 'completed', conclusion: 'success' },
  { name: 'dispatch / resolve', status: 'completed', conclusion: 'success' },
  { name: 'dispatch / journal', status: 'completed', conclusion: 'skipped' },
  { name: 'legacy', status: 'completed', conclusion: 'skipped' },
]

function fake() {
  const pr = { number: 742, node_id: 'PR', state: 'open', draft: true, merged: false, user: bot, head: { ref: 'claude/x', sha: 'abc' }, base: { ref: 'main' }, mergeable: true, mergeable_state: 'clean', changed_files: 3, additions: 40, deletions: 2, requested_reviewers: [] }
  return {
    rest: {
      issues: { get: async () => ({ data: { number: 742, node_id: 'PR', state: 'open', title: 't', body: '', labels: [], user: bot, pull_request: {}, html_url: 'u', comments: 0 } }), listComments: async () => ({ data: [] }) },
      pulls: { get: async () => ({ data: pr }), listReviews: async () => ({ data: [] }), listReviewComments: async () => ({ data: [] }), list: async () => ({ data: [] }), listFiles: async () => ({ data: [{ filename: 'src/x.ts' }] }) },
      checks: { listForRef: async () => ({ data: { check_runs: CHECKS } }) },
      repos: { getCombinedStatusForRef: async () => ({ data: { statuses: [], state: 'pending' } }) },
    },
    graphql: async () => ({ repository: { pullRequest: { closingIssuesReferences: { nodes: [] }, reviewThreads: { nodes: [] } } } }),
    paginate: async (fn, args) => (await fn(args)).data,
  }
}

test("the dispatcher's own matrix legs are not CI, however GitHub names them", async () => {
  const target = { repo: { owner: 'sydevs', name: 'SahajCloud', full: 'sydevs/SahajCloud' }, kind: 'pr', number: 742, reason: 'ci', facts: { sha: 'abc' } }
  const s = await gather(fake(), target, config, { now: new Date('2026-09-09T17:00:00Z') })
  assert.deepEqual(s.ci.failing, [], `nothing is failing, got: ${s.ci.failing.join(', ')}`)
  assert.equal(s.ci.green, true, s.ci.reason)
})

// ---- only required checks are CI (why: docs/why.md#only-required-checks-are-ci)

function withRules(checks, { statuses = [], required = null } = {}) {
  const gh = fake()
  gh.rest.checks.listForRef = async () => ({ data: { check_runs: checks } })
  gh.rest.repos.getCombinedStatusForRef = async () => ({ data: { statuses, state: 'pending' } })
  gh.request = async (route) => {
    if (!route.includes('/rules/branches/')) throw new Error(`unexpected ${route}`)
    if (required === 'throw') throw Object.assign(new Error('Not Found'), { status: 404 })
    return { data: required ? [{ type: 'pull_request' }, { type: 'required_status_checks', parameters: { required_status_checks: required.map((context) => ({ context })) } }] : [{ type: 'pull_request' }] }
  }
  return gh
}
const target = { repo: { owner: 'sydevs', name: 'SahajCloud', full: 'sydevs/SahajCloud' }, kind: 'pr', number: 742, reason: 'ci', facts: { sha: 'abc' } }
const when = { now: new Date('2026-10-09T17:00:00Z') }

// Verbatim from sydevs/SahajCloud#879's head on 2026-10-12: the failed preview
// that fired fix-ci blind (claude-workflow#164). The deployment id is `?id=`.
const RAILWAY_FAILED = {
  context: 'sahajcloud - SahajCloud',
  state: 'failure',
  description: 'Deployment failed',
  target_url: 'https://railway.com/project/bdff2c72-5af2-4da3-9e2c-913f5e9d1b0f/service/1edee955-6c1f-4d8e-9cef-41737f981187?id=963aac12-f6c4-4b6e-bc9a-9feac615c336&environmentId=a35269c7-37ba-4d31-af10-711c611c2056',
}

test('a red Railway status the ruleset does not require is advisory, not failing, and keeps its link', async () => {
  const gh = withRules([{ id: 1, name: 'Lint, Test & Smoke', status: 'completed', conclusion: 'success' }], {
    statuses: [RAILWAY_FAILED],
    required: ['Lint, Test & Smoke'],
  })
  const s = await gather(gh, target, config, when)
  assert.equal(s.ci.green, true, s.ci.reason)
  assert.deepEqual(s.ci.advisory, [{ name: 'sahajcloud - SahajCloud', kind: 'status', targetUrl: RAILWAY_FAILED.target_url }])
})

test("a red advisory's link reaches the dispatch record's ci, with no Railway credential", async () => {
  const gh = withRules([
    { id: 1, name: 'Lint, Test & Smoke', status: 'completed', conclusion: 'failure' },
    { id: 2, name: 'Cloudflare Pages: sahajatlas', status: 'completed', conclusion: 'failure', details_url: 'https://dash.cloudflare.com/x/pages/view/sahajatlas/abc' },
  ], { statuses: [RAILWAY_FAILED], required: ['Lint, Test & Smoke'] })
  const s = await gather(gh, target, config, when)
  const rec = buildRecord({ handler: 'fix-ci', target, snapshot: s, flags: {}, attempt: 1, journalNumber: 1, config, now: when.now })
  assert.equal(rec.ci.green, false, 'the required check is still red')
  assert.deepEqual(rec.ci.advisory, [
    { name: 'Cloudflare Pages: sahajatlas', kind: 'check', targetUrl: 'https://dash.cloudflare.com/x/pages/view/sahajatlas/abc' },
    { name: 'sahajcloud - SahajCloud', kind: 'status', targetUrl: RAILWAY_FAILED.target_url },
  ])
})

test('a cancelled duplicate run is superseded by the newer run of that name', async () => {
  // WeMeditateWeb#144: two CI runs on one head; cancel-in-progress cancelled the older.
  const gh = withRules([
    { id: 10, name: 'Smoke (web)', status: 'completed', conclusion: 'cancelled' },
    { id: 12, name: 'Smoke (web)', status: 'completed', conclusion: 'success' },
  ], { required: ['Smoke (web)'] })
  const s = await gather(gh, target, config, when)
  assert.equal(s.ci.green, true, s.ci.reason)
})

test('a required check that has not reported yet keeps the PR waiting', async () => {
  const gh = withRules([{ id: 1, name: 'Lint, Typecheck & Unit', status: 'completed', conclusion: 'success' }], { required: ['Lint, Typecheck & Unit', 'Smoke (web)'] })
  const s = await gather(gh, target, config, when)
  assert.equal(s.ci.green, false)
  assert.deepEqual(s.ci.running.map((c) => c.name), ['Smoke (web)'])
})

test('a red required check still fails, whatever else is green', async () => {
  const gh = withRules([
    { id: 1, name: 'Lint, Test & Smoke', status: 'completed', conclusion: 'failure' },
    { id: 2, name: 'Cloudflare Pages: sahajatlas', status: 'completed', conclusion: 'success' },
  ], { required: ['Lint, Test & Smoke'] })
  const s = await gather(gh, target, config, when)
  assert.deepEqual(s.ci.failing.map((c) => c.name), ['Lint, Test & Smoke'])
})

test('an unreadable or empty ruleset counts every check, as before', async () => {
  for (const required of ['throw', null]) {
    const gh = withRules([
      { id: 1, name: 'Lint, Test & Smoke', status: 'completed', conclusion: 'success' },
      { id: 2, name: 'Cloudflare Pages: sahajatlas', status: 'completed', conclusion: 'failure' },
    ], { required })
    const s = await gather(gh, target, config, when)
    assert.equal(s.ci.green, false, `required=${required}`)
    assert.deepEqual(s.ci.advisory, [])
  }
})

// Verbatim in shape from sydevs/SahajAtlasWeb#562 on 2026-11-30: 139 check runs on one
// head, every required one green, and `filter: 'latest'` keeps a name per dispatch leg, so
// the required checks sat on page 2. One page read as no check runs at all.
test('a required check past the first page of check runs is still read', async () => {
  const legs = Array.from({ length: 100 }, (_, i) => ({ id: i + 1, name: `dispatch / act (sydevs, SahajAtlasWeb, sydevs/SahajAtlasWeb, pr, 562, event-${i}, x)`, status: 'completed', conclusion: 'success' }))
  const pages = [legs, [{ id: 900, name: 'Lint, Typecheck & Build', status: 'completed', conclusion: 'success' }]]
  const gh = withRules([], { required: ['Lint, Typecheck & Build'] })
  // No `total_count`: the pages themselves say where they end, as the API's own count may
  // not match the rows a filter returns.
  gh.rest.checks.listForRef = async ({ page = 1 }) => ({ data: { check_runs: pages[page - 1] || [] } })
  const s = await gather(gh, target, config, when)
  assert.equal(s.ci.green, true, s.ci.reason)
})

// ---- an infrastructure failure is re-run, not repaired (why: docs/why.md#an-infrastructure-failure-is-re-run-not-repaired)

test('timed out, startup failures and labelled failures are infrastructure; a plain failure is the change', async () => {
  const run = (id, name, conclusion) => ({ id, name, status: 'completed', conclusion, details_url: `https://github.com/sydevs/SahajCloud/actions/runs/9/job/${id}0` })
  const gh = withRules([run(1, 'Lint', 'failure'), run(2, 'Smoke', 'failure'), run(3, 'Build', 'timed_out'), run(4, 'E2E', 'startup_failure')], { required: ['Lint', 'Smoke', 'Build', 'E2E'] })
  gh.rest.checks.listAnnotations = async ({ check_run_id }) => ({ data: check_run_id === 2 ? [{ title: config.ci.infraLabel, message: 'Railway preview never published' }] : [{ title: 'TypeError' }] })
  const s = await gather(gh, target, config, when)
  assert.deepEqual(s.ci.infra.map((c) => c.name).sort(), ['Build', 'E2E', 'Smoke'])
  assert.deepEqual(s.ci.infra.find((c) => c.name === 'Smoke'), { name: 'Smoke', jobId: 20 })
})

test('unreadable annotations leave a failure with the change, never with infrastructure', async () => {
  const gh = withRules([{ id: 5, name: 'Lint', status: 'completed', conclusion: 'failure', details_url: 'https://github.com/sydevs/SahajCloud/actions/runs/9/job/50' }], { required: ['Lint'] })
  gh.rest.checks.listAnnotations = async () => { throw Object.assign(new Error('Forbidden'), { status: 403 }) }
  const s = await gather(gh, target, config, when)
  assert.deepEqual(s.ci.infra, [])
})

test('a merge scans every other open PR the loop works for conflicts, drafts included', async () => {
  const gh = withRules([{ id: 1, name: 'Lint', status: 'completed', conclusion: 'success' }], { required: ['Lint'] })
  gh.rest.pulls.list = async () => ({ data: [
    { number: 742, draft: false, user: bot },
    { number: 801, draft: true, user: bot },
    { number: 802, draft: false, user: bot },
    { number: 803, draft: false, user: { login: 'Ardnived' } },
    { number: 804, draft: false, user: { login: 'dependabot[bot]' } },
  ] })
  const merged = { ...target, reason: 'pull_request.closed', facts: { merged: true } }
  const s = await gather(gh, merged, config, when)
  assert.deepEqual(s.otherOpenBotPrs, [801, 802, 803], 'a member\'s PR is scanned too; an outsider\'s is not')
})

// ---- the contract check (why: docs/why.md#a-verified-contract-sync-is-approved-by-actions)

test("a sync PR's head is vouched for only by the bot, and GitHub's decision is read once the check approved", async () => {
  const marker = '<!-- sydevs-contract-check -->'
  const gh = withRules([{ id: 1, name: 'Lint, Typecheck & Unit', status: 'completed', conclusion: 'success' }], { required: ['Lint, Typecheck & Unit'] })
  const base = await gh.rest.pulls.get()
  const pr = { ...base.data, number: 292, draft: false, head: { ref: config.contractSync.branch, sha: 'abc' } }
  gh.rest.pulls.get = async () => ({ data: pr })
  gh.rest.pulls.listFiles = async () => ({ data: [{ filename: 'types/payload/payload-types.ts' }] })
  gh.rest.pulls.listReviews = async () => ({ data: [{ id: 1, state: 'APPROVED', commit_id: 'abc', body: `${marker}\nok`, user: { login: 'github-actions[bot]' } }] })
  gh.rest.repos.listCommitStatusesForRef = async () => ({ data: [
    { context: config.contractSync.attestContext, state: 'success', creator: { login: 'someone' }, created_at: '2026-10-09T16:00:00Z' },
    { context: config.contractSync.attestContext, state: 'success', creator: bot, created_at: '2026-10-09T16:50:00Z' },
  ] })
  const graphql = gh.graphql
  gh.graphql = async (q, v) => (q.includes('reviewDecision') ? { repository: { pullRequest: { reviewDecision: 'REVIEW_REQUIRED' } } } : graphql(q, v))
  const s = await gather(gh, { ...target, repo: { owner: 'sydevs', name: 'WeMeditateWeb', full: 'sydevs/WeMeditateWeb' }, number: 292 }, config, when)
  assert.equal(s.pr.contractSyncOnly, true)
  assert.deepEqual(s.pr.contractSync, { attestedAt: '2026-10-09T16:50:00Z', approvedByCheck: true, decision: 'REVIEW_REQUIRED' })
})

// ---- (why: docs/why.md#a-bot-commit-buries-an-approval-a-conflict-merge-does-not)

test('the PR\'s commits are read only when an approval sits below the head', async () => {
  const target = { repo: { owner: 'sydevs', name: 'SahajCloud', full: 'sydevs/SahajCloud' }, kind: 'pr', number: 742, reason: 'push', facts: {} }
  const gh = fake()
  let read = 0
  gh.rest.pulls.listCommits = async () => { read++; return { data: [{ sha: 'abc', author: null, committer: { login: 'sydevs-bot' }, parents: [{ sha: 'old' }, { sha: 'm1' }] }] } }
  const atHead = { id: 1, state: 'APPROVED', commit_id: 'abc', body: '', user: { login: 'Ardnived' } }
  gh.rest.pulls.listReviews = async () => ({ data: [atHead] })
  assert.equal((await gather(gh, target, config, { now: new Date('2026-11-20T10:00:00Z') })).prCommits, null)
  gh.rest.pulls.listReviews = async () => ({ data: [{ ...atHead, commit_id: 'old' }] })
  const s = await gather(gh, target, config, { now: new Date('2026-11-20T10:00:00Z') })
  assert.equal(read, 1)
  assert.deepEqual(s.prCommits, [{ sha: 'abc', author: 'sydevs-bot', parents: ['old', 'm1'] }])
})

// ---- (why: docs/why.md#a-docs-only-bot-pr-is-approved-by-actions)

test("a bot PR's files ride on the threads query and decide docsOnly; a member PR asks for none", async () => {
  const target = { repo: { owner: 'sydevs', name: 'SahajCloud', full: 'sydevs/SahajCloud' }, kind: 'pr', number: 742, reason: 'push', facts: {} }
  const when = { now: new Date('2026-12-09T10:00:00Z') }
  const gh = fake()
  let rest = 0
  gh.rest.pulls.listFiles = async () => { rest++; return { data: [] } }
  const asked = []
  const graphql = gh.graphql
  gh.graphql = async (q, v) => {
    if (!q.includes('reviewThreads')) return graphql(q, v)
    asked.push(v)
    return { repository: { pullRequest: { reviewThreads: { nodes: [] }, ...(v.withFiles ? { files: { totalCount: 2, nodes: [{ path: 'docs/a.md', changeType: 'MODIFIED' }, { path: 'AGENTS.md', changeType: 'ADDED' }] } } : {}) } } }
  }
  const s = await gather(gh, target, config, when)
  assert.equal(s.pr.docsOnly, true)
  assert.deepEqual(s.pr.docsCheck, { ever: false, approvedAtHead: false, staleIds: [], decision: null })
  assert.deepEqual([asked[0].withFiles, asked[0].f], [true, config.docsOnly.maxFiles + 1])
  const member = await gh.rest.pulls.get()
  gh.rest.pulls.get = async () => ({ data: { ...member.data, user: { login: 'Ardnived' } } })
  assert.equal((await gather(gh, target, config, when)).pr.docsOnly, false)
  assert.equal(asked[1].withFiles, false)
  assert.equal(rest, 0, 'no REST file read on either pass')
})
