// node --test workflow/lib/help.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { OFFERED, ORDER, commands, offered, render } from './help.mjs'
import { statusOf } from './pr-status.mjs'

test('every command a person can type has a short description', () => {
  const list = commands()
  assert.ok(list.length > 0)
  // The / menu and the status row show one line each.
  for (const c of list) assert.ok(c.name && c.does.length <= 140, `${c.name}: ${c.does?.length} characters`)
  assert.match(render(list), /^\/workflow:\S+ — /)
})

test('a list that names a command names a real one', () => {
  const names = commands().map((c) => c.name)
  const place = { repository: 'o/r', branch: 'b', head: 'h', isOurs: true, local: 0, storybook: 0 }
  const { actions } = statusOf({ pulls: [], places: [{ ...place, isDirty: true }], servers: 1 })
  assert.equal(actions.length, 2)
  for (const name of [...ORDER, ...OFFERED, ...actions.map((a) => a.skill)]) assert.ok(names.includes(name), name)
})

test('a new session is offered the starters, then file-ticket', () => {
  assert.deepEqual(offered().map((c) => c.name), ['start-change', 'start-feature', 'continue-pr', 'file-ticket'])
})

test('a prefix says who starts a skill, and hides it from the menu', () => {
  const skills = new URL('../skills/', import.meta.url)
  // Read by the cloud routines' prompts until those name the new paths.
  const pointers = ['start-run', 'run-audit']
  for (const { name } of readdirSync(skills, { withFileTypes: true }).filter((d) => d.isDirectory() && !pointers.includes(d.name))) {
    const isHidden = /^user-invocable: false$/m.test(readFileSync(new URL(`${name}/SKILL.md`, skills), 'utf8'))
    assert.equal(isHidden, /^(loop|nightly|shared)-/.test(name), name)
  }
})

test('no skill sends a session to one that nothing can invoke', () => {
  const root = fileURLToPath(new URL('../skills/', import.meta.url))
  const both = /^disable-model-invocation: true$[\s\S]*^user-invocable: false$/m
  const closed = readdirSync(root).filter((name) => {
    const file = join(root, name, 'SKILL.md')
    return existsSync(file) && both.test(readFileSync(file, 'utf8').split('\n---')[0])
  })
  assert.ok(closed.includes('loop-write-ticket'))
  // Read by path instead, as workflow/skills/AGENTS.md says.
  const call = new RegExp(`/workflow:(${closed.join('|')})\\b`, 'g')
  for (const file of readdirSync(root, { recursive: true }).filter((f) => f.endsWith('.md'))) {
    assert.deepEqual(readFileSync(join(root, file), 'utf8').match(call) ?? [], [], file)
  }
})
