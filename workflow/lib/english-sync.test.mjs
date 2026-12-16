import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { applyChanges, englishChanges } from '../skills/nightly-sync-english/english.mjs'

// The weekly English sync moves an editor's English override into the
// declaring schema's default. (why: docs/why.md#english-flows-back-to-the-repo-that-declares-it)
const schema = {
  type: 'object',
  properties: {
    common: {
      type: 'object',
      properties: {
        chrome: {
          type: 'object',
          properties: {
            back: { type: 'string', description: 'Back', default: 'Back' },
            close: { type: 'string', default: 'Close' },
            shown: { type: 'string', plural: true, default: { one: '%{count} class', other: '%{count} classes' } },
          },
        },
      },
    },
    path: { type: 'object', properties: { intro: { type: 'richText', default: 'Hello **there**' } } },
  },
}

test('an override that differs from its default is a change; one equal to it, or blank, is not', () => {
  const stored = { id: 1, common: { chrome: { back: 'Go back', close: 'Close', shown_one: '' } } }
  const { changes, handWork } = englishChanges(schema, stored)
  assert.deepEqual(changes, [{ path: 'common.chrome.back', from: 'Back', to: 'Go back' }])
  assert.deepEqual(handWork, [])
})

test('a plural key takes the forms English declares, beside its untouched ones', () => {
  const stored = { common: { chrome: { shown_other: '%{count} meditation classes', shown_few: 'x', shown_many: 'y' } } }
  const [c] = englishChanges(schema, stored).changes
  assert.deepEqual(c.to, { one: '%{count} class', other: '%{count} meditation classes' }, 'few and many are not English forms')
  assert.equal(englishChanges(schema, { common: { chrome: { shown_one: '%{count} class' } } }).changes.length, 0, 'the same forms')
})

test('a richText override is handed to a person, never moved', () => {
  const lexical = { root: { children: [] } }
  const out = englishChanges(schema, { path: { intro: lexical } })
  assert.deepEqual(out.changes, [])
  assert.deepEqual(out.handWork, [{ path: 'path.intro', stored: lexical }])
})

test('applyChanges sets each default and leaves the input alone', () => {
  const changes = englishChanges(schema, { common: { chrome: { back: 'Go back' } } }).changes
  const next = applyChanges(schema, changes)
  assert.equal(next.properties.common.properties.chrome.properties.back.default, 'Go back')
  assert.equal(next.properties.common.properties.chrome.properties.back.description, 'Back')
  assert.equal(schema.properties.common.properties.chrome.properties.back.default, 'Back')
})

test('--write rewrites the schema in its own indentation, and only when something moved', () => {
  const dir = mkdtempSync(join(tmpdir(), 'english-sync-'))
  const file = join(dir, 'schema.json')
  const script = new URL('../skills/nightly-sync-english/english.mjs', import.meta.url).pathname
  const run = (stored) => JSON.parse(execFileSync('node', [script, '--schema', file, '--write'], { input: JSON.stringify(stored) }).toString())
  writeFileSync(file, `${JSON.stringify(schema, null, 4)}\n`)
  assert.deepEqual(run({}).changes, [])
  assert.equal(readFileSync(file, 'utf8'), `${JSON.stringify(schema, null, 4)}\n`)
  assert.equal(run({ common: { chrome: { close: 'Shut' } } }).changes.length, 1)
  const text = readFileSync(file, 'utf8')
  assert.match(text, /^\{\n {4}"type"/)
  assert.ok(text.endsWith('}\n'))
  assert.equal(JSON.parse(text).properties.common.properties.chrome.properties.close.default, 'Shut')
})
