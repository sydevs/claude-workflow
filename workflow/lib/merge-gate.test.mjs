// node --test workflow/lib/merge-gate.test.mjs
//
// Table-driven. The gate's wrong answers were silent and in both directions
// (see the header of merge-gate.mjs), so each row is one answer it can give,
// plus the shapes that must NOT give it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ciVerdict,
  checksOf,
  latestPerName,
  normalizeRest,
  repoHasWorkflows,
  requiredOnly,
  reviewDecisionFrom,
  setRepoWorkflows,
} from './merge-gate.mjs'

const run = (name, conclusion, extra = {}) => ({ name, status: conclusion ? 'completed' : 'in_progress', conclusion, ...extra })
const review = (login, state, at) => ({ user: { login }, state, submitted_at: at })

/** A REST-shaped snapshot that is mergeable, with every field overridable. */
function snapshot(over = {}) {
  return {
    pr: { number: 7, mergeable: true, mergeable_state: 'clean' },
    checkRuns: { check_runs: [run('test', 'success')] },
    statuses: { statuses: [] },
    reviews: [review('boss', 'APPROVED', '2026-01-01T00:00:00Z')],
    reviewAuthority: ['boss'],
    ...over,
  }
}
test('ciVerdict: no CI configured is green only when the repo really has none', () => {
  const empty = { commits: { nodes: [{ commit: { statusCheckRollup: { contexts: { nodes: [] } } } }] } }
  setRepoWorkflows('t/no-ci', false)
  assert.equal(ciVerdict(empty, 't/no-ci').green, true)
  setRepoWorkflows('t/has-ci', true)
  const v = ciVerdict(empty, 't/has-ci')
  assert.equal(v.green, false)
  assert.match(v.reason, /no check runs/)
  // Unknown repos default to "has CI": the safe direction.
  assert.equal(repoHasWorkflows('t/never-seen'), true)
})

test('ciVerdict: a commit status alone never stands in for a check run', () => {
  setRepoWorkflows('t/status-only', true)
  const pr = normalizeRest(snapshot({ checkRuns: { check_runs: [] }, statuses: { statuses: [{ context: 'railway', state: 'success' }] } }))
  const v = ciVerdict(pr, 't/status-only')
  assert.equal(v.green, false)
  assert.match(v.reason, /no check runs/)
})

test('ciVerdict: conclusions map to green, failing or running', () => {
  setRepoWorkflows('t/c', true)
  const rows = [
    ['success', true],
    ['neutral', true],
    ['skipped', true],
    ['failure', false],
    ['timed_out', false],
    ['cancelled', false],
    ['action_required', false],
    ['stale', false],
    [null, false],
  ]
  for (const [conclusion, green] of rows) {
    const v = ciVerdict(normalizeRest(snapshot({ checkRuns: { check_runs: [run('x', conclusion)] } })), 't/c')
    assert.equal(v.green, green, String(conclusion))
  }
  const pendingStatus = normalizeRest(snapshot({ statuses: { statuses: [{ context: 'deploy', state: 'pending' }] } }))
  assert.match(ciVerdict(pendingStatus, 't/c').reason, /still running: deploy/)
  const failedStatus = normalizeRest(snapshot({ statuses: { statuses: [{ context: 'deploy', state: 'error' }] } }))
  assert.match(ciVerdict(failedStatus, 't/c').reason, /failing: deploy/)
})

test('latestPerName: the highest id per name wins, whatever the order', () => {
  const out = latestPerName([
    { name: 'a', id: 5, conclusion: 'success' },
    { name: 'a', id: 2, conclusion: 'cancelled' },
    { name: 'b', id: 1, conclusion: 'failure' },
  ])
  assert.deepEqual(out.map((r) => [r.name, r.id]).sort(), [['a', 5], ['b', 1]])
  assert.deepEqual(latestPerName(undefined), [])
})

test('requiredOnly: keeps required contexts, lists red others as advisory, queues the missing', () => {
  const checkRuns = { check_runs: [run('test', 'success', { id: 1 }), run('preview', 'failure', { id: 2, details_url: 'https://x/p' })] }
  const statuses = { statuses: [{ context: 'railway', state: 'failure', target_url: 'https://r/d' }] }

  const unread = requiredOnly({ checkRuns, statuses, required: null })
  assert.equal(unread.checkRuns.check_runs.length, 2, 'unknown ruleset: every check counts')
  assert.deepEqual(unread.advisory, [])

  const r = requiredOnly({ checkRuns, statuses, required: ['test', 'lint'] })
  assert.deepEqual(r.checkRuns.check_runs.map((c) => [c.name, c.status]), [['test', 'completed'], ['lint', 'queued']])
  assert.deepEqual(r.advisory, [
    { name: 'preview', kind: 'check', targetUrl: 'https://x/p' },
    { name: 'railway', kind: 'status', targetUrl: 'https://r/d' },
  ])

  // Nothing required has reported: no invented queued rows.
  const none = requiredOnly({ checkRuns: { check_runs: [] }, statuses: { statuses: [] }, required: ['test'] })
  assert.deepEqual(none.checkRuns.check_runs, [])
})

test('checksOf: flattens a rollup, and tolerates a PR without one', () => {
  assert.deepEqual(checksOf({}), [])
  const pr = normalizeRest(snapshot({ statuses: { statuses: [{ context: 'ctx', state: 'success' }] } }))
  assert.deepEqual(checksOf(pr), [
    { name: 'test', kind: 'check', state: 'SUCCESS' },
    { name: 'ctx', kind: 'status', state: 'SUCCESS' },
  ])
})

test('reviewDecisionFrom: an allowlist decides, and only the latest state-bearing review counts', () => {
  const t = (n) => `2026-01-0${n}T00:00:00Z`
  const rows = [
    ['no authority derives nothing', [review('boss', 'APPROVED', t(1))], [], null],
    ['stranger cannot approve', [review('stranger', 'APPROVED', t(1))], ['boss'], null],
    ['approved', [review('boss', 'APPROVED', t(1))], ['boss'], 'APPROVED'],
    ['login match ignores case', [review('BOSS', 'APPROVED', t(1))], ['boss'], 'APPROVED'],
    ['later change request wins', [review('boss', 'APPROVED', t(1)), review('boss', 'CHANGES_REQUESTED', t(2))], ['boss'], 'CHANGES_REQUESTED'],
    ['later approval wins', [review('boss', 'CHANGES_REQUESTED', t(1)), review('boss', 'APPROVED', t(2))], ['boss'], 'APPROVED'],
    ['a comment never clears a decision', [review('boss', 'APPROVED', t(1)), review('boss', 'COMMENTED', t(2))], ['boss'], 'APPROVED'],
    ['dismissal clears an approval', [review('boss', 'APPROVED', t(1)), review('boss', 'DISMISSED', t(2))], ['boss'], null],
    ['any authorized change request blocks', [review('a', 'APPROVED', t(1)), review('b', 'CHANGES_REQUESTED', t(1))], ['a', 'b'], 'CHANGES_REQUESTED'],
    ['no reviews', [], ['boss'], null],
  ]
  for (const [name, list, authorized, want] of rows) assert.equal(reviewDecisionFrom(list, { authorized }), want, name)
})

test('normalizeRest: the decision comes from the reviews, and a snapshot cannot invent an approval', () => {
  assert.equal(normalizeRest(snapshot()).reviewDecision, 'APPROVED')
  assert.equal(normalizeRest(snapshot({ reviews: [] })).reviewDecision, null)
  assert.equal(normalizeRest(snapshot({ reviewAuthority: [] })).reviewDecision, null)
  assert.equal(normalizeRest(snapshot({ reviewDecision: 'APPROVED', reviews: [] })).reviewDecision, null)
})

test('normalizeRest: mergeability maps to the GraphQL spelling the dispatcher reads', () => {
  const rows = [[true, 'MERGEABLE'], [false, 'CONFLICTING'], [null, 'UNKNOWN'], [undefined, 'UNKNOWN']]
  for (const [mergeable, want] of rows) assert.equal(normalizeRest(snapshot({ pr: { mergeable } })).mergeable, want, String(mergeable))
  assert.equal(normalizeRest(snapshot({ pr: { mergeable_state: 'dirty' } })).mergeStateStatus, 'DIRTY')
  assert.equal(normalizeRest(snapshot({ pr: {} })).mergeStateStatus, '')
})
