/**
 * The process list, for the two things that read it: `skills/cleanup` and the
 * status row's `session-status.mjs`. A `lib` module may not import a skill's
 * script, so what both need lives here, below both.
 *
 * Every command runs at `/` unless told otherwise: an `lsof` started inside a
 * worktree lists itself as a process holding it.
 */

import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { lines } from './stamps.mjs'

/**
 * Run a command. `out` is stdout on success; `err` says why not, ENOENT
 * included.
 */
export function attempt(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], cwd: '/', ...opts })
  if (r.status === 0) return { out: r.stdout, err: null }
  return { out: null, err: (r.stderr || r.error?.message || `${cmd} exited ${r.status}`).trim() }
}

export const run = (cmd, args, opts) => attempt(cmd, args, opts).out

const SESSION_KEY = 'CLAUDE_CODE_SESSION_ID='

/** Each process whose environment names a Claude session, as pid → session. One `ps` however many. */
export function sessionsOf(pids) {
  const out = new Map()
  const add = (pid, env) => {
    const session = env.find((e) => e.startsWith(SESSION_KEY))?.slice(SESSION_KEY.length)
    if (session) out.set(pid, session)
  }
  if (existsSync('/proc/self/environ')) {
    for (const pid of pids) {
      try {
        add(pid, readFileSync(`/proc/${pid}/environ`, 'utf8').split('\0'))
      } catch {
        // Gone, or another user's.
      }
    }
  } else if (pids.length) {
    // macOS has no /proc: `ps -E` appends the environment, own processes only.
    const listed = run('ps', ['-wwE', '-o', 'pid=,command=', '-p', pids.join(',')], { maxBuffer: 64 * 1024 * 1024 })
    for (const l of lines(listed)) {
      const [pid, ...env] = l.trim().split(/\s+/)
      add(Number(pid), env)
    }
  }
  return out
}

export const parentOf = (pid) => Number(run('ps', ['-o', 'ppid=', '-p', String(pid)])?.trim()) || null
export const commandOf = (pid) => run('ps', ['-ww', '-o', 'command=', '-p', String(pid)])?.trim() ?? ''

/** `lsof -F pn` as [pid, name] pairs. */
export function lsof(...args) {
  const out = []
  let pid = null
  for (const l of lines(run('lsof', [...args, '-Fpn']))) {
    if (l[0] === 'p') pid = Number(l.slice(1))
    else if (l[0] === 'n' && pid) out.push([pid, l.slice(1)])
  }
  return out
}

/** Every process listening on a TCP port, with the ports it holds and its cwd. */
export function listeners() {
  const ports = new Map()
  for (const [pid, name] of lsof('-nP', '-iTCP', '-sTCP:LISTEN')) {
    if (!ports.has(pid)) ports.set(pid, new Set())
    ports.get(pid).add(Number(name.slice(name.lastIndexOf(':') + 1)))
  }
  const pids = [...ports.keys()]
  const cwds = new Map(pids.length ? lsof('-a', '-d', 'cwd', '-p', pids.join(',')) : [])
  return pids.map((pid) => ({ pid, ports: [...ports.get(pid)].sort((a, b) => a - b), cwd: cwds.get(pid) ?? null }))
}
