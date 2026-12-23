#!/usr/bin/env node

/**
 * Pull Pushed Branch (UserPromptSubmit)
 *
 * The loop pushes to PR branches between a person's prompts, so a local copy
 * goes stale in minutes. On every prompt, in a branch that exists on origin
 * other than the default one, fetch it. When this copy is clean and only
 * behind, fast-forward it. Otherwise tell the agent to merge before it
 * changes anything. Any failure, offline included, says nothing.
 */

import { execFileSync } from 'child_process'
import { readInput } from './lib/workflow-config.mjs'

const FETCH_TIMEOUT_MS = 8000

const input = readInput()
// The prompt's own `cwd`, not `worktreeRoot()`: a workspace session's project
// dir is no repo, and the worktree it works in is where the prompt runs.
const cwd = input?.cwd || process.cwd()

function git(args, opts = {}) {
  return execFileSync('git', args, { cwd, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'], ...opts }).trim()
}

function say(context) {
  console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: context } }))
  process.exit(0)
}

try {
  const branch = git(['symbolic-ref', '--quiet', '--short', 'HEAD'])
  let defaultBranch = ''
  try {
    defaultBranch = git(['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD']).replace(/^origin\//, '')
  } catch {}
  if (!branch || branch === defaultBranch || ['main', 'master'].includes(branch)) process.exit(0)

  const remote = `refs/remotes/origin/${branch}`
  git(['fetch', '--quiet', 'origin', `+refs/heads/${branch}:${remote}`], { timeout: FETCH_TIMEOUT_MS })

  const behind = Number(git(['rev-list', '--count', `HEAD..${remote}`]))
  if (!behind) process.exit(0)
  const ahead = Number(git(['rev-list', '--count', `${remote}..HEAD`]))
  const dirty = git(['status', '--porcelain', '--untracked-files=no']) !== ''
  const subjects = git(['log', '--format=- %s', '-5', `HEAD..${remote}`])

  if (!ahead && !dirty) {
    try {
      git(['merge', '--ff-only', '--quiet', remote])
      say(`Pulled ${behind} commit(s) someone else pushed to origin/${branch} before this prompt:\n${subjects}\nRestart a running dev server if they change its config.`)
    } catch {}
  }
  say(
    `origin/${branch} has ${behind} commit(s) this worktree lacks, probably pushed by the loop:\n${subjects}\n` +
      `Commit your work, then merge origin/${branch} before you change anything. Never force-push.`,
  )
} catch {
  process.exit(0)
}
