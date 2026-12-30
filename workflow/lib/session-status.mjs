#!/usr/bin/env node
/**
 * What this session has on this laptop, for the status row above the prompt.
 *
 *   session-status.mjs <cwd>      JSON; the session is $CLAUDE_CODE_SESSION_ID
 *
 * Ownership comes from the same stamps `cleanup.mjs` acts on, so the row
 * counts what the Clean up button would take — the stamps and the helpers
 * under them, never the skill's script. It reads git and the process list
 * only: GitHub is the row's own call (`hooks/status.ts`).
 */

import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { commandOf, listeners, sessionsOf } from './processes.mjs'
import { SAFE, branchStamps, git, inside, lines, listWorktrees, nearbyRepos, remoteSlug, worktreeStamp } from './stamps.mjs'

/**
 * The ports `dev-server.sh` gave out, each against whether it started the
 * component library. The slug it writes carries that: `dev-server.sh` suffixes
 * a library's state file with `_library`, whatever tool the repo runs. A
 * session may run scratch servers beside these.
 */
function givenPorts() {
  const dir = join(process.env.XDG_STATE_HOME || join(homedir(), '.local', 'state'), 'sydevs-dev-server')
  const ports = new Map()
  for (const f of existsSync(dir) ? readdirSync(dir) : []) {
    try {
      if (f.endsWith('.json')) ports.set(JSON.parse(readFileSync(join(dir, f), 'utf8')).port, f.endsWith('_library.json'))
    } catch {
      // Half written: the next survey reads it.
    }
  }
  return ports
}

/** This session's servers, the ones `dev-server.sh` started first. */
function ownServers(session) {
  const given = givenPorts()
  const listening = listeners()
  const sessions = sessionsOf(listening.map((l) => l.pid))
  return listening
    .filter((l) => sessions.get(l.pid) === session)
    .map(({ pid, ports, cwd }) => {
      // One server can hold a second port, for hot reloading.
      const port = ports.find((p) => given.has(p)) ?? ports[0]
      return {
        port,
        cwd: cwd ?? '/',
        // No state file names a server started by hand, so read its command.
        // The directory's own name may hold the word: strip it first.
        isLibrary: given.get(port) ?? /ladle|storybook/.test(commandOf(pid).replaceAll(cwd ?? '/', '')),
      }
    })
    .sort((a, b) => Number(given.has(b.port)) - Number(given.has(a.port)) || a.port - b.port)
}

/**
 * Each branch this session made, works in, or runs a server for. `isHeld` is a branch
 * Clean up keeps, because a checkout the session did not make has it.
 */
export function surveySession(cwd, session, servers = ownServers(session)) {
  const places = []
  for (const repo of nearbyRepos(cwd)) {
    const worktrees = listWorktrees(repo).filter((w) => !w.prunable && existsSync(w.path))
    const stamped = [...branchStamps(repo)].filter(([, owner]) => owner === session).map(([branch]) => branch)
    const isAhead = (ref) => lines(git(repo, 'rev-list', '--max-count=1', ref, '--not', ...SAFE)).length > 0
    // The deepest first: a linked worktree sits inside its main checkout.
    const roots = worktrees.map((w) => w.path).sort((a, b) => b.length - a.length)
    const found = []
    for (const w of worktrees) {
      const here = servers.filter((s) => roots.find((r) => inside(s.cwd, r)) === w.path)
      const isMine = !w.main && worktreeStamp(w.path) === session
      // A PR picked up in another session's worktree is this session's too.
      const isHere = !w.main && roots.find((r) => inside(cwd, r)) === w.path
      const isOurs = isMine || isHere || stamped.includes(w.branch)
      if (!isOurs && !here.length) continue
      found.push({
        branch: w.branch ?? basename(w.path),
        head: w.head,
        isOurs,
        isHeld: !isMine,
        isDirty: isOurs && lines(git(w.path, 'status', '--porcelain')).length > 0,
        isAhead: isOurs && isAhead(w.head),
        local: here.find((s) => !s.isLibrary)?.port ?? 0,
        storybook: here.find((s) => s.isLibrary)?.port ?? 0,
      })
    }
    for (const branch of stamped.filter((b) => !worktrees.some((w) => w.branch === b))) {
      const head = git(repo, 'rev-parse', '--verify', '--quiet', `refs/heads/${branch}`)
      if (head) found.push({ branch, head, isOurs: true, isHeld: false, isDirty: false, isAhead: isAhead(head), local: 0, storybook: 0 })
    }
    if (!found.length) continue
    const repository = remoteSlug(repo) ?? basename(repo)
    places.push(...found.map((b) => ({ repository, ...b })))
  }
  return { places, servers: servers.length }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const session = process.env.CLAUDE_CODE_SESSION_ID
  if (!session) {
    console.error('session-status: no CLAUDE_CODE_SESSION_ID')
    process.exit(2)
  }
  console.log(JSON.stringify(surveySession(realpathSync(process.argv[2] ?? process.cwd()), session)))
}
