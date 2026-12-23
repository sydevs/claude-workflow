/**
 * Shared config loader for the sydevs workflow hooks.
 *
 * Every hook here is repo-agnostic. The per-repo data lives in
 * `<worktree>/.claude/workflow.json`. This resolves against the worktree
 * root, not `CLAUDE_PROJECT_DIR`. That matters because `/workflow:loop-implement-ticket`
 * works in a worktree by default. A hook keyed on the main checkout would
 * read the wrong repo's rules, or none at all.
 */

import { execFileSync } from 'child_process'
import { existsSync, readFileSync } from 'fs'
import { join } from 'path'

/**
 * The git worktree root holding `cwd`, falling back to that directory when git
 * is unavailable. A hook with the prompt's own `cwd` passes it: in a workspace
 * session the project dir is no repo, and the worktree the prompt runs in is.
 */
export function worktreeRoot(cwd) {
  const fallback = cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd()
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], {
      cwd: fallback,
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim() || fallback
  } catch {
    return fallback
  }
}

/**
 * Load `.claude/workflow.json`. Returns `{}` when the file is missing or
 * malformed. A hook must never break a session just because a repo has not
 * been onboarded yet.
 */
export function loadConfig(root = worktreeRoot()) {
  const path = join(root, '.claude', 'workflow.json')
  if (!existsSync(path)) return {}
  try {
    return JSON.parse(readFileSync(path, 'utf-8'))
  } catch {
    return {}
  }
}

/** Read the hook payload from stdin. Returns null on anything unparseable. */
export function readInput() {
  try {
    return JSON.parse(readFileSync(0, 'utf-8'))
  } catch {
    return null
  }
}

/** Path relative to the worktree root, for matching against config globs. */
export function relativePath(filePath, root) {
  return filePath.startsWith(root + '/') ? filePath.slice(root.length + 1) : filePath
}

/** Emit a PreToolUse denial and exit. */
export function deny(reason) {
  console.log(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: reason,
      },
    }),
  )
  process.exit(0)
}

/** Emit a silent pass-through and exit. */
export function passSilently() {
  console.log(JSON.stringify({ continue: true, suppressOutput: true }))
  process.exit(0)
}
