// Status is derived, never read: one function of the snapshot a plan leaves.
// (why: docs/why.md#status-is-derived-never-read)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { deriveStatus } from '../status.mjs'

const config = JSON.parse(readFileSync(new URL('../../loop-config.json', import.meta.url), 'utf-8'))
const now = new Date('2026-10-27T12:00:00Z')
const repo = { owner: 'sydevs', name: 'SahajCloud', full: 'sydevs/SahajCloud' }

function issue(over = {}) {
  const { item, ...rest } = over
  return {
    kind: 'issue', repo, now,
    item: { number: 9, state: 'open', labels: [], type: 'Feature', ...item },
    record: {}, blockedByOpen: [], park: { until: null, passed: false }, openPrsClosingIt: [], openQuestions: { open: 0 }, children: [], parent: null,
    ...rest,
  }
}
const key = (s) => deriveStatus(s, config, now).key

test('an issue: every lane, from the facts alone', () => {
  assert.equal(key(issue()), 'awaiting', 'no verdict yet')
  assert.equal(key(issue({ item: { state: 'closed' } })), 'done')
  assert.equal(key(issue({ item: { labels: ['bot:working'] } })), 'working')
  assert.equal(key(issue({ openPrsClosingIt: [{ repo, number: 12 }] })), 'done', 'an issue whose PR is open')
  assert.match(deriveStatus(issue({ openPrsClosingIt: [{ repo: { owner: 'sydevs', name: 'claude-workflow', full: 'sydevs/claude-workflow' }, number: 378 }] }), config, now).reason, /^sydevs\/claude-workflow#378 is open for it$/, 'a PR in another repository is named in full')
  assert.equal(key(issue({ blockedByOpen: [{ owner: 'sydevs', repo: 'SahajCloud', number: 4, state: 'open' }] })), 'blocked')
  assert.equal(key(issue({ blockedByOpen: [{ number: 4 }], record: { approved: { by: 'Ardnived' } } })), 'pending', 'approved and blocked waits, approval kept')
  assert.equal(key(issue({ park: { until: '2026-12-01', passed: false } })), 'hold')
  assert.equal(key(issue({ park: { until: '2026-10-01', passed: true } })), 'awaiting', 'a passed hold is yours again')
  assert.equal(key(issue({ record: { approved: { by: 'Ardnived' } } })), 'pending', 'approved and free: implement is owed')
  assert.equal(key(issue({ record: { approved: { by: 'Ardnived' } }, openQuestions: { open: 1 } })), 'awaiting', 'an open question beats the approval')
  assert.equal(key(issue({ record: { pending: { handler: 'revise', reason: '429 rate limited' } } })), 'pending', 'a retry is the machinery\'s')
  assert.equal(key(issue({ record: { approved: { by: 'x' }, handback: { reason: 'did not finish after 3 attempts' } } })), 'awaiting', 'a hand-back is yours')
  assert.equal(key(issue({ blockedByOpen: [{ number: 4 }], record: { handback: { reason: 'x' } } })), 'blocked', 'a blocker comes before a hand-back')
})

test('a blocker reads the same on the board as in a comment', () => {
  // One list, one renderer: `decide.mjs` says the same of the same blocker.
  // (why: docs/why.md#a-reference-carries-its-repository)
  const of = (blocker) => deriveStatus(issue({ blockedByOpen: [blocker] }), config, now).reason
  assert.equal(of({ owner: 'sydevs', repo: 'SahajCloud', number: 695, state: 'open' }), 'waits on #695', 'its own repository')
  assert.equal(of({ owner: 'sydevs', repo: 'SahajAtlasWeb', number: 695, state: 'open' }), 'waits on sydevs/SahajAtlasWeb#695', 'another one')
})

test('a Pending wait the machinery owns carries a due; a wait on another item does not', () => {
  assert.equal(deriveStatus(issue({ record: { approved: { by: 'x' } } }), config, now).due, true)
  assert.equal(deriveStatus(issue({ blockedByOpen: [{ number: 4 }], record: { approved: { by: 'x' } } }), config, now).due, false)
})

const goal = (over = {}) => issue({ item: { type: 'Roadmap', ...(over.item || {}) }, ...over })
const child = (n, over = {}) => ({ repo, number: n, state: 'open', prs: 0, locked: false, blockedByOpen: [], holdUntil: null, ...over })

test('a goal is yours while it needs its own verdict, then follows its children', () => {
  assert.equal(key(goal()), 'awaiting', 'plan it with implement')
  assert.equal(key(goal({ children: [child(1)] })), 'awaiting', 'approve the plan')
  assert.equal(key(goal({ openQuestions: { open: 2 }, record: { approved: { by: 'x' } } })), 'awaiting')
  assert.equal(key(goal({ item: { type: 'Roadmap', labels: ['bot:working'] } })), 'working')
  assert.equal(key(goal({ blockedByOpen: [{ number: 3 }] })), 'blocked')
  const approved = { approved: { by: 'Ardnived' } }
  assert.equal(key(goal({ record: approved, children: [child(1, { prs: 1 }), child(2)] })), 'pending', 'in delivery')
  assert.equal(key(goal({ record: approved, children: [child(1, { blockedByOpen: [{ number: 7 }] }), child(2, { blockedByOpen: [{ number: 8 }] })] })), 'blocked', 'every open child blocked')
  assert.equal(key(goal({ record: approved, children: [child(1, { holdUntil: '2026-12-01' })] })), 'hold', 'every open child held')
  assert.equal(key(goal({ record: approved, children: [child(1, { state: 'closed' })] })), 'awaiting', 'every child closed and the goal open: the check found a gap')
  assert.equal(key(goal({ record: { ...approved, verifyDue: true }, children: [child(1, { state: 'closed' })] })), 'pending', 'the completion check is owed')
})

function pr(over = {}) {
  const { pull, ...rest } = over
  return {
    kind: 'pr', repo, now,
    item: { number: 5, state: 'open', labels: [] },
    record: {}, threads: [], reviews: [], comments: [], headCommittedAt: '2026-10-25T00:00:00Z',
    pr: { number: 5, state: 'open', draft: false, user: { login: 'sydevs-bot' }, head: { sha: 'abc' }, autoMergeArmed: true, ...pull },
    mergeable: 'MERGEABLE', ci: { green: true, failing: [], running: [] }, normalized: { reviewDecision: null },
    ...rest,
  }
}
const question = { isResolved: false, comments: [{ author: 'sydevs-bot', body: 'A or B?\n<!-- sydevs-question -->', createdAt: '2026-10-25T00:00:00Z' }] }

test('a PR: review is yours, the queue is the machinery\'s, and a question thread is yours even when approved', () => {
  assert.equal(key(pr()), 'awaiting', 'review')
  assert.equal(key(pr({ pull: { state: 'closed', merged: true } })), 'done')
  assert.equal(key(pr({ item: { number: 5, state: 'open', labels: ['bot:working'] } })), 'working')
  assert.equal(key(pr({ normalized: { reviewDecision: 'APPROVED' } })), 'pending', 'approved and armed')
  // (why: docs/why.md#the-owner-arms-their-own-pr)
  const owner = { user: { login: config.mergePolicy.proxyApprove[0] } }
  assert.equal(key(pr({ pull: { ...owner, autoMergeArmed: false }, normalized: { reviewDecision: 'APPROVED' } })), 'awaiting', 'the owner\'s approved PR waits for them to arm it')
  assert.equal(key(pr({ pull: { ...owner, autoMergeArmed: true }, normalized: { reviewDecision: 'APPROVED' } })), 'pending', 'and is the queue\'s once they have')
  // sydevs/SahajAtlasWeb#328 and sydevs/WeMeditateWeb#198: approved, armed,
  // and held by an open question nobody was told about.
  assert.equal(key(pr({ normalized: { reviewDecision: 'APPROVED' }, threads: [question] })), 'awaiting')
  assert.equal(key(pr({ normalized: { reviewDecision: 'APPROVED' }, mergeable: 'CONFLICTING' })), 'pending', 'a conflict is the machinery\'s, approved or not')
  assert.equal(key(pr({ pull: { draft: true } })), 'pending', 'a bot draft is still being built')
  assert.equal(key(pr({ pull: { draft: true, user: { login: 'Ardnived' } } })), 'pending', 'a member\'s draft is the loop\'s too')
  assert.equal(key(pr({ item: { number: 5, state: 'open', labels: ['paused'] }, pull: { draft: true } })), 'awaiting', 'paused is a person\'s turn')
  assert.equal(key(pr({ pull: { user: { login: 'dependabot[bot]' } }, normalized: { reviewDecision: 'APPROVED' } })), 'awaiting', 'an outside PR is only ever yours')
  assert.equal(key(pr({ repo: { ...repo, name: 'claude-workflow' }, normalized: { reviewDecision: 'APPROVED' } })), 'pending', 'claude-workflow is armed like the rest')
  const noMerge = { ...config, mergePolicy: { ...config.mergePolicy, loopMayNotMerge: ['claude-workflow'] } }
  assert.equal(deriveStatus(pr({ repo: { ...repo, name: 'claude-workflow' }, normalized: { reviewDecision: 'APPROVED' } }), noMerge, now).key, 'awaiting', 'a repo the loop may not merge')
  const producer = [{ owner: 'sydevs', repo: 'SahajAtlasWeb', number: 1, state: 'open' }]
  assert.equal(key(pr({ normalized: { reviewDecision: 'APPROVED' }, linkedBlockedOpen: producer })), 'pending')
  assert.equal(deriveStatus(pr({ normalized: { reviewDecision: 'APPROVED' }, linkedBlockedOpen: producer }), config, now).due, false, 'waiting on its producer has no due')
  assert.match(deriveStatus(pr({ normalized: { reviewDecision: 'APPROVED' }, linkedBlockedOpen: producer }), config, now).reason, /merges after sydevs\/SahajAtlasWeb#1$/, 'a producer elsewhere is named in full')
})

// A stood-down address-review fires nothing, and a draft never reaches the
// reply arm, so the due is what carries the PR to `dueStep` and a person.
// (why: docs/why.md#a-stood-down-address-review-is-not-asked-again)
test('a stood-down own-rooted thread still reads Pending, and still carries a due', () => {
  const root = { isResolved: false, comments: [{ author: 'sydevs-bot', body: 'finding', createdAt: '2026-10-25T00:00:00Z' }] }
  const standDown = { author: 'sydevs-bot', body: 'Nothing to answer here yet.', createdAt: '2026-10-25T01:00:00Z' }
  const stood = (pull) => deriveStatus(pr({ pull, threads: [root], comments: [standDown] }), config, now)
  assert.deepEqual([stood().key, stood().reason], ['pending', 'a reply is owed'], 'ready: the reply arm answers')
  assert.equal(stood({ draft: true }).key, 'pending', 'a draft is answered before that arm')
  assert.equal(stood({ draft: true }).due, true, 'and the due is what reaches dueStep')
})

// sydevs/SahajCloud#1219 read Awaiting "review" while CI ran, armed by its
// owner: nobody reviews the owner's PR, the bot approves it.
// (why: docs/why.md#the-owners-arming-vouches-for-the-bots-commits)
test('the owner\'s unapproved PR is the machinery\'s until the bot holds its approval for them', () => {
  const login = config.mergePolicy.proxyApprove[0]
  const owner = (pull = {}, rest = {}) => pr({ pull: { user: { login }, autoMergeArmed: false, ...pull }, headAuthor: login, ...rest })
  const running = { green: false, failing: [], running: [{ name: 'CI' }] }
  const st = (s) => deriveStatus(s, config, now)
  assert.deepEqual([st(owner({}, { ci: running })).key, st(owner({}, { ci: running })).due], ['pending', true], 'CI running')
  assert.equal(key(owner()), 'pending', 'green, its own head: the approval is owed')
  const held = st(owner({}, { headAuthor: 'sydevs-bot' }))
  assert.equal(held.key, 'awaiting', 'the bot\'s head, unarmed: the owner vouches')
  assert.match(held.reason, /approve/)
  const armed = { autoMergeArmed: true, autoMergeBy: login }
  assert.equal(key(owner(armed, { headAuthor: 'sydevs-bot' })), 'pending', 'armed by the owner: the arming vouches')
  assert.equal(key(owner({ autoMergeArmed: true, autoMergeBy: 'sydevs-bot' }, { headAuthor: 'sydevs-bot' })), 'awaiting', 'an arming of the bot\'s own does not')
  const replied = { isResolved: false, comments: [{ author: 'sydevs-bot', body: 'finding', createdAt: '2026-10-25T00:00:00Z' }, { author: 'sydevs-bot', body: 'fixed in abc', createdAt: '2026-10-25T01:00:00Z' }] }
  assert.equal(key(owner(armed, { headAuthor: 'sydevs-bot', threads: [replied] })), 'awaiting', 'a thread waits on the owner, armed or not')
  // CI finishing does not release the hold, so the wait is theirs while it runs.
  const heldWhileCi = st(owner({}, { headAuthor: 'sydevs-bot', ci: running }))
  assert.equal(heldWhileCi.key, 'awaiting', 'CI running over an unvouched bot head is still the owner\'s')
  assert.match(heldWhileCi.reason, /approve/)
  // `proxyPlan`'s third outcome: no pass approves an unread head, so it is not
  // a wait the machinery owns.
  const unread = st(owner({}, { headAuthor: null }))
  assert.equal(unread.key, 'awaiting', 'an unread head author is the owner\'s to clear')
  assert.equal(unread.due, false)
  assert.equal(st(owner({}, { headCommittedAt: null })).key, 'awaiting', 'an unread head commit too')
})

test('a bot finding the bot has not answered is its own turn, not yours', () => {
  const finding = { isResolved: false, comments: [{ author: 'sydevs-bot', body: 'finding', createdAt: '2026-10-25T00:00:00Z' }] }
  assert.equal(key(pr({ threads: [finding] })), 'pending', 'address-review owes the reply')
  const replied = { isResolved: false, comments: [...finding.comments, { author: 'sydevs-bot', body: 'fixed in abc', createdAt: '2026-10-25T01:00:00Z' }] }
  assert.equal(key(pr({ normalized: { reviewDecision: 'APPROVED' }, threads: [replied] })), 'awaiting', 'answered and unresolved: yours to resolve')
})

test('a goal planned before approval lived in the record reads as approved', () => {
  // sydevs/SahajAtlasWeb#266: two plans ran, four children shipped, and no
  // `approved` was ever recorded.
  const planned = goal({ record: { dispatches: [{ handler: 'revise-roadmap' }, { handler: 'implement-roadmap' }] }, children: [child(1, { state: 'closed' }), child(2)] })
  assert.equal(key(planned), 'pending')
})

test('a planned goal whose tickets are all still proposals awaits its verdict', () => {
  // sydevs/SahajCloud#902: planned, one child shipped, four proposals nobody approved.
  const s = goal({ record: { dispatches: [{ handler: 'implement-roadmap' }] }, children: [child(1, { state: 'closed' }), child(2, { proposal: true, blockedByOpen: [{ number: 9 }] }), child(3, { proposal: true })] })
  assert.equal(key(s), 'awaiting')
})

// claude-workflow#362: an armed bot PR an Actions check approved read Awaiting
// "review", because the derived reviewDecision counts the reviewer only.
test('a PR an Actions check carries is the machinery\'s: owed, then approved', () => {
  const docs = (check, rest = {}) => pr({ pull: { docsOnly: true, docsCheck: { ever: true, staleIds: [], decision: null, approvedAtHead: false, ...check } }, ...rest })
  assert.deepEqual(deriveStatus(docs({}), config, now), { key: 'pending', reason: "the docs check's approval is owed", due: true })
  assert.deepEqual(deriveStatus(docs({ approvedAtHead: true, decision: 'APPROVED' }), config, now), { key: 'pending', reason: 'approved — the merge queue owes it', due: true })
  assert.equal(key(docs({ approvedAtHead: true, decision: 'REVIEW_REQUIRED' })), 'awaiting', 'the ruleset does not count it: yours')
  const outsider = { isResolved: false, comments: [{ author: 'sydevs-bot', body: 'x' }, { author: 'sydevs-bot', body: 'y' }, { author: 'someone-else', body: 'z' }] }
  assert.equal(key(docs({}, { threads: [outsider] })), 'awaiting', 'an open thread: the check asks you instead')
  const translation = { translationOnly: true, translationCheck: { ever: true, staleIds: [], approvedAtHead: true, decision: 'APPROVED' } }
  assert.equal(deriveStatus(pr({ pull: translation }), config, now).reason, 'approved — the merge queue owes it')
  const sync = { contractSyncOnly: true, contractSync: { attestedAt: '2026-10-27T11:50:00Z', approvedByCheck: true, decision: 'APPROVED' } }
  assert.equal(deriveStatus(pr({ pull: sync }), config, now).reason, 'approved — the merge queue owes it')
  assert.equal(deriveStatus(pr({ pull: { ...sync, contractSync: { attestedAt: '2026-10-27T11:50:00Z', approvedByCheck: false } } }), config, now).reason, "the contract check's approval is owed")
  assert.equal(deriveStatus(pr({ pull: { ...sync, contractSync: { attestedAt: '2026-10-27T10:00:00Z', approvedByCheck: false } } }), config, now).reason, 'review', 'past approveWithinMinutes: yours')
})
