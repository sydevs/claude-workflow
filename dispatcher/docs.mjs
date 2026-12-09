/**
 * Is this bot PR only documentation? Every changed path, a rename's old name
 * included, must match `docsOnly`'s globs, or the repo's own.
 * (why: docs/why.md#a-docs-only-bot-pr-is-approved-by-actions)
 */

import { matchesGlob } from 'node:path'
import { changedPaths } from './contracts.mjs'

/** Marks the docs check's own approval, so only that one is ever dismissed. */
export const DOCS_APPROVAL_MARKER = '<!-- sydevs-docs-check -->'

/** The repo's documentation globs, or null when none are declared. */
export function docsGlobs(config, repoName) {
  const d = config.docsOnly
  const globs = d?.repos?.[repoName]?.globs || d?.globs
  return Array.isArray(globs) && globs.length ? globs : null
}

/** The verdict for one PR's changed paths: `{ ok }`, with a `reason` when it is not. Pure. */
export function docsVerdict(config, repoName, paths) {
  const no = (reason) => ({ ok: false, reason })
  const globs = docsGlobs(config, repoName)
  if (!globs) return no('this repo declares no documentation files')
  if (!Array.isArray(paths) || !paths.length) return no('no file list')
  const max = config.docsOnly.maxFiles
  if (paths.length > max) return no(`more than ${max} files`)
  const other = paths.find((p) => !globs.some((g) => matchesGlob(p, g)))
  return other ? no(`${other} is not documentation`) : { ok: true }
}

const MOVED = new Set(['RENAMED', 'COPIED'])

/**
 * The verdict for one open PR. `files` is GraphQL's `files` connection, read
 * with the review threads; it has no old name for a move, so a PR whose
 * every listed path is a doc and that moves one (or whose list is short)
 * is read again over REST. A failed read throws, as every other read in
 * `gather` does: a pass that cannot read the list decides nothing, rather
 * than dismissing an approval on a guess.
 */
export async function docsFacts(gh, { owner, repo, number }, pr, config, files) {
  if (!docsGlobs(config, repo)) return { ok: false, reason: 'this repo declares no documentation files' }
  if ((pr.changed_files ?? Infinity) > config.docsOnly.maxFiles) return { ok: false, reason: 'too many files' }
  const nodes = files?.nodes || []
  const listed = nodes.map((f) => f.path)
  if (files && listed.length >= files.totalCount && !nodes.some((f) => MOVED.has(f.changeType))) return docsVerdict(config, repo, listed)
  // A code path already listed settles it without the second read.
  const early = listed.length ? docsVerdict(config, repo, listed) : { ok: true }
  return early.ok ? docsVerdict(config, repo, await changedPaths(gh, { owner, repo, number })) : early
}
