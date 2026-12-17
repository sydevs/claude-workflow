/**
 * The facts the status row draws: this session's pull requests and branches,
 * whose turn each is, and the commands worth a button. The `sydevs-status`
 * plugin draws them. Nothing here calls a model.
 */

import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { isOver, pullsQuery, readPulls, statusOf } from '../lib/pr-status.mjs'
import type { Place, Pull } from '../types'

const pulls = atom({ plugin: 'workflow', key: 'pulls' } as const, [] as Pull[], { shape: 'pulls-1' })
const status = atom({ plugin: 'workflow', key: 'status' } as const, { lines: [], merged: [], actions: [] }, { shape: 'status-1' })
const starters = atom({ plugin: 'workflow', key: 'starters' } as const, [])

const REFRESH_MS = 90_000
const SWEEP_MS = 600_000

let isBusy = false
let ticking = false

/**
 * One refresh timer, however many sessions this module instance sees. Both
 * starts register, because a `/clear` that loads this module afresh leaves no
 * timer at all and an idle row goes stale. The flag is what keeps a session's
 * tenth `/clear` from running ten of them.
 */
function keepFresh($: EngineInterface) {
  if (ticking) return
  ticking = true
  $.clock.every(REFRESH_MS, () => void refresh($))
}

async function script($: EngineInterface, name: string, args: string[] = [], timeoutMs = 30_000) {
  const env = { CLAUDE_CODE_SESSION_ID: await $.session.id() }
  const ran = await $.process.run(['node', `${$.plugin.root}/${name}`, ...args], { env, timeoutMs })
  if (ran.exitCode !== 0) throw new Error(ran.stderr)
  return ran.stdout
}

async function fetchPulls($: EngineInterface, places: Place[], known: Pull[]) {
  const open = known.filter(p => !isOver(p))
  // A repo with no GitHub remote has a bare name, and no pull requests.
  const query = pullsQuery(places.filter(b => b.isOurs && b.repository.includes('/')), open)
  if (!query) return known
  const { stdout } = await $.process.run(['gh', 'api', 'graphql', '-f', `query=${query}`])
  // A failed call keeps the last answer: a row that blinks out says the PRs are gone.
  const fresh: Pull[] = stdout ? readPulls(JSON.parse(stdout).data) : []
  const urls = new Set(fresh.map(p => p.url))
  return [...known.filter(p => !urls.has(p.url)), ...fresh]
}

async function refresh($: EngineInterface) {
  if (isBusy) return
  isBusy = true
  try {
    const here: { places: Place[]; servers: number } = JSON.parse(await script($, 'lib/session-status.mjs', [await $.session.cwd()]))
    const found = await fetchPulls($, here.places, await read($, pulls))
    await update($, pulls, () => found)
    await update($, status, () => statusOf({ ...here, pulls: found }))
  } catch (e) {
    $.ui.log(`status: ${e}`, { to: 'debug' })
  } finally {
    isBusy = false
  }
}

/** Take what ended sessions left behind. It runs beside the session and says nothing. */
async function sweep($: EngineInterface) {
  try {
    const took = await script($, 'skills/cleanup/cleanup.mjs', ['sweep', await $.session.cwd()], SWEEP_MS)
    if (took) $.ui.log(`sweep: ${took}`, { to: 'debug' })
  } catch (e) {
    $.ui.log(`sweep: ${e}`, { to: 'debug' })
  }
}

/** The commands that start work, for a session nobody has typed in yet. */
async function offerStarters($: EngineInterface) {
  try {
    const list = JSON.parse(await script($, 'lib/help.mjs', ['--json']))
    const isNew = (await $.session.messages()).length === 0
    await update($, starters, () => (isNew ? list : []))
  } catch (e) {
    $.ui.log(`starters: ${e}`, { to: 'debug' })
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await $.command.register({ name: 'workflow-help', description: 'List the sydevs commands you can type' })
    void offerStarters($)
    void refresh($)
    void sweep($)
    keepFresh($)
    return started
  })

  // `/clear` starts a new session and fires no `session.start`.
  on('classic.SessionStart', { source: 'clear' }, async ($, e, next) => {
    const started = await next(e)
    void offerStarters($)
    void refresh($)
    keepFresh($)
    return started
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) await update($, starters, () => [])
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    if (e.agentId === undefined) void refresh($)
    return done
  })

  on('command.run', { command: 'workflow-help' }, async $ => ({ text: await script($, 'lib/help.mjs') }))
}
