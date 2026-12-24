// node --test workflow/lib/hooks.test.mjs
//
// The hooks' contract is stdin JSON in, exit code and stdout out. Each case
// runs the real script as a child process against a throwaway git repo, so
// the tests see what Claude Code sees. A blocking hook that false-positives
// costs a working session (hooks/AGENTS.md), so the allowed shapes are
// tested as hard as the denied ones.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync, execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { branchStamps, git, worktreeStamp } from './stamps.mjs'

const hooks = join(dirname(fileURLToPath(import.meta.url)), '..', 'hooks')

let tmp, repo, sibling, plain

/** A git repo, optionally holding `.claude/workflow.json`. */
function makeRepo(name, config) {
  const dir = join(tmp, name)
  mkdirSync(dir, { recursive: true })
  execFileSync('git', ['init', '-q'], { cwd: dir })
  if (config !== undefined) {
    mkdirSync(join(dir, '.claude'))
    writeFileSync(join(dir, '.claude', 'workflow.json'), typeof config === 'string' ? config : JSON.stringify(config))
  }
  return dir
}

/** Run a hook script with `stdin` as its payload, inside `root`. */
function run(script, stdin, root = repo) {
  const r = spawnSync(process.execPath, [join(hooks, script)], {
    input: typeof stdin === 'string' ? stdin : JSON.stringify(stdin),
    cwd: root,
    env: { ...process.env, CLAUDE_PROJECT_DIR: root },
    encoding: 'utf-8',
  })
  return { code: r.status, out: r.stdout.trim() }
}

const bash = (command, root) => run('block-wrong-bash.mjs', { tool_input: { command } }, root)
const edit = (file_path, root) => run('block-generated-files.mjs', { tool_input: { file_path } }, root)

function assertDenied(r, reasonPattern) {
  assert.equal(r.code, 0, 'a denial still exits 0; the decision is in stdout')
  const o = JSON.parse(r.out).hookSpecificOutput
  assert.equal(o.hookEventName, 'PreToolUse')
  assert.equal(o.permissionDecision, 'deny')
  if (reasonPattern) assert.match(o.permissionDecisionReason, reasonPattern)
}

function assertAllowed(r) {
  assert.equal(r.code, 0)
  assert.equal(r.out, '', 'an allowed call prints nothing')
}

before(() => {
  tmp = realpathSync(mkdtempSync(join(tmpdir(), 'hooks-test-')))
  repo = makeRepo('repo', {
    packageManager: 'pnpm',
    generatedFiles: [
      { pattern: '^src/payload-types\\.ts$', reason: 'Run `pnpm generate:types`.' },
      { pattern: '(', reason: 'a malformed pattern, which must be skipped' },
      { pattern: '^migrations/.*\\.json$', reason: 'Migration snapshots are generated.' },
    ],
  })
  sibling = makeRepo('sibling', {})
  plain = join(tmp, 'plain')
  mkdirSync(plain)
})

after(() => rmSync(tmp, { recursive: true, force: true }))

// --- block-wrong-bash -------------------------------------------------------

test('block-wrong-bash: wrong package manager is denied, and the right one is named', () => {
  const denied = [
    'npm install',
    'npm i left-pad',
    'npm run build',
    'yarn add react',
    'yarn test',
    'cd app && npm test',
    'pnpm build && npm ci',
    'echo hi; npm exec foo',
    'ls | npm run x',
  ]
  for (const command of denied) assertDenied(bash(command), /pnpm/)
})

test('block-wrong-bash: the named package manager comes from workflow.json', () => {
  const other = makeRepo('pm-bun', { packageManager: 'bun' })
  assertDenied(bash('npm install', other), /uses bun/)
  const none = makeRepo('pm-default')
  assertDenied(bash('yarn add x', none), /uses pnpm/)
})

test('block-wrong-bash: commands that only mention a package manager pass', () => {
  const allowed = [
    'pnpm install',
    'npm view left-pad version',
    'npm why left-pad',
    'echo "npm install is wrong"',
    'grep -r "yarn add" docs',
    'git commit -m "docs: npm install"',
    'node script.mjs',
    'npmrc-check',
    '',
  ]
  for (const command of allowed) assertAllowed(bash(command))
})

test('block-wrong-bash: git -C and cd-then-git are denied for the own repo', () => {
  const denied = [
    'git -C . status',
    `git -C ${repo} log`,
    `git -C ${join(repo, 'sub')} diff`,
    'git -C ../repo status',
    `cd ${repo} && git status`,
    'cd . && git status',
    'echo x && git -C . fetch',
    'ls; cd sub && git add .',
  ]
  for (const command of denied) assertDenied(bash(command), /already|git already/)
})

test('block-wrong-bash: git on a sibling repo, or a non-repo directory, is exempt', () => {
  const allowed = [
    `git -C ${sibling} status`,
    `cd ${sibling} && git status`,
    `git -C '${sibling}' log`,
    `git -C ${join(sibling, 'a-file.txt')} log`,
    `git -C ${plain} status`,
    `cd ${plain} && git status`,
  ]
  for (const command of allowed) assertAllowed(bash(command))
})

test('block-wrong-bash: a session rooted outside any repo treats every git target as a sibling', () => {
  assertAllowed(bash(`git -C ${repo} status`, plain))
  assertAllowed(bash(`cd ${sibling} && git status`, plain))
  // The package-manager rule does not depend on a repo.
  assertDenied(bash('npm install', plain), /pnpm/)
})

test('block-wrong-bash: no command, or unusable input, passes silently', () => {
  assertAllowed(run('block-wrong-bash.mjs', {}))
  assertAllowed(run('block-wrong-bash.mjs', { tool_input: {} }))
  assertAllowed(run('block-wrong-bash.mjs', 'not json'))
  assertAllowed(run('block-wrong-bash.mjs', ''))
})

// --- block-generated-files --------------------------------------------------

test('block-generated-files: a path matching a rule is denied with that rule reason', () => {
  assertDenied(edit(join(repo, 'src/payload-types.ts')), /generate:types/)
  assertDenied(edit('src/payload-types.ts'), /generate:types/)
  assertDenied(edit(join(repo, 'migrations/20260101_x.json')), /snapshots are generated/)
})

test('block-generated-files: other paths pass, including near misses', () => {
  for (const p of [
    join(repo, 'src/other.ts'),
    join(repo, 'src/payload-types.tsx'),
    join(repo, 'nested/src/payload-types.ts'),
    join(repo, 'migrations/20260101_x.ts'),
  ])
    assertAllowed(edit(p))
})

test('block-generated-files: a malformed pattern is skipped, not fatal', () => {
  // The "(" rule sits between two valid ones, and the later rule still applies.
  assertDenied(edit(join(repo, 'migrations/a.json')), /snapshots/)
})

test('block-generated-files: missing, empty or malformed config blocks nothing', () => {
  const missing = makeRepo('gf-missing')
  const empty = makeRepo('gf-empty', { generatedFiles: [] })
  const broken = makeRepo('gf-broken', '{ not json')
  for (const root of [missing, empty, broken]) assertAllowed(edit(join(root, 'src/payload-types.ts'), root))
})

test('block-generated-files: no file_path, or unusable input, passes silently', () => {
  assertAllowed(run('block-generated-files.mjs', {}))
  assertAllowed(run('block-generated-files.mjs', { tool_input: {} }))
  assertAllowed(run('block-generated-files.mjs', 'garbage'))
})

// --- prettier-format and eslint-fix -----------------------------------------

const SILENT = { continue: true, suppressOutput: true }

test('prettier-format and eslint-fix: a file they do not handle passes silently', () => {
  const cases = [
    ['prettier-format.mjs', 'README.md'],
    ['prettier-format.mjs', 'notes.txt'],
    ['prettier-format.mjs', ''],
    ['eslint-fix.mjs', 'styles.css'],
    ['eslint-fix.mjs', 'data.json'],
    ['eslint-fix.mjs', 'README.md'],
  ]
  for (const [script, file_path] of cases) {
    const r = run(script, { tool_input: { file_path } })
    assert.equal(r.code, 0, `${script} ${file_path}`)
    assert.deepEqual(JSON.parse(r.out), SILENT, `${script} ${file_path}`)
  }
})

test('prettier-format and eslint-fix: a missing tool never blocks an edit', () => {
  // A repo whose package manager is not installed: the formatter cannot run,
  // and a formatter is not a gate.
  const root = makeRepo('no-tools', { packageManager: 'definitely-not-a-package-manager' })
  const file = join(root, 'a.mjs')
  writeFileSync(file, 'export const x = 1\n')
  for (const script of ['prettier-format.mjs', 'eslint-fix.mjs']) {
    const r = run(script, { tool_input: { file_path: file } }, root)
    assert.equal(r.code, 0, script)
    assert.deepEqual(JSON.parse(r.out), SILENT, script)
  }
})

test('prettier-format and eslint-fix: unusable input passes silently', () => {
  for (const script of ['prettier-format.mjs', 'eslint-fix.mjs']) {
    for (const stdin of ['', 'not json', {}]) {
      const r = run(script, stdin)
      assert.equal(r.code, 0)
      assert.deepEqual(JSON.parse(r.out), SILENT)
    }
  }
})

// --- stamp-ownership --------------------------------------------------------

/** A repo with one commit, so a worktree can be added to it. */
const commitIn = (cwd, msg) => execFileSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', msg], { cwd })
function committedRepo(name) {
  const dir = makeRepo(name)
  commitIn(dir, 'x')
  return dir
}
const gitIn = (cwd, ...args) => execFileSync('git', args, { cwd, stdio: 'ignore' })
let callId = 0

/** Run the hook either side of `act`, as Claude Code does around one tool call. */
function aroundCall(tool, tool_input, cwd, act, post = 'PostToolUse') {
  const payload = { session_id: 'stamp-session', tool_use_id: `toolu_${++callId}`, tool_name: tool, tool_input, cwd }
  const pre = run('stamp-ownership.mjs', { ...payload, hook_event_name: 'PreToolUse' }, cwd)
  act()
  for (const r of [pre, run('stamp-ownership.mjs', { ...payload, hook_event_name: post }, cwd)]) assertAllowed(r)
}

test('stamp-ownership: stamps what a creating call makes, from a workspace cwd and beside the repo', () => {
  const r = committedRepo('stamped')
  const command = 'cd stamped && git worktree add .claude/worktrees/fix -b claude/fix && git worktree add ../beside -b claude/beside'
  aroundCall('Bash', { command }, tmp, () => {
    gitIn(r, 'worktree', 'add', '-q', '.claude/worktrees/fix', '-b', 'claude/fix')
    gitIn(r, 'worktree', 'add', '-q', '../beside', '-b', 'claude/beside')
  })
  assert.equal(worktreeStamp(join(r, '.claude/worktrees/fix')), 'stamp-session')
  assert.equal(worktreeStamp(join(tmp, 'beside')), 'stamp-session')
  assert.deepEqual(Object.fromEntries(branchStamps(r)), { 'claude/fix': 'stamp-session', 'claude/beside': 'stamp-session' })
})

test('stamp-ownership: the first stamp wins, so a neighbour’s branch keeps its owner', () => {
  const r = committedRepo('raced')
  gitIn(r, 'branch', 'claude/theirs')
  gitIn(r, 'config', 'branch.claude/theirs.claudeSession', 'neighbour')
  aroundCall('Bash', { command: 'git switch -c claude/mine' }, r, () => gitIn(r, 'switch', '-q', '-c', 'claude/mine'))
  assert.deepEqual(Object.fromEntries(branchStamps(r)), { 'claude/theirs': 'neighbour', 'claude/mine': 'stamp-session' })
})

test('stamp-ownership: a call carrying no tool_use_id is keyed by its session', () => {
  const r = committedRepo('unkeyed')
  const payload = { session_id: 'unkeyed-session', tool_name: 'Bash', tool_input: { command: 'git switch -c claude/unkeyed' }, cwd: r }
  assertAllowed(run('stamp-ownership.mjs', { ...payload, hook_event_name: 'PreToolUse' }, r))
  gitIn(r, 'switch', '-q', '-c', 'claude/unkeyed')
  assertAllowed(run('stamp-ownership.mjs', { ...payload, hook_event_name: 'PostToolUse' }, r))
  assert.equal(branchStamps(r).get('claude/unkeyed'), 'unkeyed-session')
})

test('stamp-ownership: a nameless EnterWorktree is stamped; one entering a path is not', () => {
  const r = committedRepo('entered')
  aroundCall('EnterWorktree', {}, r, () => gitIn(r, 'worktree', 'add', '-q', '.claude/worktrees/random-name', '-b', 'worktree-random-name'))
  assert.equal(worktreeStamp(join(r, '.claude/worktrees/random-name')), 'stamp-session')
  gitIn(r, 'worktree', 'add', '-q', '.claude/worktrees/made-by-hand', '-b', 'claude/by-hand')
  aroundCall('EnterWorktree', { path: '.claude/worktrees/made-by-hand' }, r, () => {})
  assert.equal(worktreeStamp(join(r, '.claude/worktrees/made-by-hand')), null)
})

test('stamp-ownership: a call that fails after creating still stamps', () => {
  const r = committedRepo('failed')
  const command = 'git worktree add .claude/worktrees/half -b claude/half && pnpm install'
  aroundCall('Bash', { command }, r, () => gitIn(r, 'worktree', 'add', '-q', '.claude/worktrees/half', '-b', 'claude/half'), 'PostToolUseFailure')
  assert.equal(worktreeStamp(join(r, '.claude/worktrees/half')), 'stamp-session')
})

test('stamp-ownership: unusable input, a call that creates nothing, and a call outside any repo pass silently', () => {
  for (const stdin of ['', 'not json', {}, { tool_name: 'Bash', tool_input: { command: 'git branch x' } }]) {
    assertAllowed(run('stamp-ownership.mjs', stdin))
  }
  const r = committedRepo('readonly')
  aroundCall('Bash', { command: 'git status && touch x' }, r, () => gitIn(r, 'branch', 'claude/not-from-this-call'))
  assert.equal(branchStamps(r).size, 0)
  aroundCall('Bash', { command: 'git branch x' }, plain, () => {})
  // A post with no pre (the pre failed, or ran in an older plugin) does nothing.
  const post = { session_id: 's', tool_use_id: 'toolu_none', tool_name: 'Bash', tool_input: { command: 'git branch x' }, hook_event_name: 'PostToolUse', cwd: repo }
  assertAllowed(run('stamp-ownership.mjs', post))
})

// --- ask-without-links --------------------------------------------------------

const ask = (text) => run('ask-without-links.mjs', { tool_name: 'AskUserQuestion', tool_input: { questions: [{ question: text, options: [] }] } })

test('ask-without-links: a question holding a link is denied, and told where the link goes', () => {
  for (const text of ['Open https://example.com/a first?', 'Looks right at http://localhost:5173/x?', 'See localhost:5186/__review', 'At 127.0.0.1:3000?']) {
    assertDenied(ask(text), /message text right before the question/)
  }
})

test('ask-without-links: a question without one, and unusable input, pass', () => {
  for (const text of ['Push it?', 'The links are in the message above. Push?', 'Use the http client or localhost?']) assertAllowed(ask(text))
  for (const stdin of ['', 'not json', {}]) assertAllowed(run('ask-without-links.mjs', stdin))
})

// --- pull-pushed-branch -------------------------------------------------------

const prompt = (cwd) => run('pull-pushed-branch.mjs', { hook_event_name: 'UserPromptSubmit', prompt: 'change it', cwd }, cwd)
const context = (r) => JSON.parse(r.out).hookSpecificOutput.additionalContext
const behind = (cwd) => git(cwd, 'rev-list', '--count', 'HEAD..origin/claude/x')

/** An origin, an onboarded clone on `branch` pushed to it, and a second clone that pushes on top. */
function pushedBranch(name, branch = 'claude/x', config = { packageManager: 'pnpm' }) {
  const origin = join(tmp, `${name}-origin.git`)
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin])
  const local = makeRepo(`${name}-local`, config || undefined)
  commitIn(local, 'x')
  gitIn(local, 'branch', '-M', 'main')
  gitIn(local, 'remote', 'add', 'origin', origin)
  gitIn(local, 'push', '-q', 'origin', 'main')
  gitIn(local, 'remote', 'set-head', 'origin', 'main')
  gitIn(local, 'checkout', '-q', '-b', branch)
  gitIn(local, 'push', '-q', '-u', 'origin', branch)
  const other = join(tmp, `${name}-other`)
  execFileSync('git', ['clone', '-q', '-b', branch, origin, other])
  const loopPushes = (n, file) => {
    for (let i = 0; i < n; i++) commitIn(other, `loop commit ${i}`)
    if (file) {
      writeFileSync(join(other, file), 'theirs')
      gitIn(other, 'add', file)
      commitIn(other, `add ${file}`)
    }
    gitIn(other, 'push', '-q', 'origin', branch)
  }
  return { local, loopPushes }
}

test('pull-pushed-branch: a clean copy that is only behind is fast-forwarded, and the agent told', () => {
  const { local, loopPushes } = pushedBranch('ff')
  loopPushes(2)
  const r = prompt(local)
  assert.match(context(r), /Pulled 2 commit\(s\).*\n- loop commit 1\n- loop commit 0/)
  const long = pushedBranch('long')
  long.loopPushes(0, 'x'.repeat(150))
  assert.ok(context(prompt(long.local)).split('\n').every((l) => l.length <= 100), 'each subject is cut short')
  assert.equal(behind(local), '0')
})

test('pull-pushed-branch: a diverged, dirty or blocked copy is left alone, and the agent told why and to merge', () => {
  const { local, loopPushes } = pushedBranch('diverged')
  loopPushes(1)
  commitIn(local, 'my own work')
  assert.match(context(prompt(local)), /1 commit\(s\) of its own:[\s\S]*Merge origin\/claude\/x before you change anything/)

  const dirty = pushedBranch('dirty')
  dirty.loopPushes(1)
  writeFileSync(join(dirty.local, 'tracked'), 'a')
  gitIn(dirty.local, 'add', 'tracked')
  assert.match(context(prompt(dirty.local)), /uncommitted changes/)
  assert.equal(behind(dirty.local), '1')

  const blocked = pushedBranch('blocked')
  blocked.loopPushes(0, 'new.txt')
  writeFileSync(join(blocked.local, 'new.txt'), 'mine')
  assert.match(context(prompt(blocked.local)), /fast-forward failed/)
  assert.equal(behind(blocked.local), '1')
})

test('pull-pushed-branch: a repo the workflow has not onboarded is left alone', () => {
  const { local, loopPushes } = pushedBranch('foreign', 'claude/x', false)
  loopPushes(1)
  assertAllowed(prompt(local))
  assert.equal(behind(local), '0', 'nothing fetched, so origin/claude/x is still where this clone last saw it')
})

test('pull-pushed-branch: up to date, the default branch, an unpushed branch or no repo say nothing', () => {
  const { local } = pushedBranch('current')
  assertAllowed(prompt(local))
  gitIn(local, 'checkout', '-q', 'main')
  assertAllowed(prompt(local))
  gitIn(local, 'checkout', '-q', '-b', 'claude/never-pushed')
  assertAllowed(prompt(local))
  assertAllowed(prompt(plain))
  for (const stdin of ['', 'not json', {}]) assertAllowed(run('pull-pushed-branch.mjs', stdin, plain))
})
