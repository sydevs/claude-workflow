import type { On } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import type { Command, Line, Status } from 'workflow'

const BAND = {
  plugin: 'sydevs-status',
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

const line = (number: number, says: string, more: Partial<Line> = {}): Line => ({
  repo: 'SahajAtlasWordpress',
  number,
  branch: 'local-session-names',
  says,
  isYours: true,
  isReady: false,
  url: number ? `https://github.com/sydevs/SahajAtlasWordpress/pull/${number}` : '',
  preview: '',
  local: '',
  storybook: '',
  ...more,
})

const CLEAN_UP = { skill: 'cleanup', label: 'Clean up (1)', isNext: true }
const NONE: Status = { lines: [], merged: [], actions: [] }
const SURFACES = ['terminal', 'vscode', 'desktop'] as const

/** The engine's `$.state`, holding what the `workflow` plugin would have written. */
function holdStatus(on: On, status: Status, starters: Command[] = []) {
  const held: Record<string, unknown> = {
    status: { value: status, shape: 'status-1' },
    starters,
  }
  on('state.get', (_, e) => ({ value: { value: held[e.key], version: 1 } }))
  on('state.set', (_, e) => {
    held[e.key] = e.value
    return { value: { isSet: true, version: 1 } }
  })
}

test('shows each line and what merged, and runs the workflow’s skill from a button', async ($, on) => {
  const merged = [1, 2].map(n => ({ name: `SahajCloud#${n}`, url: `https://github.com/sydevs/SahajCloud/pull/${n}` }))
  holdStatus(on, { lines: [line(3, 'needs approval'), line(0, 'not pushed')], merged, actions: [CLEAN_UP] })
  const ran: string[] = []
  on('command.run', (_, e) => {
    ran.push(e.command)
    return { text: '' }
  })
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...BAND, surface })
    for (const text of [/needs approval/, /^SahajAtlasWordpress local-session-names$/, /^Merged: $/]) expect(await ui.find({ type: 'Text', text })).toBeDefined()
    await ui.press({ key: 'cleanup' })
    await ui.unmount()
  }
  expect(ran).toEqual(SURFACES.map(() => 'workflow:cleanup'))
})

test('shows every line, however many: the band scrolls', async ($, on) => {
  const numbers = Array.from({ length: 9 }, (_, i) => i + 1)
  holdStatus(on, { ...NONE, lines: numbers.map(n => line(n, 'needs approval')) })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  for (const n of numbers) expect(await ui.find({ key: `https://github.com/sydevs/SahajAtlasWordpress/pull/${n}` })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /more$/ })).toBeUndefined()
  await ui.unmount()
})

test('a link shows only for what runs, and no command is offered mid-turn', async ($, on) => {
  holdStatus(on, { ...NONE, lines: [line(2, 'needs approval', { preview: 'https://p.example/', local: 'http://localhost:5174' })], actions: [CLEAN_UP] })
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

test('a narrow column cuts the name and keeps the number and every link', async ($, on) => {
  const links = { preview: 'https://p.example/', local: 'http://localhost:5174', storybook: 'http://localhost:61100' }
  holdStatus(on, { ...NONE, lines: [line(104, 'needs approval', links), line(0, 'not pushed')] })
  const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, bodyColumns: 50 }, surface: 'vscode' })
  for (const text of [/^SahajAtla…#104$/, /^storybook$/]) expect(await ui.find({ type: 'Link', text })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^SahajAtlasWordpress local-sessio…$/ })).toBeDefined()
  await ui.unmount()
})

test('the links of one kind share a column', async ($, on) => {
  const [preview, local] = ['https://p.example/', 'http://localhost:5174']
  holdStatus(on, { ...NONE, lines: [line(1, 'needs approval', { repo: 'A', preview, local }), line(2, 'not pushed', { local }), line(0, 'not pushed')] })
  const ui = await $.ui.mount({ ...BAND, surface: 'vscode' })
  const widths = (await ui.findAll({ type: 'Box' })).map(b => b.props.width).filter(w => w !== undefined)
  // Status, name, preview, local: the second line keeps a place for the preview it has not got.
  expect(widths).toEqual([16, 21, 7, 5, 16, 21, 7, 5, 16])
  await ui.unmount()
})

test('a new session is offered the commands that start work, and a press puts one before the words already typed', async ($, on) => {
  holdStatus(on, NONE, ['start-change', 'continue-pr'].map(name => ({ name, does: 'Start.' })))
  let text = 'fix the map'
  on('prompt.read', () => ({ value: { text, cursor: 0 } }))
  on('prompt.fill', (_, e) => {
    text = e.text
    return { isFilled: true, text, cursor: text.length }
  })
  const ui = await $.ui.mount({ ...BAND, surface: 'vscode' })
  await ui.press({ key: 'pick-start-change' })
  expect(text).toBe('/workflow:start-change fix the map')
  await ui.press({ key: 'pick-continue-pr' })
  expect(text).toBe('/workflow:continue-pr fix the map')
  await ui.unmount()
})

test('draws nothing once every pull request is over and nothing is left', async ($, on) => {
  holdStatus(on, { ...NONE, merged: [{ name: 'SahajCloud#1', url: 'https://github.com/sydevs/SahajCloud/pull/1' }] })
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  const ui = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect((await ui.find({ type: 'Text' }))?.text).toBe('engine')
  await ui.unmount()
})
