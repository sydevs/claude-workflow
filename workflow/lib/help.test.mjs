// node --test workflow/lib/help.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { commands, render } from './help.mjs'

test('every command a person can type has a short description', () => {
  const list = commands()
  assert.ok(list.length > 0)
  // The / menu and the Help list show one line each.
  for (const c of list) assert.ok(c.name && c.does.length <= 140, `${c.name}: ${c.does?.length} characters`)
  assert.match(render(list), /^\/workflow:\S+ — /)
})
