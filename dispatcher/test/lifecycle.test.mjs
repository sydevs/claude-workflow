// The Status lifecycle's moving parts: the reconcile pass, the Pending due,
// a member's PR, and the Status write itself.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { decide, evaluatePr } from '../decide.mjs'
import { apply } from '../apply.mjs'

const config = JSON.parse(readFileSync(new URL('../../loop-config.json', import.meta.url), 'utf-8'))
const now = new Date('2026-10-27T12:00:00Z')
const repo = { owner: 'sydevs', name: 'SahajCloud', full: 'sydevs/SahajCloud' }
const types = (plan) => plan.filter((a) => a.type !== 'syncStatus').map((a) => a.type + (a.handler ? ':' + a.handler : ''))
const reconcile = { repo, kind: 'issue', number: 9, reason: 'reconcile', facts: {} }

function issue(over = {}) {
  const { item, ...rest } = over
  return {
    kind: 'issue', repo, now,
    item: { number: 9, state: 'open', labels: [], type: 'Feature', author: 'sydevs-bot', authorAssociation: 'MEMBER', ...item },
    locked: false, record: {}, comments: [], markers: { blockedBy: [], unresolvedBlockers: [] },
    blockedByOpen: [], blockedByAll: [], park: { until: null, passed: false }, openPrsClosingIt: [], openQuestions: { open: 0 }, children: [], parent: null, dependents: [],
    ...rest,
  }
}
function pr(over = {}) {
  const { pull, ...rest } = over
  return {
    kind: 'pr', repo, now,
    item: { number: 5, state: 'open', labels: [] },
    locked: false, record: { fixCi: 0 }, threads: [], reviews: [], comments: [], linkedIssues: [],
    pr: { number: 5, state: 'open', draft: false, user: { login: 'sydevs-bot' }, head: { sha: 'abc' }, autoMergeArmed: true, changed_files: 10, additions: 200, deletions: 20, ...pull },
    mergeable: 'MERGEABLE', ci: { green: true, failing: [], running: [], reason: 'green' }, normalized: { reviewDecision: 'APPROVED', mergeStateStatus: 'BLOCKED' },
    ...rest,
  }
}
const hoursAgo = (h) => new Date(now.getTime() - h * 3600_000).toISOString()
const handover = (gh) => gh.calls.filter(([k]) => k === 'createComment').map(([, a]) => a.body).find((b) => b.includes('step left for you'))

// ---- the reconcile pass ---------------------------------------------------

test('reconcile starts an approved ticket that is free, and drains what a lost event left', () => {
  assert.deepEqual(types(decide(reconcile, issue({ record: { approved: { by: 'Ardnived' } } }), config)), ['fire:implement'])
  const lostUnlock = issue({ record: { current: { handler: 'revise', deadline: hoursAgo(1) } } })
  assert.equal(decide(reconcile, lostUnlock, config)[0].type, 'unlocked', 'a session on record with no lock is read as its unlock')
  const retry = issue({ record: { pending: { handler: 'revise', reason: '429', retryAfter: hoursAgo(1) } } })
  assert.deepEqual(types(decide(reconcile, retry, config)), ['retry'])
  const early = issue({ record: { pending: { handler: 'revise', reason: '429', retryAfter: '2026-10-27T13:00:00Z' } } })
  assert.deepEqual(types(decide(reconcile, early, config)), ['note'])
  const late = issue({ locked: true, item: { labels: ['bot:working'] }, record: { current: { handler: 'implement', deadline: hoursAgo(1) } } })
  assert.deepEqual(types(decide(reconcile, late, config)), ['timeout'])
})

test('a passed hold says so once, and the ticket is yours', () => {
  const s = issue({ park: { until: '2026-10-20', passed: true, source: 'field' }, record: { status: 'hold' } })
  const p = decide(reconcile, s, config)
  assert.match(p.find((a) => a.type === 'comment').body, /hold until 2026-10-20 has passed/)
  assert.equal(p.find((a) => a.type === 'comment').key, 'hold-expired 2026-10-20')
})

// sydevs/SahajAtlasWeb#328 and sydevs/WeMeditateWeb#198: approved, armed,
// and sitting for days because nothing owned the wait.
test('an approved PR past its due is read again, then handed back with the reason', () => {
  const due = (attempts) => pr({ record: { fixCi: 0, status: 'pending', pendingSince: hoursAgo(3), dueAttempts: attempts } })
  const first = decide({ ...reconcile, kind: 'pr', number: 5 }, due(0), config)
  assert.deepEqual(first.find((a) => a.type === 'record').patch.dueAttempts, 1)
  const last = decide({ ...reconcile, kind: 'pr', number: 5 }, due(3), config)
  assert.match(last.find((a) => a.type === 'record' && a.patch.handback).patch.handback.reason, /has not moved \(BLOCKED\)/)
  assert.ok(last.some((a) => a.type === 'anomaly' && a.kind === 'pending-overdue'))
  const fresh = decide({ ...reconcile, kind: 'pr', number: 5 }, pr({ record: { fixCi: 0, status: 'pending', pendingSince: hoursAgo(1) } }), config)
  assert.ok(!fresh.some((a) => a.type === 'record'), 'inside its due, nothing is counted')
})

test('past the due, mergeability GitHub still calls unknown is resolved, never read as clean', () => {
  const s = pr({ mergeable: 'UNKNOWN', record: { fixCi: 0, status: 'pending', pendingSince: hoursAgo(3) } })
  assert.ok(decide({ ...reconcile, kind: 'pr', number: 5 }, s, config).some((a) => a.type === 'fire' && a.handler === 'resolve-conflicts'))
})

// ---- the false re-ask

test('the unlock after resolve-conflicts on an approved PR asks nobody anything', () => {
  // sydevs/SahajAtlasWeb#328 was approved three times: each conflict fix
  // ended with the PR back on the reviewer's list.
  const s = pr({ record: { fixCi: 0, current: { handler: 'resolve-conflicts', sha: 'abc' } } })
  const p = decide({ repo, kind: 'pr', number: 5, reason: 'unlock', facts: { handler: 'resolve-conflicts' } }, s, config)
  assert.deepEqual(types(p), ['unlocked:resolve-conflicts'])
  assert.ok(!p.some((a) => a.type === 'comment' || a.type === 'requestReviewer' || (a.type === 'record' && a.patch.handback)))
})

test('an approved PR with a question thread names the thread, once per thread', () => {
  const t = { id: 'PRRT_1', isResolved: false, comments: [{ author: 'sydevs-bot', body: 'A or B?\n<!-- sydevs-question -->', url: 'https://github.com/sydevs/SahajCloud/pull/5#discussion_r1' }] }
  const p = evaluatePr(pr({ threads: [t] }), config)
  const c = p.find((a) => a.type === 'comment')
  assert.equal(c.key, 'approved-thread PRRT_1')
  assert.match(c.body, /discussion_r1/)
})

// ---- a member's PR (why: docs/why.md#a-members-pr-gets-the-loop)

// antontcymbal: a member whose PR the bot does not approve (mergePolicy.proxyApprove).
test("a member's ready PR gets the critic and a reviewer", () => {
  const ready = pr({ pull: { user: { login: 'antontcymbal' }, autoMergeArmed: false }, normalized: { reviewDecision: null } })
  assert.deepEqual(types(evaluatePr(ready, config)), ['fire:review-pr'], 'the critic first; nobody is asked to review yet')
  const reviewed = pr({ pull: { user: { login: 'antontcymbal' }, autoMergeArmed: false }, normalized: { reviewDecision: null }, reviews: [{ user: { login: 'sydevs-bot' }, body: '## 🧐 Adversarial review', submitted_at: hoursAgo(1) }] })
  assert.deepEqual(types(evaluatePr(reviewed, config)), ['requestReviewer', 'armAutoMerge'], 'asked once the critic has run')
})

// The one draft rule: a draft is the loop's turn, ready is a person's, and only
// the loop moves one to the other. (why: docs/why.md#draft-is-the-prs-baton)
test("a member's draft is worked from its first push, and marked ready by the loop", () => {
  const critic = { user: { login: 'sydevs-bot' }, body: '## 🧐 Adversarial review', submitted_at: hoursAgo(1) }
  const draft = (login, over = {}) => pr({ pull: { user: { login }, draft: true, autoMergeArmed: false }, normalized: { reviewDecision: null }, ...over })
  assert.deepEqual(types(evaluatePr(draft('antontcymbal'), config)), ['fire:review-pr'])
  assert.deepEqual(types(evaluatePr(draft('antontcymbal', { reviews: [critic] }), config)), ['markReady', 'requestReviewer', 'armAutoMerge'])
  const red = { green: false, failing: [{ name: 'Lint' }], running: [], reason: 'Lint failed' }
  assert.ok(types(evaluatePr(draft('antontcymbal', { ci: red }), config)).includes('fire:fix-ci'))
  // The owner's: approved by the bot, never armed by it, and no one is asked.
  const owner = draft('Ardnived', { reviews: [critic], headAuthor: 'Ardnived', headCommittedAt: hoursAgo(2) })
  assert.deepEqual(types(evaluatePr(owner, config)), ['markReady', 'proxyApprove'])
})

// ---- paused (why: docs/why.md#a-pr-is-paused-by-a-label)

const asPaused = (over = {}) => pr({ ...over, item: { number: 5, state: 'open', labels: ['paused'] } })
const NEVER = new Set(['fire', 'retry', 'markReady', 'armAutoMerge', 'proxyApprove', 'requestReviewer'])

test('a paused PR starts nothing, whatever it is owed and whatever asks', () => {
  const thread = { isResolved: false, comments: [{ author: 'Ardnived', body: 'rename it', createdAt: hoursAgo(0) }] }
  const red = { green: false, failing: [{ name: 'Lint' }], running: [], reason: 'Lint failed' }
  const owed = [{ threads: [thread] }, { mergeable: 'CONFLICTING' }, { ci: red }, { pull: { draft: true } }, { pull: { autoMergeArmed: false } },
    { record: { pending: { handler: 'fix-ci', reason: '429', retryAfter: hoursAgo(1) } } },
    { mergeable: 'UNKNOWN', record: { fixCi: 0, status: 'pending', pendingSince: hoursAgo(9), dueAttempts: 3 } }]
  for (const over of owed) {
    assert.ok(decide({ ...reconcile, kind: 'pr', number: 5 }, pr(over), config).some((a) => NEVER.has(a.type)), `unpaused, ${JSON.stringify(Object.keys(over))} starts something`)
    for (const reason of ['reconcile', 'sweep-pr', 'sweep-orphan', 'ci', 'thread', 'conflict-scan', 'pull_request.synchronize', 'unlock']) {
      const p = decide({ repo, kind: 'pr', number: 5, reason, facts: {} }, asPaused(over), config)
      assert.ok(!p.some((a) => NEVER.has(a.type) || a.type === 'anomaly' || (a.type === 'record' && a.patch.handback)), `${reason}: ${types(p)}`)
    }
  }
})

test('a pause still turns off a merge nobody read', () => {
  const s = asPaused({ pull: { user: { login: 'Ardnived' }, autoMergeArmed: true, autoMergeBy: 'sydevs-bot' } })
  assert.ok(types(evaluatePr(s, config)).includes('disarmAutoMerge'))
})

// A label put on by hand reaches no verb, so the disarm has to come from the
// pause itself. Armed, the sweep keeps listing the PR until it is off.
test('a pause put on by hand turns off every other arming, once', () => {
  for (const pull of [{ autoMergeArmed: true }, { user: { login: 'Ardnived' }, autoMergeArmed: true, autoMergeBy: 'Ardnived' }]) {
    const plan = types(evaluatePr(asPaused({ pull }), config))
    assert.deepEqual(plan.filter((t) => t === 'disarmAutoMerge'), ['disarmAutoMerge'], JSON.stringify(pull))
  }
  const off = types(evaluatePr(asPaused({ pull: { autoMergeArmed: false } }), config))
  assert.ok(!off.includes('disarmAutoMerge'), 'nothing armed, nothing to disarm')
})

test('a mention on a paused PR is told why nothing happens', () => {
  const target = { repo, kind: 'pr', number: 5, reason: 'issue_comment', facts: { author: 'Ardnived', body: '@sydevs-bot fix the lint', association: 'MEMBER', commentId: 7 } }
  const p = decide(target, asPaused(), config)
  assert.deepEqual(types(p), ['comment'])
  assert.match(p[0].body, /paused/)
})

test("a member's reviewer is asked after the critic and its threads, not before", () => {
  const critic = { user: { login: 'sydevs-bot' }, body: '## 🧐 Adversarial review', submitted_at: hoursAgo(2) }
  const own = { pull: { user: { login: 'antontcymbal' }, autoMergeArmed: false }, normalized: { reviewDecision: null } }
  // The critic's finding still waits on address-review: no reviewer yet.
  const open = pr({ ...own, reviews: [critic], threads: [{ isResolved: false, comments: [{ author: 'sydevs-bot', createdAt: hoursAgo(2), body: 'finding' }] }] })
  assert.ok(!types(evaluatePr(open, config)).includes('requestReviewer'))
  assert.ok(types(evaluatePr(open, config)).includes('fire:address-review'))
  // CI still running: nothing is asked.
  const waiting = pr({ ...own, reviews: [critic], ci: { failing: [], running: ['Lint, Test & Smoke'], green: false, reason: 'running' } })
  assert.ok(!types(evaluatePr(waiting, config)).includes('requestReviewer'))
  // A PR under review.skipWhen has no critic to wait for.
  const small = pr({ ...own, pull: { ...own.pull, changed_files: 1, additions: 3, deletions: 1 } })
  assert.deepEqual(types(evaluatePr(small, config)), ['requestReviewer', 'comment', 'armAutoMerge'])
  assert.ok(evaluatePr(small, config).some((a) => a.type === 'comment' && a.key === 'critic-skipped' && a.body.startsWith('Adversarial review skipped: 1 file(s), 4 changed line(s)')))
  // A member who asked for the reviewer themselves still gets the note: that is
  // the case it exists for, and apply skips the request it duplicates.
  const asked = pr({ ...own, pull: { ...own.pull, changed_files: 1, additions: 3, deletions: 1, requestedReviewers: ['antontcymbal'] } })
  assert.ok(evaluatePr(asked, config).some((a) => a.type === 'comment' && a.key === 'critic-skipped'))
  // A small PR the critic was forced on needs no note.
  const forced = pr({ ...own, pull: { ...own.pull, changed_files: 1, additions: 3, deletions: 1 }, reviews: [critic] })
  assert.ok(!types(evaluatePr(forced, config)).includes('comment'))
})

test("ready_for_review on a member's PR does not ask for a reviewer before the critic; a bot's does", () => {
  const target = { repo, kind: 'pr', number: 5, reason: 'pull_request.ready_for_review', facts: {} }
  const member = pr({ pull: { user: { login: 'Ardnived' }, autoMergeArmed: false }, normalized: { reviewDecision: null } })
  assert.deepEqual(types(decide(target, member, config)).filter((t) => t === 'requestReviewer' || t.startsWith('fire')), ['fire:review-pr'])
  const bot = pr({ pull: { user: { login: 'sydevs-bot' }, autoMergeArmed: false }, normalized: { reviewDecision: null } })
  assert.ok(types(decide(target, bot, config)).includes('requestReviewer'))
})

test("a mention on a member's draft is answered like any other", () => {
  const draft = pr({ pull: { user: { login: 'Ardnived' }, draft: true }, comments: [{ author: 'Ardnived', body: '@sydevs-bot fix the lint', createdAt: hoursAgo(0) }] })
  const p = decide({ repo, kind: 'pr', number: 5, reason: 'issue_comment', facts: { author: 'Ardnived', body: '@sydevs-bot fix the lint', association: 'MEMBER' } }, draft, config)
  assert.deepEqual(types(p), ['note', 'fire:address-review'])
})

// An unresolved thread is the loop's turn unless the bot spoke last, whoever
// opened the thread and whoever opened the PR.
test("the author's own thread on their PR asks the bot, until the bot has the last word", () => {
  const ask = { author: 'Ardnived', body: 'rename this', createdAt: hoursAgo(1) }
  const s = (comments) => pr({ pull: { user: { login: 'Ardnived' } }, threads: [{ isResolved: false, comments }], normalized: { reviewDecision: null }, reviews: [{ user: { login: 'sydevs-bot' }, body: '## 🧐 Adversarial review', submitted_at: hoursAgo(2) }] })
  const asks = (x) => evaluatePr(x, config).some((a) => a.type === 'fire' && a.handler === 'address-review')
  assert.ok(asks(s([ask])))
  assert.ok(!asks(s([ask, { author: 'sydevs-bot', body: 'Renamed.', createdAt: hoursAgo(0) }])))
})

test("on a member's PR an inline-only review by another person asks the bot", () => {
  const theirs = { isResolved: false, comments: [{ author: 'antontcymbal', body: 'rename it', createdAt: hoursAgo(0) }] }
  // A review with no body: the ask lives only in its inline comments.
  const reviews = [{ user: { login: 'sydevs-bot' }, body: '## 🧐 Adversarial review', submitted_at: hoursAgo(2) }, { user: { login: 'antontcymbal' }, state: 'COMMENTED', body: '', submitted_at: hoursAgo(0) }]
  const s = pr({ pull: { user: { login: 'Ardnived' } }, threads: [theirs], reviews, normalized: { reviewDecision: null } })
  assert.ok(evaluatePr(s, config).some((a) => a.type === 'fire' && a.handler === 'address-review'))
})

test('an outside PR answers a mention and nothing else', () => {
  const s = pr({ pull: { user: { login: 'dependabot[bot]' } } })
  assert.deepEqual(evaluatePr(s, config), [])
})

// ---- the Status write itself ---------------------------------------------

function boardGh(boardName) {
  const calls = []
  const gh = {
    calls,
    rest: {
      issues: {
        listComments: async () => ({ data: [] }),
        createComment: async (a) => { calls.push(['createComment', a]); return { data: { id: 1 } } },
        updateComment: async (a) => { calls.push(['updateComment', a]); return { data: {} } },
        listForRepo: async () => ({ data: [] }),
        create: async () => ({ data: { number: 400 } }),
      },
    },
    graphql: async (q, v) => {
      if (q.includes('projectV2(number')) return { organization: { projectV2: { id: 'P', status: { id: 'F', options: Object.values(config.projects.status).map((name, i) => ({ id: `o${i}`, name })) } } } }
      if (q.includes('projectItems')) return { node: { projectItems: { nodes: [{ id: 'I', project: { number: config.projects.number }, fieldValueByName: { name: boardName } }] } } }
      if (q.includes('updateProjectV2ItemFieldValue')) { calls.push(['status', v.o]); return {} }
      return {}
    },
    paginate: async () => [],
  }
  return gh
}

// A transfer used to be the last action `route` could plan. A drained unlock
// can now put a plan behind one, and `t.number` stops being this issue the
// moment it moves.
test('nothing is written to an issue that has moved', async () => {
  const gh = boardGh('Awaiting')
  gh.rest.repos = { get: async () => ({ data: { node_id: 'R2' } }) }
  const inner = gh.graphql
  gh.graphql = async (q, v) => (q.includes('transferIssue')
    ? { transferIssue: { issue: { number: 77 } } }
    : inner(q, v))
  gh.rest.issues.addLabels = async (a) => { gh.calls.push(['addLabels', a]); return { data: {} } }
  const snapshot = issue({ item: { number: 9, state: 'open', labels: [], nodeId: 'N9' }, record: {} })
  const plan = [{ type: 'transfer', repo: 'SahajAtlasWeb', milestone: null }, { type: 'label', add: ['proposal'], remove: [] }, { type: 'syncStatus' }]
  await apply({ gh, target: { repo, kind: 'issue', number: 9, reason: 'issue_comment' }, snapshot, plan, config, env: {}, dryRun: false, core: { info: () => {} }, now })
  assert.equal(gh.calls.filter(([k]) => k === 'addLabels').length, 0, 'the label would land on whatever holds number 9 now')
  assert.equal(gh.calls.filter(([k]) => k === 'status').length, 0, 'and the Status was already guarded')
})

test('a board value nobody wrote is a drag: reverted and journalled', async () => {
  const gh = boardGh('Done')
  const snapshot = issue({ item: { number: 9, state: 'open', labels: [], nodeId: 'N9' }, record: { status: 'awaiting' } })
  const logs = []
  await apply({ gh, target: { repo, kind: 'issue', number: 9, reason: 'reconcile' }, snapshot, plan: [{ type: 'syncStatus' }], config, env: {}, dryRun: false, core: { info: (m) => logs.push(m) }, now })
  assert.ok(gh.calls.some(([k, o]) => k === 'status' && o === 'o0'), 'written back to Awaiting')
  assert.ok(logs.some((m) => /board drag reverted: Done → Awaiting/.test(m)))
})

test('the Pending clock starts when a wait the machinery owns begins, and stops when it ends', async () => {
  const gh = boardGh('Awaiting')
  const snapshot = issue({ item: { number: 9, state: 'open', labels: [], nodeId: 'N9' }, record: { status: 'awaiting', approved: { by: 'Ardnived' } } })
  await apply({ gh, target: { repo, kind: 'issue', number: 9, reason: 'reconcile' }, snapshot, plan: [{ type: 'syncStatus' }], config, env: {}, dryRun: false, core: { info: () => {} }, now })
  assert.equal(snapshot.record.pendingSince, now.toISOString())
  assert.equal(snapshot.record.status, 'pending')
  const done = issue({ item: { number: 9, state: 'closed', labels: [], nodeId: 'N9' }, record: { status: 'pending', pendingSince: hoursAgo(1), dueAttempts: 2 } })
  await apply({ gh: boardGh('Pending'), target: { repo, kind: 'issue', number: 9, reason: 'issues.closed' }, snapshot: done, plan: [{ type: 'syncStatus' }], config, env: {}, dryRun: false, core: { info: () => {} }, now })
  assert.equal(done.record.pendingSince, null)
  assert.equal(done.record.dueAttempts, 0)
})

test('a GraphQL refusal is handed over by its own words; an invalid input still throws', async () => {
  // sydevs/SahajAtlasWeb#340: enablePullRequestAutoMerge answered a GraphQL
  // UNPROCESSABLE, "Pull request is in clean status". That carries no HTTP
  // status, so handOver rethrew it and the pass died before syncStatus.
  const err = (type, message) => Object.assign(new Error(`Request failed due to following response errors: - ${message}`), { errors: [{ type, message }] })
  const arming = (e) => {
    const gh = boardGh('Pending')
    const real = gh.graphql
    gh.graphql = async (q, v) => (String(q).includes('enablePullRequestAutoMerge') ? Promise.reject(e) : real(q, v))
    return gh
  }
  const snap = () => pr({ item: { number: 5, state: 'open', labels: [], nodeId: 'PR1' }, pull: { nodeId: 'PR1', autoMergeArmed: false } })
  const run = (gh, snapshot) => apply({ gh, target: { repo, kind: 'pr', number: 5, reason: 'reconcile' }, snapshot, plan: [{ type: 'armAutoMerge' }], config, env: {}, dryRun: false, core: { info: () => {} }, now })

  const clean = arming(err('UNPROCESSABLE', 'Pull request is in clean status'))
  const s = snap()
  await run(clean, s)
  assert.match(handover(clean), /in clean status/, "handed over in GitHub's own words")
  assert.equal(s.pr.autoMergeArmed, false, 'and nothing claims it is armed')

  // Auto-merge off is a repo setting, not a bug, and GraphQL answers it
  // UNPROCESSABLE too — so the words have to carry it.
  const off = arming(err('UNPROCESSABLE', 'Pull request Auto merge is not allowed for this repository'))
  await run(off, snap())
  assert.match(handover(off), /not allowed for this repository/, 'auto-merge off is handed over')

  // A permission we do not hold reads as a refusal from its type alone.
  const forbidden = arming(err('FORBIDDEN', 'Your token has not been granted the scopes necessary'))
  await run(forbidden, snap())
  assert.ok(handover(forbidden), 'a FORBIDDEN type is a refusal, status or not')

  // A wrong node id is a bug, and a loud job is how we find it.
  await assert.rejects(() => run(arming(err('UNPROCESSABLE', "Could not resolve to a node with the global id of 'nope'")), snap()), /Could not resolve to a node/)
})

test('a REST refusal is handed over by its words; a REST 422 is invalid input and throws', async () => {
  // 422 is the REST spelling of UNPROCESSABLE, so the same split applies: a
  // reviewer login nobody can request a review from is a config bug, and a
  // loud job is how we find it. (why: docs/why.md#a-write-we-cannot-make-is-handed-over-not-thrown)
  const requesting = (e) => {
    const gh = boardGh('Awaiting')
    gh.rest.pulls = { requestReviewers: async () => { throw e } }
    return gh
  }
  const snap = () => pr({ pull: { user: { login: 'sydevs-bot' }, requestedReviewers: [] } })
  const run = (gh, snapshot) => apply({ gh, target: { repo, kind: 'pr', number: 5, reason: 'reconcile' }, snapshot, plan: [{ type: 'requestReviewer' }], config, env: {}, dryRun: false, core: { info: () => {} }, now })

  const forbidden = requesting(Object.assign(new Error('Resource not accessible by integration'), { status: 403 }))
  const s = snap()
  await run(forbidden, s)
  assert.match(handover(forbidden), /not accessible/, 'a 403 is a permission, handed over')
  assert.deepEqual(s.pr.requestedReviewers, [], 'and nobody is recorded as asked')

  const typo = requesting(Object.assign(new Error('Reviews may only be requested from collaborators'), { status: 422 }))
  await assert.rejects(() => run(typo, snap()), /only be requested from collaborators/)
  assert.equal(handover(typo), undefined, 'a bug says nothing to the reviewer')
})

test('no pass but a person\'s verb approves a goal\'s children', () => {
  // The migration records `approved` on goals that were planned, so a
  // reconcile or an unblock that started their children would build tickets
  // nobody approved.
  const kids = [{ repo, number: 10, state: 'open', prs: 0, blockedByOpen: [] }]
  const g = (over) => issue({ item: { type: 'Roadmap' }, children: kids, record: { approved: { by: 'Ardnived' }, dispatches: [{ handler: 'implement-roadmap' }] }, ...over })
  assert.ok(!decide(reconcile, g(), config).some((a) => a.type === 'targets' || a.type === 'fire'), 'reconcile leaves a goal alone')
  const unblocked = decide({ ...reconcile, reason: 'unblock-check', facts: { closedNumber: 3 } }, g(), config)
  assert.ok(!unblocked.some((a) => a.type === 'targets' || a.type === 'fire'), 'an unblock never approves children')
  const unplanned = decide({ ...reconcile, reason: 'unblock-check', facts: { closedNumber: 3 } }, g({ children: [], record: { approved: { by: 'Ardnived' } } }), config)
  assert.ok(unplanned.some((a) => a.type === 'fire' && a.handler === 'implement-roadmap'), 'an approved, unplanned goal is planned when its blocker closes')
})

// (why: docs/why.md#the-owner-arms-their-own-pr)
test('disarming turns auto-merge off by the PR\'s node id, and only when it is on', async () => {
  const gh = boardGh('Pending')
  const real = gh.graphql
  gh.graphql = async (q, v) => { if (String(q).includes('disablePullRequestAutoMerge')) gh.calls.push(['disarm', v.id]); return real(q, v) }
  const run = (snapshot) => apply({ gh, target: { repo, kind: 'pr', number: 5, reason: 'reconcile' }, snapshot, plan: [{ type: 'disarmAutoMerge' }], config, env: {}, dryRun: false, core: { info: () => {} }, now })
  const armed = pr({ item: { number: 5, state: 'open', labels: [], nodeId: 'PR1' }, pull: { nodeId: 'PR1', autoMergeArmed: true, autoMergeBy: 'sydevs-bot' } })
  await run(armed)
  assert.deepEqual(gh.calls.filter(([k]) => k === 'disarm'), [['disarm', 'PR1']])
  assert.equal(armed.pr.autoMergeArmed, false)
  await run(armed)
  assert.equal(gh.calls.filter(([k]) => k === 'disarm').length, 1, 'already off: nothing sent')
})
