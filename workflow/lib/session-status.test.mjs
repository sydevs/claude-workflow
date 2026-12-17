// node --test workflow/lib/session-status.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { LOOP, prState, pullsQuery, readPulls, statusOf } from './pr-status.mjs'
import { surveySession } from './session-status.mjs'
import { stampBranch, stampWorktree } from './stamps.mjs'

const open = { state: 'OPEN', mergeable: 'MERGEABLE' }
// One check run, as the roll-up's contexts carry it. `name` is ours unless given.
const run = (state, name = 'Lint, Test & Smoke', databaseId = 2) =>
  ({ __typename: 'CheckRun', databaseId, name, conclusion: ['QUEUED', 'IN_PROGRESS', 'PENDING'].includes(state) ? null : state, status: 'COMPLETED' })
const rollup = (first, last = []) => ({ commits: { nodes: [{ commit: { statusCheckRollup: { first: { nodes: first }, last: { nodes: last } } } }] } })
const checks = (state) => rollup([run(state)])

const threads = (...last) => ({ reviewThreads: { nodes: last.map((login) => ({ isResolved: !login, comments: { nodes: [{ author: { login } }] } })) } })
const NONE = { pulls: [], places: [], servers: 0 }
const pull = (number, says, more) => ({ repository: 'o/r', number, url: `u${number}`, branch: `b${number}`, head: `h${number}`, preview: '', says, ...more })
const place = (branch, more) => ({ repository: 'o/r', branch, head: branch, isOurs: true, isHeld: false, isDirty: false, isAhead: false, local: 0, storybook: 0, ...more })

test('prState: the loop’s turn, then a person’s', () => {
  const is = (pr, says) => assert.equal(prState({ ...open, ...pr }), says)
  is({ state: 'MERGED', ...checks('FAILURE') }, 'merged')
  is({ labels: { nodes: [{ name: 'bot:working' }] }, mergeable: 'CONFLICTING' }, 'sydevs-bot working')
  is({ labels: { nodes: [{ name: 'paused' }] }, isDraft: true }, 'paused')
  is({ mergeable: 'CONFLICTING', ...checks('FAILURE') }, 'sydevs-bot queued')
  is({ ...checks('FAILURE'), isDraft: true }, 'sydevs-bot queued')
  is({ ...checks('PENDING'), isDraft: true }, 'CI running')
  is({ isDraft: true, ...checks('SUCCESS') }, 'sydevs-bot queued')
  is({ ...threads('sydevs-bot', 'someone') }, 'sydevs-bot queued')
  is({ ...threads('sydevs-bot', null) }, 'check comments')
  is({ reviewDecision: 'CHANGES_REQUESTED' }, 'sydevs-bot queued')
  is({ reviewDecision: 'APPROVED' }, 'ready to merge')
  is({ reviewDecision: 'APPROVED', autoMergeRequest: { enabledAt: 'x' } }, 'merging')
  is({ ...checks('SUCCESS') }, 'needs approval')
})

test('the loop’s names are the ones in loop-config.json', () => {
  const { identity, labels } = JSON.parse(readFileSync(new URL('../../loop-config.json', import.meta.url), 'utf8'))
  assert.deepEqual(LOOP, { bot: identity.expectedLogin, lock: labels.lock, paused: labels.paused })
})

test('prState: only a required check is CI', () => {
  const required = ['Test', 'Smoke']
  const says = (first, last = []) => prState({ ...open, ...rollup(first, last), reviewDecision: 'APPROVED' }, { required })
  const green = [run('SUCCESS', 'Test'), run('SUCCESS', 'Smoke')]
  // As on SahajAtlasWordpress#124: a newer event cancelled the dispatcher's job.
  assert.equal(says([...green, run('CANCELLED', 'dispatch / act (pr)')]), 'ready to merge')
  assert.equal(says([...green, { __typename: 'StatusContext', context: 'preview', state: 'FAILURE' }]), 'ready to merge', 'a red preview')
  assert.equal(says([run('SUCCESS', 'Test'), run('FAILURE', 'Smoke')]), 'sydevs-bot queued')
  assert.equal(says([run('SUCCESS', 'Test')]), 'CI running', 'one has not reported')
  assert.equal(says([]), 'CI running', 'none has')
  assert.equal(says([run('SUCCESS', 'Test')], [run('SUCCESS', 'Smoke')]), 'ready to merge', 'one on each page')
  assert.equal(says([...green, run('CANCELLED', 'Test', 1)]), 'ready to merge', 'an older run of the same name')
})

test('prState: a PR the loop gave back is a person’s', () => {
  const record = (tail) => ({ comments: { nodes: [{ body: `<!-- sydevs-status v1 {} -->\n🤖 no session running${tail}` }] } })
  const says = (tail) => prState({ ...open, ...checks('FAILURE'), ...record(tail) })
  assert.deepEqual([says(''), says('\n✋ handed back: CI still red after 3 fix attempts')], ['sydevs-bot queued', 'CI failed'])
})

test('prState: where the loop does not run, nothing waits for it', () => {
  const says = [{ mergeable: 'CONFLICTING' }, checks('FAILURE'), { isDraft: true }, threads('someone')].map((pr) => prState({ ...open, ...pr }, { hasLoop: false }))
  assert.deepEqual(says, ['has conflicts', 'CI failed', 'draft', 'check comments'])
})

test('readPulls lists a PR once, with its preview', () => {
  const pr = (number, more) => ({ number, url: `u${number}`, ...open, ...more })
  const body = 'See https://a.example\n\n## Preview\n\n- map <https://p.example/x?y=1>\n\n## Notes\nhttps://b.example'
  const data = {
    b0: { nameWithOwner: 'o/r', loop: { id: 'x' }, pullRequests: { nodes: [pr(7, { isDraft: true })] } },
    b1: { nameWithOwner: 'o/r', loop: null, pullRequests: { nodes: [] } },
    k0: { nameWithOwner: 'o/r', loop: { id: 'x' }, pullRequest: pr(7, { isDraft: true }) },
    k1: { nameWithOwner: 'o/r', loop: { id: 'x' }, pullRequest: pr(9, { body }) },
    k2: null,
  }
  assert.deepEqual(readPulls(data).map((p) => [p.number, p.says, p.preview]), [[7, 'sydevs-bot queued', ''], [9, 'needs approval', 'https://p.example/x?y=1']])
})

test('readPulls reads the required checks from the default branch', () => {
  const pr = { number: 1, url: 'u1', ...open, ...rollup([run('SUCCESS', 'Test'), run('FAILURE', 'preview')]) }
  const says = (defaultBranchRef) => readPulls({ k0: { nameWithOwner: 'o/r', defaultBranchRef, pullRequest: pr } })[0].says
  const rules = { nodes: [{ parameters: null }, { parameters: {} }, { parameters: { requiredStatusChecks: [{ context: 'Test' }] } }] }
  assert.deepEqual([says({ rules }), says(null)], ['needs approval', 'CI failed'])
})

test('readPulls takes the newest PR of our own branch, never a fork’s of the same name', () => {
  const pr = (number, isCrossRepository) => ({ number, url: `u${number}`, ...open, isCrossRepository })
  const data = { b0: { nameWithOwner: 'o/r', pullRequests: { nodes: [pr(9, true), pr(8, false), pr(7, false)] } } }
  assert.deepEqual(readPulls(data).map((p) => p.number), [8])
})

test('pullsQuery quotes a branch name, and asks nothing for nothing', () => {
  assert.equal(pullsQuery([], []), null)
  assert.match(pullsQuery([{ repository: 'o/r', branch: 'a"b' }], []), /headRefName: "a\\"b"/)
  const known = [{ repository: 'o/r', branch: 'a', number: 7 }]
  assert.doesNotMatch(pullsQuery([{ repository: 'o/r', branch: 'a' }], known), /headRefName: /, 'a known PR is asked for once')
})

test('statusOf: one line per PR or branch, what needs a person first', () => {
  const { lines } = statusOf({
    servers: 0,
    pulls: [pull(1, 'CI running'), pull(2, 'ready to merge', { preview: 'p' }), pull(3, 'merged'), pull(4, 'sydevs-bot queued')],
    places: [
      place('claude/serving', { local: 3000 }),
      place('claude/new', { isAhead: true }),
      place('b4', { isAhead: true, local: 5174, storybook: 61100 }),
      place('quiet'),
    ],
  })
  assert.deepEqual(
    lines.map((l) => [l.number || l.branch, l.says, l.isYours, l.preview, l.local, l.storybook]),
    [
      [2, 'ready to merge', true, 'p', '', ''],
      [4, 'not pushed', true, '', 'http://localhost:5174', 'http://localhost:61100'],
      ['new', 'not pushed', true, '', '', ''],
      [1, 'CI running', false, '', '', ''],
      ['serving', 'no PR', false, '', 'http://localhost:3000', ''],
    ],
  )
})

test('statusOf: a squash-merged branch is not unpushed work, unless it changed since', () => {
  const merged = [pull(1, 'merged', { branch: 'a', head: 'a' })]
  const says = (more) => statusOf({ ...NONE, pulls: merged, places: [place('a', { isAhead: true, ...more })] }).lines.map((l) => l.says)
  assert.deepEqual(says({}), [])
  assert.deepEqual(says({ isDirty: true }), ['not pushed'])
  assert.deepEqual(says({ head: 'later' }), ['not pushed'])
})

test('statusOf: a button only when it has work, with how much, and one next step', () => {
  const next = (row) => statusOf({ ...NONE, ...row }).actions.map((a) => (a.isNext ? a.label.toUpperCase() : a.label))
  const [clean, unpushed] = [place('a'), place('b', { isAhead: true })]
  const ready = [pull(1, 'ready to merge'), pull(2, 'ready to merge')]
  assert.deepEqual(next({}), [])
  assert.deepEqual(next({ places: [unpushed] }), ['PUSH FOR REVIEW (1)'])
  assert.deepEqual(next({ places: [unpushed], servers: 1 }), ['PUSH FOR REVIEW (1)', 'Clean up (1)'])
  assert.deepEqual(next({ places: [clean], pulls: [pull(1, 'CI running')] }), ['Clean up (1)'])
  assert.deepEqual(next({ places: [], pulls: ready }), [], 'merging is done on GitHub')
  assert.deepEqual(next({ places: [clean, unpushed], pulls: ready }), ['PUSH FOR REVIEW (1)', 'Clean up (1)'])
  assert.deepEqual(next({ places: [clean], servers: 2, pulls: [pull(1, 'merged')] }), ['CLEAN UP (3)'])
  assert.deepEqual(next({ places: [place('c', { isHeld: true }), place('d', { isOurs: false })] }), [])
})

test('surveySession reads this session’s branches, and puts each server on its own', (t) => {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'status-test-')))
  t.after(() => rmSync(tmp, { recursive: true, force: true }))
  const repo = join(tmp, 'repo')
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, stdio: 'ignore' })
  execFileSync('git', ['init', '-q', '-b', 'main', repo])
  git(repo, '-c', 'user.email=t@example.com', '-c', 'user.name=t', 'commit', '--allow-empty', '-m', 'one')
  git(repo, 'update-ref', 'refs/remotes/origin/main', 'HEAD')
  git(repo, 'remote', 'add', 'origin', 'https://github.com/o/r.git')
  for (const [name, session] of [['mine', 'me'], ['clean', 'me'], ['theirs', 'them']]) {
    git(repo, 'worktree', 'add', '-b', name, join(tmp, name))
    stampWorktree(join(tmp, name), session)
    stampBranch(repo, name, session)
  }
  writeFileSync(join(tmp, 'mine', 'new.txt'), 'x')
  git(repo, 'branch', 'loose')
  stampBranch(repo, 'loose', 'me')
  const servers = [
    { port: 5174, cwd: join(tmp, 'clean', 'src'), isLibrary: false },
    { port: 61100, cwd: join(tmp, 'clean'), isLibrary: true },
    { port: 4000, cwd: '/', isLibrary: false },
  ]
  const s = surveySession(join(tmp, 'mine'), 'me', servers)
  assert.equal(s.servers, 3)
  assert.deepEqual(
    s.places.map((b) => [b.repository, b.branch, b.isDirty || b.isAhead, b.local, b.storybook]).sort((a, b) => a[1].localeCompare(b[1])),
    [['o/r', 'clean', false, 5174, 61100], ['o/r', 'loose', false, 0, 0], ['o/r', 'mine', true, 0, 0]],
  )
  // A session working in another's worktree lists that branch. Clean up still keeps it.
  const theirs = surveySession(join(tmp, 'theirs'), 'me', []).places.find((b) => b.branch === 'theirs')
  assert.deepEqual([theirs?.isOurs, theirs?.isHeld], [true, true])
})
