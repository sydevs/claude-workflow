import type { On } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import type { Row } from '../types'

const BAND = {
  plugin: 'workflow',
  component: 'AbovePrompt',
  requestId: 'above-prompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns: 100,
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
} as const

const pull = (number: number, state: string) => ({
  repository: 'sydevs/SahajCloud',
  number,
  title: `Change ${number}`,
  url: `https://github.com/sydevs/SahajCloud/pull/${number}`,
  state,
})

const SURFACES = ['terminal', 'vscode', 'desktop'] as const

/** The engine's `$.state`, holding the row a test starts from. */
function holdRow(on: On, row: Row) {
  const held: Record<string, unknown> = { row: { value: row, shape: 'row-1' } }
  on('state.get', (_, e) => ({ value: { value: held[e.key], version: 1 } }))
  on('state.set', (_, e) => {
    held[e.key] = e.value
    return { value: { isSet: true, version: 1 } }
  })
}

test('shows each pull request, what is left, and both buttons', async ($, on) => {
  holdRow(on, { pulls: [pull(1, 'merged'), pull(2, 'conflicts')], left: '1 server' })
  const ran: string[] = []
  on('command.run', (_, e) => {
    ran.push(e.command)
    return { text: '' }
  })
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect((await ui.find({ type: 'Text', text: /conflicts/ }))?.text).toContain('Change 2')
    expect(await ui.find({ type: 'Text', text: /1 server/ })).toBeDefined()
    expect(await ui.find({ key: 'help' })).toBeDefined()
    await ui.press({ key: 'cleanup' })
    await ui.unmount()
  }
  expect(ran).toEqual(SURFACES.map(() => 'workflow:cleanup'))
})

test('Help opens the command list in the row, and closes it', async ($, on) => {
  holdRow(on, { pulls: [], left: '1 server' })
  on('session.id', () => ({ value: 'session-1' }))
  on('process.run', (_, e) => ({ value: { exitCode: 0, stdout: `ran ${e.argv.at(-1)}`, stderr: '' } }))
  for (const isOpen of [true, false]) {
    const ui = await $.ui.mount({ ...BAND, surface: 'vscode' })
    await ui.press({ key: 'help' })
    await ui.unmount()
    const after = await $.ui.mount({ ...BAND, surface: 'vscode' })
    expect(Boolean(await after.find({ type: 'Text', text: /help\.mjs/ }))).toBe(isOpen)
    await after.unmount()
  }
})

test('draws nothing once every pull request is over and nothing is left', async ($, on) => {
  holdRow(on, { pulls: [pull(1, 'merged')], left: '' })
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  const ui = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect((await ui.find({ type: 'Text' }))?.text).toBe('engine')
  await ui.unmount()
})
