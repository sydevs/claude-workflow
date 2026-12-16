/**
 * The row above the prompt: a line for each of this session's pull requests
 * and unpushed branches, whose turn it is, and a button for the next step.
 * Nothing here calls a model.
 */

import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { actions, byTurn, isEmpty, isOver, linesOf, nameOf, pullsQuery, readPulls, settle } from '../lib/pr-status.mjs'
import type { Place, Pull, Row } from '../types'

const EMPTY: Row = { pulls: [], places: [], servers: 0 }
const row = atom({ plugin: 'workflow', key: 'row' } as const, EMPTY, { shape: 'row-3' })
const commands = atom({ plugin: 'workflow', key: 'commands' } as const, null)
const pending = atom({ plugin: 'workflow', key: 'pending' } as const, null)

const REFRESH_MS = 90_000
const SHOWN = 6
const SWEEP_MS = 600_000

let isBusy = false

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
  return byTurn([...known.filter(p => !urls.has(p.url)), ...fresh])
}

async function refresh($: EngineInterface) {
  if (isBusy) return
  isBusy = true
  try {
    const here: Omit<Row, 'pulls'> = JSON.parse(await script($, 'lib/session-status.mjs', [await $.session.cwd()]))
    const pulls = await fetchPulls($, here.places, (await read($, row)).pulls)
    const next: Row = { ...here, pulls, places: settle(here.places, pulls) }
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

/** Run one of the plugin's own skills, once: a second press before it starts would queue it twice. */
async function start($: EngineInterface, skill: string) {
  if ((await read($, pending)) !== null) return
  await update($, pending, () => skill)
  try {
    await $.command.run({ command: `workflow:${skill}` })
  } catch (e) {
    $.ui.toast(`/workflow:${skill} did not start: ${e}`)
  } finally {
    await update($, pending, () => null)
  }
}

// Not `$.command.run`: a plugin's own hooks never hear a command it runs
// itself, so the button would get no answer.
async function toggleHelp($: EngineInterface) {
  const list = (await read($, commands)) === null ? JSON.parse(await script($, 'lib/help.mjs', ['--json'])) : null
  await update($, commands, () => list)
}

/** Put a command in the prompt box, before any words already typed there. */
async function pick($: EngineInterface, name: string) {
  const { text } = await $.prompt.read()
  const { isFilled } = await $.prompt.fill({ text: `/workflow:${name} ${text}` })
  if (isFilled) await update($, commands, () => null)
  else $.ui.toast(`Type /workflow:${name}`)
}

async function open($: EngineInterface, url: string) {
  const { exitCode } = await $.process.run(['open', url])
  if (exitCode !== 0) $.ui.toast(`Open ${url}`)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await $.command.register({ name: 'workflow-help', description: 'List the sydevs commands you can type' })
    await update($, pending, () => null)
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
    const now = await read($, row)
    const list = await read($, commands)
    const starting = await read($, pending)
    if (isEmpty(now) || e.props.hasSurvey) return next(e)

    const { Box, Button, Link, Text } = $.ui.resolve(e)
    // Many terminals draw a `Link` as its label and its whole address, so a
    // terminal gets a button.
    const link = (url: string, label: string) =>
      e.surface === 'terminal' ? <Button key={url} plain label={label} onPress={() => open($, url)} /> : <Link href={url} label={label} />
    const localhost = (port: number) => `http://localhost:${port}`
    const lines = linesOf(now)
    const shown = lines.slice(0, SHOWN)
    const over = now.pulls.filter(isOver)
    const width = Math.max(...shown.map(l => l.says.length)) + 2

    return (
      <Box flexDirection="column">
        {list?.map(c => (
          <Box gap={1}>
            <Box width={25} flexShrink={0}>
              <Button key={`pick-${c.name}`} plain label={`/workflow:${c.name}`} onPress={() => pick($, c.name)} />
            </Box>
            <Box flexShrink={1}>
              <Text dimColor>{c.does}</Text>
            </Box>
          </Box>
        ))}
        {shown.map(l => {
          const color = l.turn === 'wait' ? 'inactive' : l.says === 'ready to merge' ? 'success' : 'warning'
          return (
            <Box gap={2}>
              <Box width={width} flexShrink={0}>
                <Text bold color={color}>
                  {l.turn === 'you' ? '●' : '○'} {l.says}
                </Text>
              </Box>
              {l.url ? link(l.url, l.name) : <Text wrap="truncate-end">{l.name}</Text>}
              {l.isAhead && <Text color="warning">not all pushed</Text>}
              {l.preview ? link(l.preview, 'preview') : null}
              {l.local ? link(localhost(l.local), 'local') : null}
              {l.storybook ? link(localhost(l.storybook), 'storybook') : null}
            </Box>
          )
        })}
        {lines.length > SHOWN && <Text dimColor>and {lines.length - SHOWN} more</Text>}
        <Box gap={1} flexWrap="wrap">
          {over.length > 0 && <Text dimColor>✓</Text>}
          {over.map(p => link(p.url, p.says === 'merged' ? nameOf(p) : `${nameOf(p)} (closed)`))}
          {/* A command waits for the turn to end, so it is offered only then. */}
          {!e.props.isWorking &&
            actions(now).map(a => (
              <Button
                key={a.skill}
                variant={a.isNext ? 'primary' : 'secondary'}
                dimColor={starting !== null}
                label={starting === a.skill ? `${a.label}…` : a.label}
                onPress={() => start($, a.skill)}
              />
            ))}
          <Button key="help" dimColor label={list === null ? 'Help' : 'Hide help'} onPress={() => toggleHelp($)} />
        </Box>
      </Box>
    )
  })
}
