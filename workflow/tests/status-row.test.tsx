import type { On } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import type { Place, Pull, Row } from '../types'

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

const pull = (number: number, says: string, turn: Pull['turn']): Pull => ({
  repository: 'sydevs/SahajCloud',
  number,
  url: `https://github.com/sydevs/SahajCloud/pull/${number}`,
  branch: `change-${number}`,
  head: `sha-${number}`,
  preview: `https://pr-${number}.example.com/`,
  says,
  turn,
})

const place = (branch: string, more: Partial<Place> = {}): Place => ({
  repository: 'sydevs/SahajCloud',
  branch,
  head: branch,
  isOurs: true,
  isHeld: false,
  isDirty: false,
  isUnpushed: false,
  local: 0,
  storybook: 0,
  ...more,
})

const ROW: Row = { pulls: [], places: [], servers: 1 }
const SURFACES = ['terminal', 'vscode', 'desktop'] as const

/** The engine's `$.state`, holding the row a test starts from. */
function holdRow(on: On, row: Row) {
  const held: Record<string, unknown> = { row: { value: row, shape: 'row-3' } }
  on('state.get', (_, e) => ({ value: { value: held[e.key], version: 1 } }))
  on('state.set', (_, e) => {
    held[e.key] = e.value
    return { value: { isSet: true, version: 1 } }
  })
}

test('shows each pull request and runs the plugin’s own skill from a button', async ($, on) => {
  holdRow(on, { ...ROW, pulls: [pull(2, 'ready to merge', 'you'), pull(1, 'merged', 'over')], places: [place('claude/new-map', { isUnpushed: true })] })
  const ran: string[] = []
  on('command.run', (_, e) => {
    ran.push(e.command)
    return { text: '' }
  })
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ type: 'Text', text: /ready to merge/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /not pushed/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^SahajCloud new-map$/ })).toBeDefined()
    for (const key of ['land-prs', 'finalize-pr', 'cleanup']) await ui.press({ key })
    await ui.unmount()
  }
  expect(ran).toEqual(SURFACES.flatMap(() => ['workflow:land-prs', 'workflow:finalize-pr', 'workflow:cleanup']))
})

test('a link shows only while its server runs, and no command is offered mid-turn', async ($, on) => {
  holdRow(on, { ...ROW, pulls: [pull(2, 'needs review', 'you')], places: [place('change-2', { local: 5174 })] })
  const ran: string[] = []
  on('process.run', (_, e) => {
    ran.push(e.argv.join(' '))
    return { value: { exitCode: 0, stdout: '', stderr: '' } }
  })
  const props = { ...BAND.props, isWorking: true }
  const vscode = await $.ui.mount({ ...BAND, props, surface: 'vscode' })
  expect(await vscode.find({ key: 'cleanup' })).toBeUndefined()
  for (const text of [/preview/, /local/]) expect(await vscode.find({ type: 'Link', text })).toBeDefined()
  expect(await vscode.find({ type: 'Link', text: /storybook/ })).toBeUndefined()
  await vscode.unmount()
  const terminal = await $.ui.mount({ ...BAND, props, surface: 'terminal' })
  await terminal.press({ key: 'http://localhost:5174' })
  expect(ran).toEqual(['open http://localhost:5174'])
  await terminal.unmount()
})

test('Help lists the commands, and a press puts one before the words already typed', async ($, on) => {
  holdRow(on, ROW)
  on('session.id', () => ({ value: 'session-1' }))
  on('process.run', () => ({ value: { exitCode: 0, stdout: '[{"name":"start-change","does":"Start."}]', stderr: '' } }))
  on('prompt.read', () => ({ value: { text: 'fix the map', cursor: 0 } }))
  const filled: string[] = []
  on('prompt.fill', (_, e) => {
    filled.push(e.text)
    return { isFilled: true, text: e.text, cursor: e.text.length }
  })
  const before = await $.ui.mount({ ...BAND, surface: 'vscode' })
  await before.press({ key: 'help' })
  await before.unmount()
  const opened = await $.ui.mount({ ...BAND, surface: 'vscode' })
  await opened.press({ key: 'pick-start-change' })
  await opened.unmount()
  expect(filled).toEqual(['/workflow:start-change fix the map'])
  const closed = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await closed.find({ key: 'pick-start-change' })).toBeUndefined()
  await closed.unmount()
})

test('draws nothing once every pull request is over and nothing is left', async ($, on) => {
  holdRow(on, { ...ROW, servers: 0, pulls: [pull(1, 'merged', 'over')] })
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  const ui = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect((await ui.find({ type: 'Text' }))?.text).toBe('engine')
  await ui.unmount()
})
