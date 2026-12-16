// node --test workflow/lib/session-status.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { actions, isEmpty, leftovers, prState, pullsQuery, readPulls } from './pr-status.mjs'
import { surveySession } from './session-status.mjs'
import { stampBranch, stampWorktree } from './stamps.mjs'

const open = { state: 'OPEN', mergeable: 'MERGEABLE' }
const checks = (state) => ({ commits: { nodes: [{ commit: { statusCheckRollup: { state } } }] } })

const threads = (...last) => ({ reviewThreads: { nodes: last.map((login) => ({ isResolved: !login, comments: { nodes: [{ author: { login } }] } })) } })
const NONE = { pulls: [], ports: [], unpushed: [], worktrees: 0 }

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
  const pr = (number, more) => ({ number, title: 't', url: `u${number}`, ...open, ...more })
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

test('leftovers: work that is only here is named by its repo', () => {
  assert.equal(leftovers(NONE), '')
  assert.equal(leftovers({ ...NONE, worktrees: 2 }), '2 worktrees left')
  assert.equal(leftovers({ ...NONE, worktrees: 3, unpushed: ['A', 'B', 'C'] }), 'Not pushed: A, B +1')
})

test('actions: one next step, and Clean up only once the work is finished', () => {
  const next = (row) => actions({ ...NONE, ...row }).map((a) => (a.isNext ? a.label.toUpperCase() : a.label))
  const [ready, merged, waiting] = [{ says: 'ready to merge', turn: 'you' }, { says: 'merged', turn: 'over' }, { says: 'loop to review', turn: 'wait' }]
  assert.deepEqual(next({ worktrees: 1 }), ['Clean up'])
  assert.deepEqual(next({ worktrees: 1, unpushed: ['A'] }), ['PUSH FOR REVIEW', 'Clean up'])
  assert.deepEqual(next({ worktrees: 1, pulls: [waiting] }), ['Clean up'])
  assert.deepEqual(next({ worktrees: 1, unpushed: ['A'], pulls: [ready, ready] }), ['MERGE 2', 'Push for review', 'Clean up'])
  assert.deepEqual(next({ worktrees: 1, pulls: [merged] }), ['CLEAN UP'])
  assert.deepEqual(next({ pulls: [ready] }), ['MERGE'])
  assert.equal(isEmpty({ ...NONE, pulls: [merged] }), true)
})

test('surveySession counts this session’s worktrees only', (t) => {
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
  const s = surveySession(join(tmp, 'mine'), 'me', [])
  assert.deepEqual(s.branches.map((b) => b.branch).sort(), ['clean', 'mine'])
  assert.deepEqual([s.worktrees, s.unpushed], [2, ['repo']])
})
