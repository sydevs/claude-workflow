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
import { basename, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { listeners, listWorktrees, remoteSlug, sessionOf } from '../skills/cleanup/cleanup.mjs'
import { branchStamps, git, lines, nearbyRepos, worktreeStamp } from './stamps.mjs'

/** Whether a worktree holds work that is on no remote branch. */
const unsaved = (path) =>
  lines(git(path, 'status', '--porcelain')).length > 0 ||
  lines(git(path, 'rev-list', '--max-count=1', 'HEAD', '--not', '--remotes')).length > 0

/** The port of each server this session started: the lowest, which is the one it was given. */
const ownPorts = (session) => listeners().filter((l) => sessionOf(l.pid) === session).map((l) => l.ports[0])

export function surveySession(cwd, session, ports = ownPorts(session)) {
  const repos = nearbyRepos(cwd)
  const mine = repos.flatMap((repo) =>
    listWorktrees(repo)
      .filter((w) => !w.main && !w.prunable && existsSync(w.path) && worktreeStamp(w.path) === session)
      .map((w) => ({ path: w.path, repo })),
  )
  const branches = repos.flatMap((repo) => {
    const repository = remoteSlug(repo)
    return [...branchStamps(repo)].filter(([, owner]) => repository && owner === session).map(([branch]) => ({ repository, branch }))
  })
  const unpushed = [...new Set(mine.filter((w) => unsaved(w.path)).map((w) => basename(w.repo)))]
  return { branches, ports: [...new Set(ports)].sort((a, b) => a - b), worktrees: mine.length, unpushed }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const session = process.env.CLAUDE_CODE_SESSION_ID
  if (!session) {
    console.error('session-status: no CLAUDE_CODE_SESSION_ID')
    process.exit(2)
  }
  console.log(JSON.stringify(surveySession(process.argv[2] ?? process.cwd(), session)))
}
