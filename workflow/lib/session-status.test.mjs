// node --test workflow/lib/session-status.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { actions, isEmpty, leftovers, linesOf, prState, pullsQuery, readPulls, settle } from './pr-status.mjs'
import { surveySession } from './session-status.mjs'
import { stampBranch, stampWorktree } from './stamps.mjs'

const open = { state: 'OPEN', mergeable: 'MERGEABLE' }
const checks = (state) => ({ commits: { nodes: [{ commit: { statusCheckRollup: { state } } }] } })

const threads = (...last) => ({ reviewThreads: { nodes: last.map((login) => ({ isResolved: !login, comments: { nodes: [{ author: { login } }] } })) } })
const NONE = { pulls: [], places: [], servers: 0 }
const place = (branch, more) => ({ repository: 'o/r', branch, head: branch, isOurs: true, isHeld: false, isDirty: false, isUnpushed: false, local: 0, storybook: 0, ...more })

test('prState: the loop’s turn, then a person’s', () => {
  const is = (pr, says, turn, options) => assert.deepEqual(prState({ ...open, ...pr }, options), { says, turn })
  is({ state: 'MERGED', ...checks('FAILURE') }, 'merged', 'over')
  is({ labels: { nodes: [{ name: 'bot:working' }] }, mergeable: 'CONFLICTING' }, 'loop is working', 'wait')
  is({ labels: { nodes: [{ name: 'paused' }] }, isDraft: true }, 'paused', 'you')
  is({ mergeable: 'CONFLICTING', ...checks('FAILURE') }, 'loop to fix conflicts', 'wait')
  is({ ...checks('FAILURE'), isDraft: true }, 'loop to fix checks', 'wait')
  is({ isDraft: true, ...checks('SUCCESS') }, 'loop to review', 'wait')
  is({ ...threads('sydevs-bot', 'someone') }, 'loop to answer', 'wait')
  is({ ...threads('sydevs-bot', null) }, '1 reply to read', 'you')
  is({ reviewDecision: 'APPROVED' }, 'ready to merge', 'you')
  is({ reviewDecision: 'APPROVED', autoMergeRequest: { enabledAt: 'x' } }, 'merging', 'wait')
  is({ ...checks('SUCCESS') }, 'needs review', 'you')
})

test('prState: where the loop does not run, nothing waits for it', () => {
  for (const pr of [{ mergeable: 'CONFLICTING' }, checks('FAILURE'), { isDraft: true }, threads('someone')]) {
    const { says, turn } = prState({ ...open, ...pr }, { hasLoop: false })
    assert.equal(turn, 'you')
    assert.doesNotMatch(says, /loop/)
  }
})

test('readPulls lists a PR once, a person’s turn first, with its preview', () => {
  const pr = (number, more) => ({ number, url: `u${number}`, ...open, ...more })
  const body = 'See https://a.example\n\n## Preview\n\n- map <https://p.example/x?y=1>\n\n## Notes\nhttps://b.example'
  const data = {
    b0: { nameWithOwner: 'o/r', loop: { id: 'x' }, pullRequests: { nodes: [pr(7, { isDraft: true })] } },
    b1: { nameWithOwner: 'o/r', loop: null, pullRequests: { nodes: [] } },
    k0: { nameWithOwner: 'o/r', loop: { id: 'x' }, pullRequest: pr(7, { isDraft: true }) },
    k1: { nameWithOwner: 'o/r', loop: { id: 'x' }, pullRequest: pr(9, { body }) },
    k2: null,
  }
  assert.deepEqual(readPulls(data).map((p) => [p.number, p.turn, p.preview]), [[9, 'you', 'https://p.example/x?y=1'], [7, 'wait', '']])
})

test('pullsQuery quotes a branch name, and asks nothing for nothing', () => {
  assert.equal(pullsQuery([], []), null)
  assert.match(pullsQuery([{ repository: 'o/r', branch: 'a"b' }], []), /headRefName: "a\\"b"/)
})

test('linesOf: one line per open PR, then per branch that has none', () => {
  const pr = { repository: 'o/r', number: 7, url: 'u7', branch: 'a', preview: 'p', says: 'needs review', turn: 'you' }
  const places = [
    place('a', { isUnpushed: true, local: 5174, storybook: 61100 }),
    place('claude/c', { local: 3000 }),
    place('claude/b', { isUnpushed: true }),
    place('quiet'),
  ]
  const lines = linesOf({ pulls: [pr, { ...pr, number: 6, branch: 'quiet', says: 'merged', turn: 'over' }], places })
  assert.deepEqual(
    lines.map((l) => [l.name, l.says, l.isAhead, l.preview, l.local, l.storybook]),
    [
      ['r#7', 'needs review', true, 'p', 5174, 61100],
      ['r b', 'not pushed', false, '', 0, 0],
      ['r c', 'running', false, '', 3000, 0],
    ],
  )
})

test('settle: a squash-merged branch is not unpushed work, unless it changed since', () => {
  const merged = [{ repository: 'o/r', head: 'a' }]
  const is = (more) => settle([place('a', { isUnpushed: true, ...more })], merged)[0].isUnpushed
  assert.equal(is({}), false)
  assert.equal(is({ isDirty: true }), true)
  assert.equal(is({ head: 'later' }), true)
})

test('leftovers counts only what Clean up would take', () => {
  assert.equal(leftovers(NONE), 0)
  assert.equal(leftovers({ servers: 1, places: [place('a'), place('b', { isUnpushed: true }), place('c', { isHeld: true }), place('d', { isOurs: false })] }), 2)
})

test('actions: a button only when it has work, and one next step', () => {
  const next = (row) => actions({ ...NONE, ...row }).map((a) => (a.isNext ? a.label.toUpperCase() : a.label))
  const [ready, merged, waiting] = [{ says: 'ready to merge', turn: 'you' }, { says: 'merged', turn: 'over' }, { says: 'loop to review', turn: 'wait' }]
  const [clean, unpushed] = [place('a'), place('b', { isUnpushed: true })]
  assert.deepEqual(next({}), [])
  assert.deepEqual(next({ places: [unpushed] }), ['PUSH FOR REVIEW'])
  assert.deepEqual(next({ places: [unpushed], servers: 1 }), ['PUSH FOR REVIEW', 'Clean up (1)'])
  assert.deepEqual(next({ places: [clean], pulls: [waiting] }), ['Clean up (1)'])
  assert.deepEqual(next({ places: [clean, unpushed], pulls: [ready, ready] }), ['MERGE (2)', 'Push for review', 'Clean up (1)'])
  assert.deepEqual(next({ places: [clean], servers: 2, pulls: [merged] }), ['CLEAN UP (3)'])
  assert.equal(isEmpty({ ...NONE, pulls: [merged] }), true)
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
    s.places.map((b) => [b.repository, b.branch, b.isUnpushed, b.local, b.storybook]).sort((a, b) => a[1].localeCompare(b[1])),
    [['o/r', 'clean', false, 5174, 61100], ['o/r', 'loose', false, 0, 0], ['o/r', 'mine', true, 0, 0]],
  )
})
