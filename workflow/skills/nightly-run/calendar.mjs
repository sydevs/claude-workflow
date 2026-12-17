#!/usr/bin/env node

/**
 * Tonight's audit: which skill, and for `nightly-audit-code`, which family and angle.
 *
 * `auditCalendar` maps a UTC weekday to a skill, or to a list of skills that
 * take turns, one per run of that weekday. `monthly.<weekday>.<n>`, when
 * present, overrides the nth such weekday of the month. `auditAngles` gives
 * `nightly-audit-code` one rotation per day it runs, so a week always mixes risk,
 * experience and hygiene.
 *
 * A rotation advances once per run of its own day, counted from
 * `auditCalendar.rotationEpoch`. An overridden day is not a run, so an
 * override never skips an angle. Counting dates rather than reading
 * the journal means a missed night does not break the rotation.
 *
 * `auditCalendar.chores.<weekday>` names the weekly chores that run before
 * that night's audit, whatever it is, so a chore takes no audit's night.
 *
 * Usage:  node calendar.mjs [--date YYYY-MM-DD] [--config path]
 * stdout: { date, day, skill, override, chores, family?, angle?, index?, of? }
 * Pure: it never fetches.
 */

import { loadLoopConfig, flag } from '../../lib/config.mjs'

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const DAY_MS = 86_400_000

const isoDay = (d) => d.toISOString().slice(0, 10)
const nthOfMonth = (d) => String(Math.ceil(d.getUTCDate() / 7))

function overrideFor(cal, d) {
  return cal.monthly?.[DAYS[d.getUTCDay()]]?.[nthOfMonth(d)] ?? null
}

/** Runs of this weekday before `d`, from the epoch. An overridden day is not a run. */
function runsBefore(cal, day, d) {
  let runs = 0
  const epoch = Date.parse(`${cal.rotationEpoch || '2026-01-01'}T00:00:00Z`)
  for (let t = epoch; t < d.getTime(); t += DAY_MS) {
    const past = new Date(t)
    if (DAYS[past.getUTCDay()] === day && !overrideFor(cal, past)) runs += 1
  }
  return runs
}

export function tonight(config, date = new Date()) {
  const cal = config.auditCalendar || {}
  const d = new Date(`${isoDay(date)}T00:00:00Z`)
  const day = DAYS[d.getUTCDay()]
  const override = overrideFor(cal, d)
  // A list takes turns: Mondays alternate audit-deps and nightly-audit-contracts.
  const slot = cal[day] ?? null
  const skill = override ?? (Array.isArray(slot) ? slot[runsBefore(cal, day, d) % slot.length] ?? null : slot)
  const out = { date: isoDay(d), day, skill, override: Boolean(override), chores: cal.chores?.[day] || [] }
  const rotation = config.auditAngles?.[day]
  if (skill !== 'nightly-audit-code' || override || !rotation?.angles?.length) return out

  const index = runsBefore(cal, day, d) % rotation.angles.length
  return { ...out, family: rotation.family, angle: rotation.angles[index], index, of: rotation.angles.length }
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())
if (isMain) {
  const argv = process.argv.slice(2)
  const when = flag(argv, 'date')
  const date = when ? new Date(`${when}T00:00:00Z`) : new Date()
  if (Number.isNaN(date.getTime())) {
    console.error(`calendar: --date "${when}" is not YYYY-MM-DD`)
    process.exit(1)
  }
  console.log(JSON.stringify(tonight(loadLoopConfig(flag(argv, 'config')), date), null, 2))
}
