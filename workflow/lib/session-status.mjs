#!/usr/bin/env node
/**
 * What this session has on this laptop, for the status row above the prompt.
 *
 *   session-status.mjs <cwd>      JSON; the session is $CLAUDE_CODE_SESSION_ID
 *
 * Ownership comes from the same stamps `cleanup.mjs` acts on, so the row
 * counts what the Clean up button would take. It reads git and the process
 * list only: GitHub is the row's own call (`hooks/status-row.tsx`).
 */

import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { listeners, listWorktrees, remoteSlug, sessionOf } from '../skills/cleanup/cleanup.mjs'
import { branchStamps, git, lines, nearbyRepos, worktreeStamp } from './stamps.mjs'

/** Whether a worktree holds work that is on no remote branch. */
const unsaved = (path) =>
  lines(git(path, 'status', '--porcelain')).length > 0 ||
  lines(git(path, 'rev-list', '--max-count=1', 'HEAD', '--not', '--remotes')).length > 0

export function surveySession(cwd, session, servers = listeners().filter((l) => sessionOf(l.pid) === session).length) {
  const repos = nearbyRepos(cwd)
  const mine = repos
    .flatMap(listWorktrees)
    .filter((w) => !w.main && !w.prunable && existsSync(w.path) && worktreeStamp(w.path) === session)
  const branches = repos.flatMap((repo) => {
    const repository = remoteSlug(repo)
    return [...branchStamps(repo)].filter(([, owner]) => repository && owner === session).map(([branch]) => ({ repository, branch }))
  })
  return { branches, servers, worktrees: mine.length, unsaved: mine.filter((w) => unsaved(w.path)).length }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const session = process.env.CLAUDE_CODE_SESSION_ID
  if (!session) {
    console.error('session-status: no CLAUDE_CODE_SESSION_ID')
    process.exit(2)
  }
  console.log(JSON.stringify(surveySession(process.argv[2] ?? process.cwd(), session)))
}
