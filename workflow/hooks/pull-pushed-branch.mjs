#!/usr/bin/env node

/**
 * Pull Pushed Branch (UserPromptSubmit)
 *
 * The loop pushes to PR branches between a person's prompts, so a local copy
 * goes stale in minutes. Before each prompt, in a repo with a
 * `.claude/workflow.json`, on a branch this clone has seen on origin other
 * than the default one, fetch it. When this copy is clean and only behind,
 * fast-forward it. Otherwise tell the agent to merge first. Any failure,
 * offline included, says nothing.
 */

import { execFileSync } from 'node:child_process'
import { defaultBranch, git } from '../lib/stamps.mjs'
import { loadConfig, readInput } from './lib/workflow-config.mjs'

// The prompt's own `cwd`, not `worktreeRoot()`: a workspace session's project
// dir is no repo, and the worktree it works in is where the prompt runs.
const cwd = readInput()?.cwd || process.cwd()
const root = git(cwd, 'rev-parse', '--show-toplevel')
// Only a repo the workflow onboarded: anywhere else, a fast-forward between prompts is a surprise.
const config = root && loadConfig(root)
if (!config || !Object.keys(config).length) process.exit(0)
const branch = git(cwd, 'symbolic-ref', '--quiet', '--short', 'HEAD')
const remote = `refs/remotes/origin/${branch}`
// An unpushed branch has no remote-tracking ref, and would fetch in vain on every prompt.
if (!branch || branch === defaultBranch(cwd) || git(cwd, 'rev-parse', '--verify', '--quiet', remote) === null) process.exit(0)

try {
  execFileSync('git', ['fetch', '--quiet', '--no-auto-maintenance', 'origin', `+refs/heads/${branch}:${remote}`], {
    cwd,
    stdio: 'ignore',
    timeout: 5000,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  })
} catch {
  process.exit(0)
}

const [ahead, behind] = (git(cwd, 'rev-list', '--left-right', '--count', `HEAD...${remote}`) ?? '0\t0').split('\t').map(Number)
if (!behind) process.exit(0)

// Commit subjects are data from whoever pushed: one line each, cut short.
const subjects = (git(cwd, 'log', '--format=- %s', '-5', `HEAD..${remote}`) ?? '').split('\n').map((l) => l.slice(0, 100)).join('\n')
const dirty = !ahead && git(cwd, 'status', '--porcelain', '--untracked-files=no') !== ''
const pulled = !ahead && !dirty && git(cwd, 'merge', '--ff-only', '--quiet', remote) !== null
const why = ahead ? `this copy has ${ahead} commit(s) of its own` : dirty ? 'this copy has uncommitted changes' : 'a fast-forward failed, probably on an untracked file'
const context = pulled
  ? `Pulled ${behind} commit(s) someone else pushed to origin/${branch}:\n${subjects}\nRestart a running dev server if they change its config.`
  : `origin/${branch} has ${behind} commit(s) this worktree lacks, probably pushed by the loop, and ${why}:\n${subjects}\nMerge origin/${branch} before you change anything. Never force-push.`
console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: context } }))
