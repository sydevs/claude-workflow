/**
 * The row above the prompt: this session's pull requests, what it leaves on
 * this laptop, and the Clean up and Help buttons. Nothing here calls a model.
 * (why: docs/why.md#the-status-row-spends-no-tokens)
 */

import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { isOver, leftovers, pullsQuery, readPulls } from '../lib/pr-status.mjs'
import type { Pull, Row } from '../types'

const EMPTY: Row = { pulls: [], left: '' }
const row = atom({ plugin: 'workflow', key: 'row' } as const, EMPTY, { shape: 'row-1' })
const help = atom({ plugin: 'workflow', key: 'help' } as const, null)

const REFRESH_MS = 90_000
const SHOWN = 4
const SWEEP_MS = 600_000

let isBusy = false

async function script($: EngineInterface, name: string, args: string[] = [], timeoutMs = 30_000) {
  const env = { CLAUDE_CODE_SESSION_ID: await $.session.id() }
  const ran = await $.process.run(['node', `${$.plugin.root}/${name}`, ...args], { env, timeoutMs })
  if (ran.exitCode !== 0) throw new Error(ran.stderr)
  return ran.stdout
}

async function fetchPulls($: EngineInterface, branches: { repository: string; branch: string }[], known: Pull[]) {
  const open = known.filter(p => !isOver(p))
  const query = pullsQuery(branches, open)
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
    const survey = JSON.parse(await script($, 'lib/session-status.mjs', [await $.session.cwd()]))
    const { pulls } = await read($, row)
    const next: Row = { pulls: await fetchPulls($, survey.branches, pulls), left: leftovers(survey) }
    await update($, row, () => next)
  } catch (e) {
    $.ui.log(`status row: ${e}`, { to: 'debug' })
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

// Not `$.command.run`: a plugin's own hooks never hear a command it runs
// itself, so the button would get no answer.
async function toggleHelp($: EngineInterface) {
  const text = (await read($, help)) === null ? await script($, 'lib/help.mjs') : null
  await update($, help, () => text)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await $.command.register({ name: 'workflow-help', description: 'List the sydevs commands you can type' })
    void refresh($)
    void sweep($)
    $.clock.every(REFRESH_MS, () => void refresh($))
    return started
  })

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    if (e.agentId === undefined) void refresh($)
    return done
  })

  on('command.run', { command: 'workflow-help' }, async $ => ({ text: await script($, 'lib/help.mjs') }))

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const { pulls, left } = await read($, row)
    const commands = await read($, help)
    const isEmpty = !left && pulls.every(isOver)
    if (isEmpty || e.props.hasSurvey) return next(e)

    const { Box, Button, Link, Text } = $.ui.resolve(e)
    // What still needs someone comes first, so it is never the part cut off.
    const sorted = [...pulls.filter(p => !isOver(p)), ...pulls.filter(isOver)]
    const hidden = sorted.length - SHOWN

    return (
      <Box flexDirection="column">
        {commands !== null && <Text>{commands}</Text>}
        {sorted.slice(0, SHOWN).map(p => (
          <Text dimColor={isOver(p)}>
            <Link href={p.url} label={`${p.repository.split('/')[1]}#${p.number}`} /> {p.state} · {p.title}
          </Text>
        ))}
        {hidden > 0 && <Text dimColor>and {hidden} more</Text>}
        <Box gap={1}>
          {left && <Text dimColor>{left}</Text>}
          {left && <Button key="cleanup" label="Clean up" onPress={() => void $.command.run({ command: 'workflow:cleanup' })} />}
          <Button key="help" label={commands === null ? 'Help' : 'Hide help'} onPress={() => void toggleHelp($)} />
        </Box>
      </Box>
    )
  })
}
