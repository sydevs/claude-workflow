/**
 * The row above the prompt: a line for each of this session's pull requests
 * and unpushed branches, and a button for the next step. It only draws. The
 * `workflow` plugin gathers the facts, and owns the commands the buttons run.
 *
 * It is a plugin of its own for its name: that is all a person sees of who
 * drew the row.
 */

import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'
import type { Line, Status } from 'workflow'

const NONE: Status = { lines: [], merged: [], actions: [] }
const status = atom({ plugin: 'workflow', key: 'status' } as const, NONE, { shape: 'status-1' })
const commands = atom({ plugin: 'workflow', key: 'commands' } as const, [])
const isHelpOpen = atom({ plugin: 'sydevs-status', key: 'isHelpOpen' } as const, false)
const pending = atom({ plugin: 'sydevs-status', key: 'pending' } as const, null)

const SHOWN = 6
const SHORTEST_NAME = 14

/** Run a workflow command, once: a second press before it starts would queue it twice. */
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

/** Put a command in the prompt box, before any words already typed there. */
async function pick($: EngineInterface, name: string) {
  const { text } = await $.prompt.read()
  const { isFilled } = await $.prompt.fill({ text: `/workflow:${name} ${text}` })
  if (isFilled) await update($, isHelpOpen, () => false)
  else $.ui.toast(`Type /workflow:${name}`)
}

async function open($: EngineInterface, url: string) {
  const { exitCode } = await $.process.run(['open', url])
  if (exitCode !== 0) $.ui.toast(`Open ${url}`)
}

const cut = (text: string, room: number) => (text.length > room ? `${text.slice(0, room - 1)}…` : text)

/** A line's name in the room it has. A PR keeps its number, which is what finds it. */
function nameOf({ repo, number, branch }: Line, room: number) {
  const tail = number ? `#${number}` : ''
  return tail ? cut(repo, room - tail.length) + tail : cut(`${repo} ${branch}`, room)
}

const KINDS = ['preview', 'local', 'storybook'] as const

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    // A press that never came back must not hold the buttons in the next session.
    await update($, pending, () => null)
    return started
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const { lines, merged, actions } = await read($, status)
    const list = (await read($, isHelpOpen)) ? await read($, commands) : []
    const starting = await read($, pending)
    if ((!lines.length && !actions.length) || e.props.hasSurvey) return next(e)

    const { Box, Button, Link, Text } = $.ui.resolve(e)
    // Many terminals draw a `Link` as its label and its whole address, so a
    // terminal gets a button.
    const link = (url: string, label: string) =>
      e.surface === 'terminal' ? <Button key={url} plain label={label} onPress={() => open($, url)} /> : <Link href={url} label={label} />
    const shown = lines.slice(0, SHOWN)
    // The status and its mark, then the name, then a column for each kind of
    // link some line has. A line with no link lets its name run on.
    const statusWidth = Math.max(...shown.map(l => l.says.length)) + 2
    const room = e.props.bodyColumns - statusWidth - 1
    const kinds = KINDS.filter(kind => shown.some(l => l[kind]))
    const linked = shown.filter(l => kinds.some(kind => l[kind]))
    const nameWidth = Math.min(
      Math.max(SHORTEST_NAME, room - kinds.reduce((sum, kind) => sum + kind.length + 1, 0)),
      Math.max(...linked.map(l => nameOf(l, Infinity).length)),
    )

    return (
      <Box flexDirection="column">
        {list.map(c => (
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
          const hasLinks = linked.includes(l)
          const name = nameOf(l, hasLinks ? nameWidth : Math.max(SHORTEST_NAME, room))
          const color = !l.isYours ? 'inactive' : l.says === 'ready to merge' ? 'success' : 'warning'
          return (
            <Box gap={1}>
              <Box width={statusWidth} flexShrink={0}>
                <Text bold color={color}>
                  {l.isYours ? '●' : '○'} {l.says}
                </Text>
              </Box>
              <Box width={hasLinks ? nameWidth : undefined} flexShrink={hasLinks ? 0 : 1}>
                {l.url ? link(l.url, name) : <Text wrap="truncate-end">{name}</Text>}
              </Box>
              {hasLinks &&
                kinds.map(kind => (
                  <Box width={kind.length} flexShrink={0}>
                    {l[kind] && link(l[kind], kind)}
                  </Box>
                ))}
            </Box>
          )
        })}
        {lines.length > SHOWN && <Text dimColor>and {lines.length - SHOWN} more</Text>}
        {merged.length > 0 && (
          <Box flexWrap="wrap">
            <Text dimColor>Merged: </Text>
            {merged.map((p, i) => (
              <Box>
                {link(p.url, p.name)}
                {i < merged.length - 1 && <Text dimColor>, </Text>}
              </Box>
            ))}
          </Box>
        )}
        <Box gap={1} flexWrap="wrap">
          {/* A command waits for the turn to end, so it is offered only then. */}
          {!e.props.isWorking &&
            actions.map(a => (
              <Button
                key={a.skill}
                variant={a.isNext ? 'primary' : 'secondary'}
                dimColor={starting !== null}
                label={starting === a.skill ? `${a.label}…` : a.label}
                onPress={() => start($, a.skill)}
              />
            ))}
          <Button key="help" dimColor label={list.length ? 'Hide help' : 'Help'} onPress={() => update($, isHelpOpen, isOpen => !isOpen)} />
        </Box>
      </Box>
    )
  })
}
