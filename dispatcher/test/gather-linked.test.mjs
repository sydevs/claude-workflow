// The closing references between a PR and its tickets, which cross
// repositories. (why: docs/why.md#a-reference-carries-its-repository)
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gather } from '../gather.mjs'

const config = JSON.parse(readFileSync(new URL('../../loop-config.json', import.meta.url), 'utf-8'))
const bot = { login: config.identity.expectedLogin }

// Verbatim from sydevs/SahajAtlasWeb#507 on 2026-11-26, which closed
// sydevs/SahajCloud#1283: both its runs died on
// `GET /repos/sydevs/SahajAtlasWeb/issues/1283 - 404`.
const target = { repo: { owner: 'sydevs', name: 'SahajAtlasWeb', full: 'sydevs/SahajAtlasWeb' }, kind: 'pr', number: 507, reason: 'ci', facts: { sha: 'abc' } }
const when = { now: new Date('2026-11-26T12:00:00Z') }
const sahajCloud = { owner: 'sydevs', name: 'SahajCloud', full: 'sydevs/SahajCloud' }

const issue = (number, labels = []) => ({ number, node_id: 'I', state: 'open', title: 't', body: '', labels, user: bot, html_url: 'u', comments: 0 })
const prItem = { ...issue(507), node_id: 'PR', pull_request: {} }
/** One `closingIssuesReferences` node, which carries its own repository. */
const node = (number, name, owner = 'sydevs') => ({ number, repository: { name, owner: { login: owner } } })

/**
 * A client that answers per repository: `issues` is keyed `owner/repo#N`, so a
 * number the repository does not hold raises the 404 GitHub raises. Checked
 * against the real surface: `gather` reads an issue only through
 * `rest.issues.get`, and `linkedIssues` swallows a GraphQL error.
 */
function fake({ issues, linked, blocking = null }) {
  const pr = { number: 507, node_id: 'PR', state: 'open', draft: true, merged: false, user: bot, head: { ref: 'claude/fix-507-x', sha: 'abc' }, base: { ref: 'main' }, mergeable: true, mergeable_state: 'clean', changed_files: 3, additions: 40, deletions: 2, requested_reviewers: [] }
  const get = async ({ owner, repo, issue_number: n }) => {
    const key = `${owner}/${repo}#${n}`
    if (!(key in issues)) throw Object.assign(new Error(`GET /repos/${owner}/${repo}/issues/${n} - 404`), { status: 404 })
    return { data: issues[key] }
  }
  return {
    rest: {
      issues: { get, listComments: async () => ({ data: [] }) },
      pulls: { get: async () => ({ data: pr }), listReviews: async () => ({ data: [] }), listReviewComments: async () => ({ data: [] }), list: async () => ({ data: [] }), listFiles: async () => ({ data: [{ filename: 'src/x.ts' }] }) },
      checks: { listForRef: async () => ({ data: { check_runs: [] } }) },
      repos: { getCombinedStatusForRef: async () => ({ data: { statuses: [], state: 'pending' } }) },
    },
    // Only `dependencies` and `parentOf` reach `request`; a test that stubs no
    // dependency keeps the 404 both swallow.
    request: async (route, args) => {
      if (blocking && route.endsWith('/dependencies/blocked_by')) return { data: blocking(args) }
      throw Object.assign(new Error(`${route} - 404`), { status: 404 })
    },
    graphql: async (q) => (String(q).includes('closingIssuesReferences')
      ? { repository: { pullRequest: { closingIssuesReferences: { nodes: linked } } } }
      : { repository: { pullRequest: { reviewThreads: { nodes: [] }, reviewDecision: null, mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN' } } }),
    paginate: async (fn, args) => (await fn(args)).data,
  }
}

test('a PR that closes an issue in another repository is gathered, and the issue is read there', async () => {
  const gh = fake({
    issues: { 'sydevs/SahajAtlasWeb#507': prItem, 'sydevs/SahajCloud#1283': issue(1283) },
    linked: [node(1283, 'SahajCloud')],
  })
  const s = await gather(gh, target, config, when)
  assert.deepEqual(s.linkedIssues, [{ repo: sahajCloud, number: 1283 }])
  assert.deepEqual(s.linkedLocked, [], 'nothing holds it')
})

test("a lock is read on the linked issue's own repository, never a same-numbered neighbour", async () => {
  const gh = fake({
    issues: {
      'sydevs/SahajAtlasWeb#507': prItem,
      // The PR's own repository happens to hold #1283 too — a different ticket.
      'sydevs/SahajAtlasWeb#1283': issue(1283, [{ name: config.labels.lock }]),
      'sydevs/SahajCloud#1283': issue(1283),
    },
    linked: [node(1283, 'SahajCloud')],
  })
  const s = await gather(gh, target, config, when)
  assert.deepEqual(s.linkedLocked, [], 'the locked neighbour is not this PR\'s ticket')
})

test('a closing reference outside the loop repositories is dropped', async () => {
  const gh = fake({
    issues: { 'sydevs/SahajAtlasWeb#507': prItem },
    // Another org's repository, and an outsider's fork of a loop repository.
    linked: [node(1283, 'some-other-repo'), node(9, 'SahajCloud', 'not-sydevs')],
  })
  const s = await gather(gh, target, config, when)
  assert.deepEqual(s.linkedIssues, [], 'the dispatcher does not run there, so no target could be gathered')
})

// The list a consumer's `waits-on` comment and its board Status both render.
// (why: docs/why.md#a-reference-carries-its-repository)
test("a linked ticket's open blockers reach the snapshot as references", async () => {
  const gh = fake({
    issues: { 'sydevs/SahajAtlasWeb#507': prItem, 'sydevs/SahajCloud#1283': issue(1283) },
    linked: [node(1283, 'SahajCloud')],
    // Read on the linked ticket's own repository, and a sibling blocker is
    // normal there: this is the call `blockedByOpen` uses.
    blocking: ({ owner, repo, n }) => (`${owner}/${repo}#${n}` === 'sydevs/SahajCloud#1283'
      ? [{ number: 695, state: 'open', repository: { name: 'SahajCloud', owner: { login: 'sydevs' } } },
         { number: 696, state: 'closed', repository: { name: 'SahajAtlasWeb', owner: { login: 'sydevs' } } }]
      : []),
  })
  const s = await gather(gh, target, config, when)
  assert.deepEqual(s.linkedBlockedOpen, [{ owner: 'sydevs', repo: 'SahajCloud', number: 695, state: 'open' }])
})
