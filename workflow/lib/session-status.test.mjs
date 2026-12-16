// node --test workflow/lib/session-status.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { leftovers, prState, pullsQuery, readPulls } from './pr-status.mjs'
import { surveySession } from './session-status.mjs'
import { stampBranch, stampWorktree } from './stamps.mjs'

const open = { state: 'OPEN', mergeable: 'MERGEABLE' }
const checks = (state) => ({ commits: { nodes: [{ commit: { statusCheckRollup: { state } } }] } })

test('prState: what a person would act on comes first', () => {
  assert.equal(prState({ state: 'MERGED', ...checks('FAILURE') }), 'merged')
  assert.equal(prState({ ...open, labels: { nodes: [{ name: 'bot:working' }] }, mergeable: 'CONFLICTING' }), 'loop is working')
  assert.equal(prState({ ...open, labels: { nodes: [{ name: 'paused' }] }, isDraft: true }), 'paused')
  assert.equal(prState({ ...open, mergeable: 'CONFLICTING', ...checks('FAILURE') }), 'conflicts')
  assert.equal(prState({ ...open, ...checks('FAILURE'), isDraft: true }), 'checks failed')
  assert.equal(prState({ ...open, isDraft: true, ...checks('SUCCESS') }), 'draft')
  assert.equal(prState({ ...open, reviewDecision: 'APPROVED' }), 'approved')
  assert.equal(prState({ ...open, reviewDecision: 'APPROVED', autoMergeRequest: { enabledAt: 'x' } }), 'merging')
  assert.equal(prState({ ...open, ...checks('SUCCESS') }), 'ready for review')
})

test('readPulls lists a PR once, found by its branch and by its number', () => {
  const pr = { number: 7, title: 't', url: 'u7', ...open }
  const data = {
    b0: { nameWithOwner: 'o/r', pullRequests: { nodes: [pr] } },
    b1: { nameWithOwner: 'o/r', pullRequests: { nodes: [] } },
    k0: { nameWithOwner: 'o/r', pullRequest: pr },
    k1: null,
  }
  assert.deepEqual(readPulls(data).map((p) => p.number), [7])
})

test('pullsQuery quotes a branch name, and asks nothing for nothing', () => {
  assert.equal(pullsQuery([], []), null)
  assert.match(pullsQuery([{ repository: 'o/r', branch: 'a"b' }], []), /headRefName: "a\\"b"/)
})

test('leftovers names only what is there', () => {
  assert.equal(leftovers({ servers: 0, worktrees: 0, unsaved: 0 }), '')
  assert.equal(leftovers({ servers: 1, worktrees: 2, unsaved: 1 }), '1 server · 2 worktrees · 1 with unpushed work')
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
  const s = surveySession(join(tmp, 'mine'), 'me', 0)
  assert.deepEqual(s.branches.map((b) => b.branch).sort(), ['clean', 'mine'])
  assert.deepEqual([s.worktrees, s.unsaved], [2, 1])
})
