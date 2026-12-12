// node --test workflow/lib/comment-lint.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { commentBlocks, DEFAULT_CAPS, longBlocks } from './comment-lint.mjs'
import { loadLoopConfig } from './config.mjs'

const root = fileURLToPath(new URL('../..', import.meta.url))
const loop = loadLoopConfig(`${root}/loop-config.json`)

// The real ranges come from the target repo's typescript, which this repo does
// not install. These fixtures hold no string or regex with a slash in it, so a
// pattern finds the same comments the parser would.
const blocks = (src) =>
  commentBlocks(
    src,
    [...src.matchAll(/\/\/.*|\/\*[\s\S]*?\*\//g)].map((m) => ({ pos: m.index, end: m.index + m[0].length })),
  )
const run = (n, indent = '') => Array.from({ length: n }, (_, i) => `${indent}// line ${i + 1}`).join('\n')

test('the fallback caps equal loop-config.json', () => {
  const { block, doc } = loop.review.commentLines
  assert.deepEqual(DEFAULT_CAPS, { block, doc })
})

// The copies of this rule in the product repos cannot read loop-config.json,
// so the canonical text states the numbers, and this holds the two together.
test('the canonical rule states the caps', () => {
  const rule = readFileSync(`${root}/docs/code-comments.md`, 'utf8')
  const { block, doc } = loop.review.commentLines
  assert.match(rule, new RegExp(`at most ${block} lines, or ${doc} `))
})

test('a run of // lines is one block, and code between two comments splits them', () => {
  const src = `const a = 1\n${run(3, '  ')}\nconst b = 2 // trailing\nconst c = 3 // another\n`
  assert.deepEqual(
    blocks(src).map((b) => [b.line, b.lines]),
    [[2, 3], [5, 1], [6, 1]],
  )
  // A comment after code belongs to its line: it does not open the run below it.
  assert.deepEqual(
    blocks(`call() // trailing\n${run(4)}\nnext()\n`).map((b) => [b.line, b.lines]),
    [[1, 1], [2, 4]],
  )
})

test('only lines of prose count: no bare delimiter, and no JSDoc tag', () => {
  const [doc] = blocks('const a = 1\n/**\n * One.\n *\n * Two.\n */\nfunction f() {}\n')
  assert.equal(doc.lines, 2)
  const [typedef] = blocks('const a = 1\n/**\n * @typedef {object} Row\n * @property {string} id\n * @property {string} name\n */\n')
  assert.equal(typedef.lines, 0)
  const [spaced] = blocks('const a = 1\n// One.\n//\n// Two.\nconst b = 2\n')
  assert.equal(spaced.lines, 2)
})

test('the head of the file and the doc of an export take the longer cap', () => {
  const src = `#!/usr/bin/env node\n${run(6)}\nimport x from 'x'\n\n${run(6)}\nexport const a = 1\n\n${run(6)}\nconst b = 2\n`
  assert.deepEqual(
    blocks(src).map((b) => b.doc),
    [true, true, false],
  )
  const caps = { block: 4, doc: 8 }
  assert.deepEqual(
    longBlocks([], blocks(src), caps).map((f) => [f.line, f.id]),
    [[18, 'long-block']],
  )
  // A doc sits directly above a declaration: not a blank line away, and not above a re-export list.
  assert.deepEqual(
    blocks(`const a = 1\n${run(2)}\n\nexport const b = 2\n${run(2)}\nexport { a }\n${run(2)}\nexport default {}\n`).map((b) => b.doc),
    [false, false, true],
  )
})

test('a block already on the base is not reported, and an edited one is', () => {
  const base = blocks(`const a = 1\n${run(6)}\nconst b = 2\n`)
  assert.deepEqual(longBlocks(base, base), [])
  const edited = blocks(`const a = 1\n${run(6)}\n// and one more\nconst b = 2\n`)
  const [found] = longBlocks(base, edited)
  assert.equal(found.line, 2)
  assert.equal(found.excerpt, '// line 1')
  assert.match(found.say, /runs 7 lines, over the cap of 4 — keep the why, and cut/)
  // The cap still applies to a block the rule protects, and the finding says what must stay.
  const [marked] = longBlocks([], blocks(`const a = 1\n${run(5)}\n// see #812\nconst b = 2\n`))
  assert.match(marked.say, /keep the why and its protected line/)
})

test('a block at its cap passes, and one holding frozen text is left alone', () => {
  assert.deepEqual(longBlocks([], blocks(`const a = 1\n${run(4)}\nconst b = 2\n`)), [])
  const licence = `const a = 1\n/*\n * Copyright 2026\n${Array.from({ length: 9 }, (_, i) => ` * term ${i}`).join('\n')}\n */\nconst b = 2\n`
  assert.deepEqual(longBlocks([], blocks(licence)), [])
})
