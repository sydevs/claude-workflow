#!/usr/bin/env node
/**
 * The commands a person can type, from the skills' own frontmatter, so the
 * list cannot drift from the skills. `/workflow-help` prints it. `--json` gives
 * the ones the row offers a new session. No model call.
 */

import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILLS = join(dirname(fileURLToPath(import.meta.url)), '..', 'skills')

/** A single-line frontmatter value, unquoted, or null. */
export const field = (text, key) =>
  text.split(/^---$/m)[1]?.match(new RegExp(`^${key}:[ \\t]*(.+)$`, 'm'))?.[1].trim().replace(/^(['"])(.*)\1$/, '$2').replaceAll("''", "'") ?? null

export const STARTERS = ['start-change', 'start-feature', 'continue-pr']
// The order a change meets them. A command missing here is listed last.
export const ORDER = [...STARTERS, 'finalize-pr', 'land-prs', 'cleanup', 'file-ticket', 'groom-roadmap']
// The row offers a new session the starters, and a place to write an idea down, in ORDER's order.
export const OFFERED = [...STARTERS, 'file-ticket']
const place = ({ name }) => (ORDER.includes(name) ? ORDER.indexOf(name) : ORDER.length)

/** Each skill not hidden from the menu: its name and its description's first sentence. */
export function commands() {
  return readdirSync(SKILLS, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => readFileSync(join(SKILLS, d.name, 'SKILL.md'), 'utf8'))
    .filter((text) => field(text, 'user-invocable') !== 'false')
    .map((text) => ({
      name: field(text, 'name'),
      does: field(text, 'description')?.match(/^.*?[.](?=\s|$)/)?.[0] ?? field(text, 'description'),
    }))
    .sort((a, b) => place(a) - place(b))
}

export const offered = () => commands().filter((c) => OFFERED.includes(c.name))

export const render = (list) => list.map((c) => `/workflow:${c.name} — ${c.does}`).join('\n')

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(process.argv.includes('--json') ? JSON.stringify(offered()) : render(commands()))
}
