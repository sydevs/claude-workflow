// node --test workflow/lib/budget.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { check, fit, DEFAULT_BUDGETS, DEFAULT_MARKER, DEFAULT_MARKER_REQUIRED, DEFAULT_UNCOUNTED, VERDICTS } from './budget.mjs'
import { VERDICTS as PREVIEW_VERDICTS } from './preview-host.mjs'
import { VERDICTS as PIECES_VERDICTS } from './new-pieces.mjs'
import { VERDICTS as SCOPE_VERDICTS } from './review-scope.mjs'
import { loadLoopConfig } from './config.mjs'
import { fileURLToPath } from 'node:url'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

const root = fileURLToPath(new URL('../..', import.meta.url))
const config = join(root, 'loop-config.json')
const cli = join(root, 'workflow', 'lib', 'budget.mjs')
const loop = loadLoopConfig(config)

// `cwd` is pinned to this checkout because `loadLoopConfig()` resolves from it
// first, and an ancestor checkout's config is not the one under test.
function run(args, text) {
  return spawnSync(process.execPath, [cli, ...args], { input: text, encoding: 'utf8', cwd: root })
}

// Frozen fixtures, not a copy of the config. The `fit()` tests below size
// their input against these exact numbers to reproduce a real incident, so a
// retune must not slide them. `reviewBody` is absent on purpose.
const budgets = { comment: 1200, reviewReply: 600, journalEntry: 1500 }

/**
 * A journal comment in `shared-finish-run`'s shape: Did leads with the PR the
 * run pushed. `didPad` grows each Did line, so one cut can cover the overage.
 */
function entry(padding = '', didPad = '') {
  return [
    '📦 **implement** · [sydevs/SahajCloud#725](url) · `13:30`–`14:35`',
    '',
    '### ⚠️ Failed',
    '- none',
    '',
    '### 🧭 Friction',
    `- a rule misfired${padding}`,
    '',
    '### 📄 Did',
    `- 📦 [sydevs/SahajCloud#801](https://github.com/sydevs/SahajCloud/pull/801) — pushed \`fad29fc\`, draft${didPad}`,
    `- a second line${didPad}`,
    `- the least important line${didPad}`,
  ].join('\n')
}

// Sized into the band `--fit` used to eat: under the 1500 budget, over the
// 1300 its headroom aimed at. A 1,355-character entry lost its whole Did
// section here and was told it had 532 characters to spare.
test('an entry inside its budget is returned untouched', () => {
  const text = entry('z'.repeat(1100))
  assert.ok(text.length > budgets.journalEntry - 200)
  assert.ok(text.length <= budgets.journalEntry)
  const f = fit(text, 'journalEntry', budgets)
  assert.equal(f.dropped, 0)
  assert.equal(f.text, text)
  assert.equal(f.verdict, 'OK')
})

test('a cut takes the LAST Did line, and keeps the PR the run pushed', () => {
  const text = entry('', 'y'.repeat(500))
  assert.ok(text.length > budgets.journalEntry)
  const f = fit(text, 'journalEntry', budgets)
  assert.ok(f.dropped > 0)
  assert.ok(f.text.includes('SahajCloud/pull/801'))
  assert.ok(!f.text.includes('the least important line'))
})

// The 200-character headroom `--fit` used to target cut past the budget. One
// line takes this entry to 1,433 — inside the 1,500 budget, outside the 1,300
// the headroom aimed at — so a second line went with it.
test('a cut stops at the budget, not below it', () => {
  const text = entry('x'.repeat(900), 'z'.repeat(140))
  assert.ok(text.length > budgets.journalEntry)
  const f = fit(text, 'journalEntry', budgets)
  assert.equal(f.dropped, 1)
  assert.ok(f.chars > budgets.journalEntry - 200)
  assert.ok(f.text.includes('a second line'))
})

test('a failure is never cut, whatever the overage', () => {
  const f = fit(entry('x'.repeat(4000)), 'journalEntry', budgets)
  assert.ok(f.text.includes('### ⚠️ Failed'))
  assert.ok(f.text.includes('- none'))
})

// nightly-improve-loop's weekly usage report, written into the journal entry when no
// reflection PR opens. Cutting from the end of Did took it first.
const USAGE = [
  '### 📊 Usage',
  '- SahajCloud 41 · WeMeditateWeb 22 · SahajAtlasWeb 9',
  '- 3.1 sessions per merged PR',
  '- SahajCloud#879 ×5 (fix-ci, address-review)',
]

test('a 📊 Usage section is never cut, wherever it sits', () => {
  const after = `${entry('', 'y'.repeat(500))}\n\n${USAGE.join('\n')}`
  // Nested under Did, as a run told to put it "under 📄 Did" writes it.
  const nested = `${entry('', 'y'.repeat(500))}\n${USAGE.map((l) => l.replace(/^### /, '#### ')).join('\n')}`
  for (const text of [after, nested]) {
    assert.ok(text.length > budgets.journalEntry)
    const f = fit(text, 'journalEntry', budgets)
    assert.equal(f.verdict, 'OK', f.reason)
    assert.ok(f.dropped > 0, 'Did still pays for the cut')
    for (const l of USAGE.slice(1)) assert.ok(f.text.includes(l), `kept: ${l}`)
    assert.ok(f.text.includes('SahajCloud/pull/801'), 'and the PR line is still the last Did line to go')
  }
})

test('an entry whose usage report alone is over budget is OVER, with the report whole', () => {
  const long = [...USAGE, ...Array.from({ length: 30 }, (_, i) => `- item ${i} ${'u'.repeat(40)}`)]
  const f = fit(`${entry('', 'y'.repeat(20))}\n\n${long.join('\n')}`, 'journalEntry', budgets)
  assert.equal(f.verdict, 'OVER')
  assert.ok(!f.text.includes('### 📄 Did'), 'everything cuttable went first')
  for (const l of long) assert.ok(f.text.includes(l))
  assert.equal(f.chars, f.text.length, 'and every character of it is counted')
})

test('check still reports over and under on the whole artefact', () => {
  const noMarker = { markerRequired: [] }
  assert.equal(check('x'.repeat(1201), 'comment', budgets, noMarker).verdict, 'OVER')
  assert.equal(check('x'.repeat(1200), 'comment', budgets, noMarker).verdict, 'OK')
})

// A result that cut nothing answers the same question as one that cut: an
// early return without `written` left a caller unable to ask either.
test('an unbudgeted kind is reported, not cut', () => {
  const f = fit(entry(), 'review', budgets)
  assert.equal(f.verdict, 'UNBUDGETED')
  assert.equal(f.dropped, 0)
  assert.equal(f.written, entry().length)
})

// fit() answered OK on an unmarked comment while check() answered
// MISSING_MARKER on the same text, so a run that only fits could post unmarked.
test('fit answers MISSING_MARKER on a kind that requires one, and cuts nothing', () => {
  const opts = { markerRequired: ['comment'], marker: '<sub>marker</sub>' }
  const f = fit(entry('z'.repeat(4000)), 'comment', budgets, opts)
  assert.equal(f.verdict, 'MISSING_MARKER')
  assert.equal(f.dropped, 0)
  assert.equal(f.text, entry('z'.repeat(4000)), 'the text comes back untouched')
  assert.equal(f.written, entry('z'.repeat(4000)).length)
})

test('fit cuts once the marker is there', () => {
  const opts = { markerRequired: ['comment'], marker: '<sub>marker</sub>' }
  const f = fit(`${entry('z'.repeat(4000))}\n<sub>marker</sub>`, 'comment', budgets, opts)
  assert.ok(f.dropped > 0)
  assert.ok(f.text.includes('<sub>marker</sub>'), 'and never cuts the marker itself')
})

// journalEntry is outside markerRequired, so shared-finish-run's own call is unchanged.
test('fit leaves a journal entry alone, marker or not', () => {
  assert.equal(fit(entry(), 'journalEntry', budgets).verdict, 'OK')
})

// `budget.mjs`'s own doc comment requires the fallback to equal the config,
// and the CLI reports which path it took — so a drift makes two runs of the
// same command disagree about the limit. Checked here instead of by hand.
//
// The path is explicit because `loadLoopConfig()` resolves from the cwd first.
// Run from an ancestor checkout, it read that checkout's config and failed on
// a drift that was not in the branch under test.
test('the fallback budgets equal loop-config.json', () => {
  assert.deepEqual(DEFAULT_BUDGETS, loop.writing.budgets)
})

// `check()` returns UNBUDGETED for a kind no config names. The CLI exited 0 on
// it until #155, so a typo'd or unnamed `--kind` read as a pass, and a review
// body went three weeks measured against the wrong budget behind that silence.
// Every kind a skill actually names still has to be a key.
test('every --kind a skill names is budgeted', () => {
  const skills = join(root, 'workflow', 'skills')
  const named = new Set()
  for (const file of readdirSync(skills, { recursive: true })) {
    if (!String(file).endsWith('SKILL.md')) continue
    const text = readFileSync(join(skills, String(file)), 'utf8')
    for (const m of text.matchAll(/--kind\s+([A-Za-z][\w-]*)/g)) named.add(m[1])
  }
  const budgets = loop.writing.budgets
  assert.ok(named.size > 0, 'no skill names a --kind, so this test checks nothing')
  assert.deepEqual([...named].filter((kind) => !(kind in budgets)), [])
})

// The CLI exited 0 on UNBUDGETED until #155, so a typo'd or missing `--kind`
// read as a pass. Every verdict but OK exits 1, and the word says which.
test('the CLI fails an unbudgeted kind, and names it', () => {
  const r = run(['--kind', 'nosuchkind'], 'x')
  assert.notEqual(r.status, 0)
  assert.match(r.stdout, /UNBUDGETED/)
  assert.match(r.stdout, /nosuchkind/)
})

// An absent `--kind` used to read `process.argv[0]` and report the node binary
// as the kind. It is an empty kind now, reported on the usual stream.
test('the CLI reports an absent --kind as unbudgeted, not as the node binary', () => {
  const r = run([], 'x')
  assert.notEqual(r.status, 0)
  assert.match(r.stdout, /UNBUDGETED/)
  assert.ok(!r.stdout.includes(process.execPath))
})

test('the CLI passes a kind inside its budget', () => {
  const r = run(['--kind', 'journalEntry'], 'x')
  assert.equal(r.status, 0)
  assert.match(r.stdout, /^OK/)
})

// `--fit` writes the verdict to stderr, because shared-finish-run redirects
// stdout to the fitted file.
test('the --fit CLI reports its verdict on stderr, and fails', () => {
  const r = run(['--fit', '--kind', 'nosuchkind'], 'x')
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /UNBUDGETED/)
  assert.equal(r.stdout, 'x')
})

// One round trip for the marker, to prove the CLI passes the config's
// `markerRequired` and marker into `check()` at all.
test('the CLI fails a marker-required kind with no marker', () => {
  const r = run(['--kind', 'comment'], 'x')
  assert.notEqual(r.status, 0)
  assert.match(r.stdout, /MISSING_MARKER/)
})

// Frozen, like the budgets above. The drift test below is what ties these
// fixtures to the config, so no live value is threaded through a unit test.
// FOOTER carries the blank line the server writes before `---`, as a real
// artefact does: `budget.mjs` counts the separator as the server's too.
const markerRequired = ['comment']
const marker = '<sub>marker</sub>'
const FOOTER = '\n\n---\n_Generated by [Claude Code](https://claude.ai/code)_'
const withFooter = { markerRequired, marker, uncounted: [FOOTER] }

test('a marker-required kind fails without the marker', () => {
  assert.equal(check('x', 'comment', budgets, { markerRequired, marker }).verdict, 'MISSING_MARKER')
})

test('a marker-required kind passes with the marker', () => {
  assert.equal(check(`x${marker}`, 'comment', budgets, { markerRequired, marker }).verdict, 'OK')
})

// The harness attribution footer follows the marker in a real loop comment,
// so the check is presence, not position.
test('a marker followed by the attribution footer still passes', () => {
  const body = `x${marker}${FOOTER}`
  assert.equal(check(body, 'comment', budgets, { markerRequired, marker }).verdict, 'OK')
})

test('a kind outside markerRequired passes without a marker', () => {
  assert.equal(check('x', 'journalEntry', budgets, { markerRequired, marker }).verdict, 'OK')
})

// MISSING_MARKER comes first: an artefact missing it is incomplete, not long.
test('a missing marker is reported before an overage', () => {
  const over = 'x'.repeat(budgets.comment + 1)
  assert.equal(check(over, 'comment', budgets, { markerRequired, marker }).verdict, 'MISSING_MARKER')
})

// Same contract as DEFAULT_BUDGETS: the fallback must equal the config, or a
// run with no reachable config enforces a different rule.
test('the marker fallbacks equal loop-config.json', () => {
  assert.equal(DEFAULT_MARKER, loop.identity.commentMarker)
  assert.deepEqual(DEFAULT_MARKER_REQUIRED, loop.writing.markerRequired)
})

// `markerRequired` is an allowlist, so a new budget kind would otherwise be
// silently exempt — the shape of the silence #155 removes. Every budgeted kind
// is listed there or exempt here, so adding one fails until someone decides.
// `notes` is part of a roadmap body, which carries no comment marker.
const MARKER_EXEMPT = ['journalEntry', 'notes']

test('every budgeted kind declares whether it carries the marker', () => {
  const required = loop.writing.markerRequired
  const undeclared = Object.keys(loop.writing.budgets)
    .filter((kind) => !required.includes(kind) && !MARKER_EXEMPT.includes(kind))
  assert.deepEqual(undeclared, [])
  assert.deepEqual(required.filter((kind) => !(kind in loop.writing.budgets)), [])
})

// The skills key on the printed verdict word, so a word a skill names and no
// script can print is prose/script drift — the class `rule-delta.mjs` and
// the `--kind` test above exist to close. Requiring `means` or `→` after the
// word missed `MISSING_MARKER`, the one verdict this change adds to prose, so
// every backticked ALL-CAPS token counts and the non-verdicts are named here.
// A new token fails this test until someone says which list it belongs in.
const NOT_VERDICTS = [
  'APPROVE',
  'CLAUDE_PLUGIN_ROOT',
  'COMMENT',
  'CONFLICTING',
  'FETCH_HEAD',
  'PATCH',
  'POST',
  'PUT',
  'REQUEST_CHANGES',
  'SAHAJ_ATLAS_VERSION',
  'SENTRY_CLAUDE_WORKFLOW_TOKEN',
]

test('every verdict word a skill names is one the script can print', () => {
  const skills = join(root, 'workflow', 'skills')
  const named = new Set()
  for (const file of readdirSync(skills, { recursive: true })) {
    if (!String(file).endsWith('SKILL.md')) continue
    const text = readFileSync(join(skills, String(file)), 'utf8')
    for (const m of text.matchAll(/`([A-Z][A-Z_]+)`/g)) {
      if (!NOT_VERDICTS.includes(m[1])) named.add(m[1])
    }
  }
  assert.ok(named.has('MISSING_MARKER'), 'the scan misses the verdict it was widened for')
  // Every script that prints a verdict exports its own list, so this is their
  // union: a word belongs to whichever script prints it, not to this one.
  const printable = [...VERDICTS, ...PREVIEW_VERDICTS, ...PIECES_VERDICTS, ...SCOPE_VERDICTS]
  assert.deepEqual([...named].filter((word) => !printable.includes(word)), [])
})

test('a mandated block is written but not charged', () => {
  const prose = 'x'.repeat(budgets.comment)
  const r = check(`${prose}${marker}${FOOTER}`, 'comment', budgets, withFooter)
  assert.equal(r.verdict, 'OK', r.reason)
  assert.equal(r.chars, budgets.comment, 'prose alone is charged')
  assert.equal(r.written, prose.length + marker.length + FOOTER.length)
  assert.equal(r.written - r.chars, marker.length + FOOTER.length)
})

test('prose over the budget is still OVER, mandated blocks or not', () => {
  const body = `${'x'.repeat(budgets.comment + 1)}${marker}${FOOTER}`
  const r = check(body, 'comment', budgets, withFooter)
  assert.equal(r.verdict, 'OVER')
  assert.equal(r.over, 1)
  assert.match(r.reason, /written/)
})

// A fixed literal charged per copy would pay a run to repeat it.
test('a mandated block repeated is uncounted once', () => {
  const one = check(`x${marker}`, 'comment', budgets, withFooter)
  const three = check(`x${marker}${marker}${marker}`, 'comment', budgets, withFooter)
  assert.equal(three.chars - one.chars, 2 * marker.length)
})

// The blocks come from two config homes, so an overlap is reachable, and
// summing both would hand back room nobody granted — silently.
test('a block inside another found block is dropped, not added', () => {
  const opts = { markerRequired: [], marker, uncounted: [FOOTER, FOOTER, '_Generated'] }
  const r = check(`x${FOOTER}`, 'comment', budgets, opts)
  assert.equal(r.written - r.chars, FOOTER.length)
})

// fit() cutting against the raw length while check() compares the charged one
// would drop a Did line to pay for the footer, then report OK on both.
test('fit cuts against the length check charges, not the length written', () => {
  const text = `${entry('x'.repeat(1200))}${FOOTER}`
  const opts = { ...withFooter, markerRequired: [] }
  assert.ok(text.length > budgets.journalEntry, 'written is over')
  assert.ok(text.length - FOOTER.length <= budgets.journalEntry, 'charged is not')
  const f = fit(text, 'journalEntry', budgets, opts)
  assert.equal(f.dropped, 0)
  assert.equal(f.verdict, 'OK', f.reason)
  assert.ok(f.text.includes('the least important line'))
})

// Same contract as DEFAULT_BUDGETS and DEFAULT_MARKER: the fallback must equal
// the config, or a run with no reachable config charges a different length.
test('the uncounted fallback equals loop-config.json', () => {
  assert.deepEqual(DEFAULT_UNCOUNTED, loop.writing.uncounted)
})

// The marker has its own home. `counted()` drops an overlap rather than summing
// it, so this guards the shape rather than the arithmetic: a bare string here
// would spread into characters and subtract one per distinct character present.
test('writing.uncounted is a list of blocks, and restates no other home', () => {
  assert.ok(Array.isArray(loop.writing.uncounted))
  for (const block of loop.writing.uncounted) {
    assert.equal(typeof block, 'string')
    assert.ok(block.length > 0)
    assert.ok(!block.includes(loop.identity.commentMarker))
  }
})
