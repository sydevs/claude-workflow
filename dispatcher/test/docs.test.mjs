import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DOCS_APPROVAL_MARKER, docsFacts, docsGlobs, docsVerdict } from '../docs.mjs'
import { decide, evaluatePr } from '../decide.mjs'
import { apply } from '../apply.mjs'

// A bot PR of nothing but documentation gets the critic as any PR does, then
// is approved by Actions. (why: docs/why.md#a-docs-only-bot-pr-is-approved-by-actions)
const real = JSON.parse(readFileSync(new URL('../../loop-config.json', import.meta.url), 'utf8'))
const config = {
  ...real,
  assignment: { ...real.assignment, reviewer: 'Ardnived', respondTo: ['Ardnived'] },
  mergePolicy: { loopMayNotMerge: [], proxyApprove: ['Ardnived'] },
  review: { ...real.review, skipWhen: { maxFiles: 2, maxLines: 40 } },
}
const ok = (repo, paths) => docsVerdict(config, repo, paths).ok

test('any markdown file is documentation in a product repo, agent guides included', () => {
  for (const p of ['README.md', 'AGENTS.md', 'CLAUDE.md', 'docs/embedding.md', 'docs/rules/i18n-and-state.md', 'server/CACHING.md']) {
    assert.ok(ok('SahajAtlasWeb', [p]), p)
  }
})

test('code, MDX and dot directories are not', () => {
  for (const p of ['src/index.ts', 'docs/page.mdx', '.claude/skills/admin-access/SKILL.md', '.claude/rules/code-comments.md', '.github/pull_request_template.md', 'docs.md/x.ts']) {
    assert.ok(!ok('SahajCloud', [p]), p)
  }
  // One code path refuses the whole PR, and names the path.
  const v = docsVerdict(config, 'SahajCloud', ['AGENTS.md', 'src/x.ts'])
  assert.deepEqual(v, { ok: false, reason: 'src/x.ts is not documentation' })
})

test("claude-workflow's skills, guides and the rules they load are the product: only why.md and the README qualify", () => {
  assert.deepEqual(docsGlobs(config, 'claude-workflow'), ['docs/why.md', 'README.md'])
  assert.ok(ok('claude-workflow', ['docs/why.md', 'README.md']))
  for (const p of ['AGENTS.md', 'docs/documentation.md', 'docs/code-comments.md', 'workflow/skills/loop-review-pr/SKILL.md', 'workflow/skills/AGENTS.md', 'workflow/hooks/AGENTS.md']) {
    assert.ok(!ok('claude-workflow', [p]), p)
  }
})

test('an empty list, too many files or no globs is not docs-only', () => {
  assert.ok(!ok('SahajCloud', []))
  assert.match(docsVerdict({ ...config, docsOnly: { ...config.docsOnly, maxFiles: 1 } }, 'SahajCloud', ['a.md', 'b.md']).reason, /more than 1/)
  assert.match(docsVerdict({ ...config, docsOnly: undefined }, 'SahajCloud', ['a.md']).reason, /declares no/)
})

test('docsFacts reads the GraphQL list, and goes to REST only for a move or a short list', async () => {
  let reads = 0
  const gh = (files) => ({ paginate: async () => { reads++; return files }, rest: { pulls: { listFiles: {} } } })
  const ref = { owner: 'sydevs', repo: 'SahajCloud', number: 1 }
  const pr = { changed_files: 2 }
  const node = (path, changeType = 'MODIFIED') => ({ path, changeType })
  assert.deepEqual(await docsFacts(gh([]), ref, pr, config, { totalCount: 2, nodes: [node('docs/a.md'), node('AGENTS.md')] }), { ok: true })
  assert.equal(reads, 0, 'a whole list needs no REST read')
  // GraphQL has no old name for a move, so REST supplies it.
  const moved = await docsFacts(gh([{ filename: 'docs/a.md', previous_filename: 'src/a.ts' }]), ref, { changed_files: 1 }, config, { totalCount: 1, nodes: [node('docs/a.md', 'RENAMED')] })
  assert.deepEqual(moved, { ok: false, reason: 'src/a.ts is not documentation' })
  assert.equal(reads, 1)
  // A listed code path settles it, move or not.
  assert.match((await docsFacts(gh([]), ref, pr, config, { totalCount: 2, nodes: [node('src/x.ts'), node('b.md', 'RENAMED')] })).reason, /src\/x\.ts/)
  assert.equal(reads, 1)
  // No list from GraphQL: REST.
  assert.ok((await docsFacts(gh([{ filename: 'README.md' }]), ref, { changed_files: 1 }, config, null)).ok)
  assert.equal(reads, 2)
  const broken = { paginate: async () => { throw Object.assign(new Error('boom'), { status: 502 }) }, rest: { pulls: { listFiles: {} } } }
  await assert.rejects(docsFacts(broken, ref, { changed_files: 1 }, config, null), /boom/, 'a failed read throws rather than refusing')
  assert.deepEqual(await docsFacts(broken, ref, { changed_files: 41 }, config, null), { ok: false, reason: 'too many files' }, 'not read at all')
})

const critic = { user: { login: 'sydevs-bot' }, state: 'COMMENTED', body: '## 🧐 Adversarial review\nfine', commit_id: 'abc1234' }
const snap = (pr = {}, rest = {}) => ({
  kind: 'pr',
  repo: { owner: 'sydevs', name: 'SahajAtlasWeb', full: 'sydevs/SahajAtlasWeb' },
  item: { number: 600, labels: [] },
  locked: false,
  record: { fixCi: 0 },
  pr: {
    number: 600, state: 'open', draft: true, user: { login: 'sydevs-bot' }, head: { sha: 'abc1234', ref: 'claude/docs-x' }, base: { ref: 'main', defaultBranch: 'main' },
    changed_files: 4, additions: 120, deletions: 30, docsOnly: true,
    docsCheck: { ever: false, approvedAtHead: false, staleIds: [], decision: null }, ...pr,
  },
  mergeable: 'MERGEABLE',
  reviews: [], threads: [], comments: [],
  ci: { green: true, reason: 'green', running: [], failing: [] },
  normalized: { reviewDecision: null },
  ...rest,
})
const types = (p) => p.map((a) => a.type)
const moves = (p) => types(p).filter((t) => ['fire', 'markReady', 'checkApprove', 'armAutoMerge', 'requestReviewer'].includes(t))

test('a docs-only bot draft over the threshold gets the critic first', () => {
  const plan = evaluatePr(snap(), config)
  assert.deepEqual(moves(plan), ['fire'])
  assert.equal(plan[plan.length - 1].handler, 'review-pr')
})

test('past the critic, with every thread resolved: ready, approved by the docs check, armed, nobody asked', () => {
  const plan = evaluatePr(snap({}, { reviews: [critic], threads: [{ id: 't', isResolved: true, comments: [] }] }), config)
  assert.deepEqual(moves(plan), ['markReady', 'checkApprove', 'armAutoMerge'])
  const approve = plan.find((a) => a.type === 'checkApprove')
  assert.deepEqual([approve.sha, approve.check], ['abc1234', 'docs'])
})

test('a small docs-only bot draft skips the critic as any small PR does, and is approved', () => {
  const plan = evaluatePr(snap({ changed_files: 1, additions: 3, deletions: 1 }), config)
  assert.deepEqual(moves(plan), ['markReady', 'checkApprove', 'armAutoMerge'])
  assert.match(plan.find((a) => a.type === 'comment').body, /under `review.skipWhen`/)
})

test('an open thread asks the reviewer instead of approving', () => {
  const question = { id: 'q', isResolved: false, comments: [{ author: 'sydevs-bot', body: '<!-- sydevs-question -->\nA or B?' }, { author: 'sydevs-bot', body: 'B' }] }
  const plan = evaluatePr(snap({}, { reviews: [critic], threads: [question] }), config)
  assert.ok(!types(plan).includes('checkApprove'))
  assert.ok(types(plan).includes('requestReviewer'))
  assert.match(plan.find((a) => a.type === 'comment' && a.key.startsWith('docs-check threads')).body, /1 review thread\(s\) are still open/)
})

test("a thread from outside respondTo holds the approval too: the ruleset would hold the merge, unexplained", () => {
  const outsider = { id: 'o', isResolved: false, comments: [{ author: 'sydevs-bot', body: 'note' }, { author: 'sydevs-bot', body: 'fixed' }, { author: 'someone-else', body: 'why?' }] }
  const plan = evaluatePr(snap({ draft: false }, { reviews: [critic], threads: [outsider] }), config)
  assert.ok(!types(plan).includes('checkApprove'))
  assert.ok(types(plan).includes('requestReviewer'))
})

test('a ready docs-only bot PR is re-approved at a new head, and asks once the ruleset will not count it', () => {
  const ready = (c) => evaluatePr(snap({ draft: false, autoMergeArmed: true, docsCheck: { ever: true, staleIds: [], decision: null, ...c } }, { reviews: [critic] }), config)
  assert.deepEqual(moves(ready({ approvedAtHead: true, decision: 'APPROVED' })), [])
  assert.deepEqual(moves(ready({ approvedAtHead: false })), ['checkApprove'])
  const uncounted = ready({ approvedAtHead: true, decision: 'REVIEW_REQUIRED' })
  assert.deepEqual(moves(uncounted), ['requestReviewer'])
  assert.match(uncounted.find((a) => a.type === 'comment').body, /ruleset does not count the docs check/)
})

test('a PR that outgrew docs has the approval dismissed and its reviewer asked', () => {
  const plan = evaluatePr(snap({ draft: false, autoMergeArmed: true, docsOnly: false, docsReason: 'src/x.ts is not documentation', docsCheck: { ever: true, approvedAtHead: false, staleIds: [7], decision: null } }, { reviews: [critic] }), config)
  const dismiss = plan.find((a) => a.type === 'dismissCheck')
  assert.deepEqual([dismiss.ids, dismiss.check], [[7], 'docs'])
  assert.ok(types(plan).includes('requestReviewer'))
  assert.match(plan.find((a) => a.key === 'docs-check outgrew').body, /src\/x\.ts is not documentation/)
})

test("the owner's docs-only PR is never approved by the check, and never armed", () => {
  const plan = evaluatePr(snap({ draft: false, user: { login: 'Ardnived' } }, { reviews: [critic], headAuthor: 'Ardnived', headCommittedAt: '2026-12-09T10:00:00Z' }), config)
  assert.ok(!types(plan).includes('checkApprove'))
  assert.ok(!types(plan).includes('armAutoMerge'))
  assert.ok(types(plan).includes('proxyApprove'), 'approved for its author, as any owner PR')
})

test('a docs-only PR marked ready asks nobody at the event', () => {
  const s = snap({ draft: false }, { reviews: [critic] })
  const plan = decide({ reason: 'pull_request.ready_for_review', facts: {} }, s, config)
  assert.ok(!types(plan).includes('requestReviewer'))
  assert.ok(types(plan).includes('checkApprove'))
})

test('checkApprove signs with the docs marker and dismissCheck names the docs check', async () => {
  const target = { repo: { owner: 'sydevs', name: 'SahajAtlasWeb', full: 'sydevs/SahajAtlasWeb' }, kind: 'pr', number: 600, reason: 'ci' }
  const env = { ACTIONS_TOKEN: 't0k', GITHUB_REPOSITORY: 'sydevs/SahajAtlasWeb' }
  const run = async (plan) => {
    const calls = []
    await apply({ gh: { rest: {} }, target, snapshot: { record: null, item: { labels: [] }, pr: { head: { sha: 'abc' } } }, plan, config: { ...config, labels: { lock: 'bot:working' } }, env, dryRun: false, core: { info() {} }, fetchImpl: async (url, init) => { calls.push({ url, init }); return { ok: true, status: 200 } } })
    return calls
  }
  const [approve] = await run([{ type: 'checkApprove', sha: 'abc', check: 'docs' }])
  const body = JSON.parse(approve.init.body)
  assert.ok(body.body.startsWith(DOCS_APPROVAL_MARKER))
  assert.equal(body.commit_id, 'abc')
  const [dismiss] = await run([{ type: 'dismissCheck', ids: [7], check: 'docs' }])
  assert.match(JSON.parse(dismiss.init.body).message, /docs check/)
})
