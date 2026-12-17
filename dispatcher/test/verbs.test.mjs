import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseVerb, parseHold } from '../verbs.mjs'
import { readFileSync } from 'node:fs'

const REAL = JSON.parse(readFileSync(new URL('../../loop-config.json', import.meta.url), 'utf8'))

const cfg = {
  commandPrefix: '@sydevs-bot',
  verbs: REAL.dispatch.verbs,
}

test('a known verb is parsed, case-insensitively', () => {
  assert.equal(parseVerb('@sydevs-bot implement this', cfg, 'issue').verb, 'implement')
  assert.equal(parseVerb('@SYDEVS-BOT Implement this', cfg, 'issue').verb, 'implement')
  assert.equal(parseVerb('please @Sydevs-Bot: HOLD it', cfg, 'issue').verb, 'hold')
})

test('no mention means no verb', () => {
  assert.deepEqual(parseVerb('just a comment', cfg, 'issue'), { mentioned: false, verb: null, raw: null })
  assert.equal(parseVerb('email me at foo@sydevs-bot.example', cfg, 'issue').mentioned, false)
})

test('a mention with no verb or an unknown verb falls back per surface', () => {
  assert.equal(parseVerb('@sydevs-bot what do you think?', cfg, 'issue').verb, 'revise')
  assert.equal(parseVerb('@sydevs-bot deploy', cfg, 'issue').verb, 'revise')
  assert.equal(parseVerb('@sydevs-bot answer this', cfg, 'issue').verb, 'revise', 'answer is retired')
  assert.equal(parseVerb('@sydevs-bot', cfg, 'pr').verb, 'revise')
  assert.equal(parseVerb('@sydevs-bot fix this', cfg, 'pr').verb, 'revise')
  assert.equal(parseVerb('@sydevs-bot review', cfg, 'pr').verb, 'review')
})

test('an issue verb on a PR surface is unknown there', () => {
  assert.equal(parseVerb('@sydevs-bot implement', cfg, 'pr').verb, 'revise')
})

test('the first mention wins', () => {
  assert.equal(parseVerb('@sydevs-bot hold\n\n@sydevs-bot implement', cfg, 'issue').verb, 'hold')
})

test('one word per job: the others are its aliases', () => {
  const is = (word, surface) => parseVerb(`@sydevs-bot ${word} the title`, cfg, surface).verb
  assert.deepEqual(['revise', 'fix', 'address'].map((w) => is(w, 'pr')), ['revise', 'revise', 'revise'])
  assert.deepEqual([is('review', 'pr'), is('review', 'issue')], ['review', 'revise'], 'only a PR gets a code review')
  assert.deepEqual([is('block', 'issue'), is('block', 'pr')], ['hold', 'hold'])
})

test('hold reads a date, a span, an issue or nothing; any other words are a reason', () => {
  const now = new Date('2026-10-27T09:00:00Z')
  assert.deepEqual(parseHold('@sydevs-bot hold', cfg, 'sydevs', now), { form: 'default' })
  assert.deepEqual(parseHold('@sydevs-bot hold until 2026-12-01 — after the launch', cfg, 'sydevs', now), { form: 'date', date: '2026-12-01' })
  assert.deepEqual(parseHold('@sydevs-bot hold 10 days', cfg, 'sydevs', now), { form: 'date', date: '2026-11-06' })
  assert.deepEqual(parseHold('@sydevs-bot hold until 2 weeks', cfg, 'sydevs', now), { form: 'date', date: '2026-11-10' })
  assert.deepEqual(parseHold('@sydevs-bot hold 1 month', cfg, 'sydevs', now), { form: 'date', date: '2026-11-26' }, 'a month is 30 days')
  assert.deepEqual(parseHold('@sydevs-bot hold until spring', cfg, 'sydevs', now), { form: 'reason', reason: 'spring' })
  const on = { form: 'on', refs: [{ owner: 'sydevs', repo: 'SahajCloud', number: 632 }] }
  for (const words of ['until sydevs/SahajCloud#632', 'until sydevs/SahajCloud#632 merges', 'on https://github.com/sydevs/SahajCloud/issues/632']) {
    assert.deepEqual(parseHold(`@sydevs-bot hold ${words}`, cfg, 'sydevs', now), on, words)
  }
  assert.deepEqual(parseHold('@sydevs-bot block on #632', cfg, 'sydevs', now), { form: 'on', refs: [] }, 'a bare #N names no repository')
  assert.deepEqual(parseHold('@sydevs-bot hold until the fix in sydevs/SahajCloud#632 is live', cfg, 'sydevs', now).form, 'reason', 'a session reads a sentence')
})
