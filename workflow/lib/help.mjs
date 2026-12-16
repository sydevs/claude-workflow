#!/usr/bin/env node
/**
 * The commands a person can type, from the skills' own frontmatter, so the
 * list cannot drift from the skills. Printed by the status row's Help button
 * and `/workflow-help`, with no model call.
 */

import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILLS = join(dirname(fileURLToPath(import.meta.url)), '..', 'skills')

/** A single-line frontmatter value, unquoted, or null. */
const field = (text, key) =>
  text.split(/^---$/m)[1]?.match(new RegExp(`^${key}:[ \\t]*(.+)$`, 'm'))?.[1].trim().replace(/^(['"])(.*)\1$/, '$2').replaceAll("''", "'") ?? null

/** Each skill not hidden from the menu: its name and its description's first sentence. */
export function commands(dir = SKILLS) {
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => readFileSync(join(dir, d.name, 'SKILL.md'), 'utf8'))
    .filter((text) => field(text, 'user-invocable') !== 'false')
    .map((text) => ({
      name: field(text, 'name'),
      does: field(text, 'description')?.match(/^.*?[.](?=\s|$)/)?.[0] ?? field(text, 'description'),
    }))
}

export const render = (list) => list.map((c) => `/workflow:${c.name} — ${c.does}`).join('\n')

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(render(commands()))
