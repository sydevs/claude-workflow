#!/usr/bin/env node

/**
 * Which English overrides an editor saved in SahajCloud differ from the
 * declaring schema's `default`, and the schema with them moved in.
 *
 * stdin is the global read as `?locale=en&merge=false`: the published English
 * overrides alone, nested as the schema declares them, a plural key's forms
 * stored as `<key>_<category>`. A plural key takes only the forms its English
 * declares, with `one` and `other`. A richText override is Lexical, which this
 * script cannot write as the schema's Markdown: it is listed for a person to
 * convert, never moved.
 *
 * Usage:  node english.mjs --schema <path> [--write] < overrides.json
 * stdout: { changes: [{ path, from, to }], handWork: [{ path, stored }] }
 * --write rewrites the schema in place, in its own indentation.
 * Pure but for the schema file: it never fetches.
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { isDeepStrictEqual as same } from 'node:util'
import { flag } from '../../lib/config.mjs'

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const filled = (v) => typeof v === 'string' && v.trim() !== ''
const FORMS = ['zero', 'one', 'two', 'few', 'many', 'other']

/** Every leaf of a schema as `[path, node]`, in declaration order. */
function* leaves(node, path = []) {
  for (const [key, child] of Object.entries(node?.properties || {})) {
    if (!isObj(child)) continue
    if (child.type === 'object') yield* leaves(child, [...path, key])
    else yield [[...path, key], child]
  }
}

const at = (doc, path) => path.reduce((o, k) => (isObj(o) ? o[k] : undefined), doc)

/** The English a leaf's override would make its `default`, or undefined when it makes none. */
function overrideFor(node, stored, path) {
  const parent = at(stored, path.slice(0, -1))
  const key = path[path.length - 1]
  if (!isObj(parent)) return undefined
  if (node.plural) {
    const declared = isObj(node.default) ? node.default : {}
    const wanted = FORMS.filter((f) => f === 'one' || f === 'other' || Object.hasOwn(declared, f))
    const forms = Object.fromEntries(wanted.filter((f) => filled(parent[`${key}_${f}`])).map((f) => [f, parent[`${key}_${f}`]]))
    if (!Object.keys(forms).length) return undefined
    const next = { ...declared, ...forms }
    return same(next, node.default) ? undefined : next
  }
  const value = parent[key]
  return filled(value) && value !== node.default ? value : undefined
}

export function englishChanges(schema, stored) {
  const changes = []
  const handWork = []
  for (const [path, node] of leaves(schema)) {
    const dotted = path.join('.')
    if (node.type === 'richText') {
      const v = at(stored, path)
      if (isObj(v)) handWork.push({ path: dotted, stored: v })
      continue
    }
    const to = overrideFor(node, stored, path)
    if (to !== undefined) changes.push({ path: dotted, from: node.default ?? null, to })
  }
  return { changes, handWork }
}

/** The schema with each change's `to` as its `default`. Pure: the input is not touched. */
export function applyChanges(schema, changes) {
  const next = structuredClone(schema)
  for (const { path, to } of changes) {
    const node = path.split('.').reduce((n, k) => n.properties[k], next)
    node.default = to
  }
  return next
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())
if (isMain) {
  const argv = process.argv.slice(2)
  const file = flag(argv, 'schema')
  if (!file) {
    console.error('english: --schema <path> is required')
    process.exit(1)
  }
  const text = readFileSync(file, 'utf8')
  const schema = JSON.parse(text)
  const stored = JSON.parse(readFileSync(0, 'utf8'))
  const { changes, handWork } = englishChanges(schema, stored)
  if (argv.includes('--write') && changes.length) {
    const indent = /^\{\n(\s+)"/.exec(text)?.[1] ?? '  '
    writeFileSync(file, `${JSON.stringify(applyChanges(schema, changes), null, indent)}${text.endsWith('\n') ? '\n' : ''}`)
  }
  console.log(JSON.stringify({ changes, handWork }, null, 2))
}
