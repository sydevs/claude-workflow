/**
 * Is this PR only documentation? `docsOnly` in loop-config.json names the
 * globs a documentation file matches, and a repo may replace them with its
 * own. A bot PR whose every path matches gets the critic as any PR does, and
 * is then approved by Actions instead of waiting on a person.
 * (why: docs/why.md#a-docs-only-bot-pr-is-approved-by-actions)
 *
 * Paths alone decide, unlike the translation check: nothing builds, imports
 * or runs a markdown file, and CI still runs in the merge queue for the tests
 * that read one. A rename counts its old name too, so code renamed into a doc
 * is not a doc. `**` does not match a dot directory, so `.claude/` and
 * `.github/` never qualify. A `contractSync` copy is the sync's alone.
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

/** The verdict for one PR's changed paths, as `{ ok, reason }`. Pure. */
export function docsVerdict(config, repoName, paths) {
  const no = (reason) => ({ ok: false, reason })
  const globs = docsGlobs(config, repoName)
  if (!globs) return no('this repo declares no documentation files')
  if (!Array.isArray(paths) || !paths.length) return no('no file list')
  const max = config.docsOnly?.maxFiles ?? 40
  if (paths.length > max) return no(`more than ${max} files`)
  const copies = config.contractSync?.consumers?.[repoName]?.paths || []
  for (const p of paths) {
    if (copies.includes(p)) return no(`${p} is a copied contract`)
    if (!globs.some((g) => matchesGlob(p, g))) return no(`${p} is not documentation`)
  }
  return { ok: true, reason: `changes ${paths.length} documentation path(s) and nothing else` }
}

/**
 * Fetch the file list for one open PR and return its verdict. A failed read
 * is a refusal, never a throw: the PR just waits on a person.
 */
export async function docsFacts(gh, { owner, repo, number }, pr, config) {
  if (!docsGlobs(config, repo)) return { ok: false, reason: 'this repo declares no documentation files' }
  if ((pr.changed_files ?? Infinity) > (config.docsOnly?.maxFiles ?? 40)) return { ok: false, reason: 'too many files' }
  try {
    return docsVerdict(config, repo, await changedPaths(gh, { owner, repo, number }))
  } catch (e) {
    return { ok: false, reason: `unread: ${e?.status || ''} ${String(e?.message || '').slice(0, 80)}`.trim() }
  }
}
