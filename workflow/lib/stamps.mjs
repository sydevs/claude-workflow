/**
 * Ownership stamps: which Claude session created a worktree or a local
 * branch. `hooks/stamp-ownership.mjs` writes them, `skills/cleanup/cleanup.mjs`
 * reads them. Both live inside git, so git deletes each with its thing:
 *
 * - a worktree: a `claude-session` file in its admin dir
 *   (`.git/worktrees/<name>/`), gone with `git worktree remove`;
 * - a branch: `branch.<name>.claudeSession`, gone with `git branch -D`.
 *
 * It also holds the git and path helpers both of them need, and the status
 * row's `session-status.mjs` with them, so each has one definition.
 * (why: docs/why.md#cleanup-touches-only-its-own-session)
 */

import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'

const FILE = 'claude-session'
const KEY = 'claudeSession'

/** A git command's stdout, trailing newline gone, or null when it fails. */
export const git = (cwd, ...args) => {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).replace(/\n$/, '')
  } catch {
    return null
  }
}

/** The branch origin's HEAD names, or `main` when this clone has not recorded one. */
export const defaultBranch = (repo) =>
  git(repo, 'symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD')?.replace(/^origin\//, '') ?? 'main'

/** Non-empty lines of a command's output. Porcelain lines can start with a space. */
export const lines = (s) => (s ? s.split('\n').filter(Boolean) : [])

/** Refs whose commits are safe to lose locally: a remote branch, or a fetched PR head. */
export const SAFE = ['--remotes', '--glob=refs/cleanup/pull/*']

/** Whether a path is a directory or sits under it. */
export const inside = (p, dir) => p === dir || p.startsWith(dir.endsWith(sep) ? dir : dir + sep)

/** Each worktree of a repo, as `git worktree list --porcelain` gives it. */
export function listWorktrees(repo) {
  const out = []
  let cur = null
  for (const line of lines(git(repo, 'worktree', 'list', '--porcelain'))) {
    const [key, ...rest] = line.split(' ')
    const val = rest.join(' ')
    if (key === 'worktree') out.push((cur = { path: val, repo, main: out.length === 0, locked: false }))
    else if (key === 'branch') cur.branch = val.replace(/^refs\/heads\//, '')
    else if (key === 'HEAD') cur.head = val
    else if (key === 'locked') cur.locked = val || true
    else if (key === 'prunable') cur.prunable = true
  }
  return out
}

/** `owner/name` of origin on GitHub, for `gh --repo`. */
export const remoteSlug = (repo) =>
  git(repo, 'remote', 'get-url', 'origin')?.match(/github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?$/)?.[1] ?? null

/** The repo a path belongs to, as its main checkout's path. */
export const repoOf = (dir) => {
  const common = git(dir, 'rev-parse', '--path-format=absolute', '--git-common-dir')
  return common ? dirname(common) : null
}

/** The repos directly under a directory. A linked worktree there answers as its repo. */
export const childRepos = (dir) => {
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && existsSync(join(dir, d.name, '.git')))
      .map((d) => join(dir, d.name))
      .map((path) => (statSync(join(path, '.git')).isDirectory() ? realpathSync(path) : repoOf(path)))
      .filter(Boolean)
  } catch {
    return []
  }
}

/**
 * The repos work in a directory could touch: its own and that one's siblings,
 * or the repos directly under a directory that is not one (a multi-root
 * workspace).
 */
export function nearbyRepos(cwd) {
  const own = repoOf(cwd)
  return [...new Set((own ? [own, ...childRepos(dirname(own))] : childRepos(cwd)).filter(Boolean))]
}

/**
 * A linked worktree's admin directory, or null for a main checkout and for a
 * worktree whose admin directory git has already dropped. Read from its `.git`
 * file, not asked of git: the status row does this for every worktree, every
 * 90 seconds.
 */
function adminDir(worktree) {
  try {
    const dir = resolve(worktree, readFileSync(join(worktree, '.git'), 'utf8').match(/^gitdir: (.+)$/m)[1])
    return existsSync(dir) ? dir : null
  } catch {
    return null
  }
}

/** The session that created a linked worktree, or null. */
export function worktreeStamp(worktree) {
  const admin = adminDir(worktree)
  try {
    return (admin && readFileSync(join(admin, FILE), 'utf8').trim()) || null
  } catch {
    return null
  }
}

/** Each stamped local branch of a repo, as branch name → session. */
export function branchStamps(repo) {
  const out = new Map()
  // git lowercases a variable name, never a subsection: the branch keeps its case.
  const key = KEY.toLowerCase()
  for (const l of (git(repo, 'config', '--get-regexp', `^branch\\..*\\.${key}$`) ?? '').split('\n')) {
    const m = l.match(new RegExp(`^branch\\.(.+)\\.${key} (.+)$`))
    if (m) out.set(m[1], m[2])
  }
  return out
}

/** Stamp a worktree with a session, unless it already has a stamp. */
export function stampWorktree(worktree, session) {
  const admin = adminDir(worktree)
  if (admin && !existsSync(join(admin, FILE))) writeFileSync(join(admin, FILE), `${session}\n`)
}

/** Stamp a branch with a session, unless it already has a stamp. */
export function stampBranch(repo, branch, session) {
  if (git(repo, 'config', '--get', `branch.${branch}.${KEY}`) === null) git(repo, 'config', `branch.${branch}.${KEY}`, session)
}
