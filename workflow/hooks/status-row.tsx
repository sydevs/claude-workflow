/**
 * The row above the prompt: this session's pull requests and whose turn each
 * is, what is only on this laptop, and a button for the next step. Nothing
 * here calls a model. (why: docs/why.md#the-status-row-spends-no-tokens)
 */

import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { actions, byTurn, isEmpty, isOver, leftovers, pullsQuery, readPulls } from '../lib/pr-status.mjs'
import type { Pull, Row } from '../types'

const EMPTY: Row = { pulls: [], ports: [], unpushed: [], worktrees: 0 }
const row = atom({ plugin: 'workflow', key: 'row' } as const, EMPTY, { shape: 'row-2' })
const commands = atom({ plugin: 'workflow', key: 'commands' } as const, null)
const pending = atom({ plugin: 'workflow', key: 'pending' } as const, null)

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
  return byTurn([...known.filter(p => !urls.has(p.url)), ...fresh])
}

async function refresh($: EngineInterface) {
  if (isBusy) return
  isBusy = true
  try {
    const { branches, ...here } = JSON.parse(await script($, 'lib/session-status.mjs', [await $.session.cwd()]))
    const { pulls } = await read($, row)
    const next: Row = { pulls: await fetchPulls($, branches, pulls), ...here }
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

const nameOf = (p: Pull) => `${p.repository.split('/')[1]}#${p.number}`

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
    // terminal gets a button. VS Code draws one only for an `https:` address.
    const link = (url: string, label: string) =>
      e.surface === 'terminal' ? <Button key={url} plain label={label} onPress={() => open($, url)} /> : <Link href={url} label={label} />
    const going = now.pulls.filter(p => !isOver(p))
    const over = now.pulls.filter(isOver)
    const left = leftovers(now)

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
        {going.slice(0, SHOWN).map(p => (
          <Box gap={1}>
            <Box gap={1} flexShrink={0}>
              <Text color={p.turn === 'you' ? 'warning' : 'inactive'}>{p.turn === 'you' ? '●' : '○'}</Text>
              {link(p.url, nameOf(p))}
              <Text color={p.turn === 'you' ? 'warning' : 'inactive'}>{p.says}</Text>
              {p.preview ? <Text dimColor>·</Text> : null}
              {p.preview ? link(p.preview, 'preview') : null}
              <Text dimColor>·</Text>
            </Box>
            <Box flexShrink={1}>
              <Text dimColor wrap="truncate-end">
                {p.title}
              </Text>
            </Box>
          </Box>
        ))}
        {going.length > SHOWN && <Text dimColor>and {going.length - SHOWN} more open</Text>}
        {over.length > 0 && (
          <Box gap={1} flexWrap="wrap">
            <Text dimColor>✓</Text>
            {over.map(p => link(p.url, p.says === 'merged' ? nameOf(p) : `${nameOf(p)} (closed)`))}
          </Box>
        )}
        <Box gap={1} flexWrap="wrap">
          {left ? <Text dimColor>{left}</Text> : null}
          {now.ports.map(port => (
            <Button key={`port-${port}`} label={`Open localhost:${port}`} onPress={() => open($, `http://localhost:${port}`)} />
          ))}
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
