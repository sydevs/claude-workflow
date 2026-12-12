#!/usr/bin/env node
/**
 * Which comments a branch ADDED that the code-comments rule forbids.
 *
 * ## Why this exists
 *
 * The rule steers the writing and the cleanup skill reclaims the residue, but
 * neither is reliable on its own: an agent's default commenting survives a
 * rule, a memory entry and a hook, and a human contributor never read the rule
 * at all. This is the last place a banned comment can be caught before it
 * lands, and the only comment check that covers SahajAtlasWordpress, where
 * there is no formatter, no phpcs and no ESLint.
 *
 * ## Advisory, on purpose
 *
 * It reports and exits 0 unless asked to bite. A false positive that stalls an
 * unattended loop run costs more than a comment that slips through, and
 * `block-wrong-bash` already inverted once against the exact cross-repo shape
 * it existed to permit (#16). Harden with `--strict` once a real sweep has
 * measured the false-positive rate.
 *
 * ## What it does NOT prove
 *
 * It judges wording and length, never substance. It cannot tell a bloated
 * *why* from a tight one inside the cap — `ste-lint.py` scores that — and it
 * cannot tell whether a comment is true. It catches the phrasings that are
 * wrong no matter what they describe, and a block longer than the rule allows.
 *
 * ## Usage
 *
 *   comment-lint.mjs --base origin/main           # report, exit 0
 *   comment-lint.mjs --base origin/main --strict  # exit 1 on any finding
 *   comment-lint.mjs --all                        # every tracked file, as a sweep's measure
 *   comment-lint.mjs --selftest
 *
 * `--base` compares against the branch point, and prefers `origin/<name>` for
 * a branch name — `base-ref.mjs` says why both matter.
 */

import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { commentRanges, FROZEN, targets } from './comment-fingerprint.mjs'
import { repoRoot, resolveBaseRefOrExit } from './base-ref.mjs'
import { flag, loadLoopConfig } from './config.mjs'

/**
 * Only phrasings that are wrong whatever they describe.
 *
 * Kept deliberately narrow. A loose list turns this into noise, and a check
 * people learn to ignore is worse than no check — it still costs a run, and it
 * teaches the reader that findings here do not matter.
 */
export const RULES = [
  {
    id: 'change-narration',
    re: /\b(as requested|as discussed|per (the )?(feedback|review|comment)|updated? to (use|be|match)|changed? to (use|be)|switch(ed)? (this )?to|removed? the old|no longer (uses|needed)|renamed (from|to)|fixed the|this fixes)\b/i,
    say: 'addressed to a diff reviewer — belongs in the commit message',
  },
  {
    id: 'section-pointer',
    re: /\b((spec|specification|requirements?|design doc|rfc)\s*(§|section|para|part)?\s*\d|(§|section)\s*\d+(\.\d+)*)/i,
    say: 'points at a section number, the canonical moving target — encode the substance',
  },
  {
    id: 'block-end',
    re: /(^|\})\s*(\/\/|#)\s*end (of )?(if|for|while|loop|function|switch|block|class)\b/i,
    say: 'marks a block end — the code already shows where it closes',
  },
  {
    id: 'ai-aside',
    re: /\b(here(?:'|\u2019)s (the|a|what)|let(?:'|\u2019)s |I(?:'|\u2019)m going to|note that we|as an AI|placeholder for now)\b/i,
    say: 'reads as a message to the reader of a chat, not of a file',
  },
]

const lineOf = (src, pos) => src.slice(0, pos).split('\n').length

/** Comment texts present on the new side and absent from the base. */
export function addedComments(baseSrc, baseRanges, headSrc, headRanges) {
  const before = new Set(baseRanges.map((r) => baseSrc.slice(r.pos, r.end)))
  return headRanges
    .map((r) => ({ text: headSrc.slice(r.pos, r.end), line: lineOf(headSrc, r.pos) }))
    .filter((c) => !before.has(c.text))
}

/** Fallback caps. `loop-config.json` → `review.commentLines` is authoritative. */
export const DEFAULT_CAPS = { block: 4, doc: 8 }

/** A line of prose: not a bare delimiter, and not a JSDoc tag, which is a signature. */
const prose = (l) => /[^\s/*]/.test(l) && !/^[\s/*]*@\w/.test(l)

/** Whether only whitespace comes before `pos` on its line. */
const ownLine = (src, pos) => !src.slice(src.lastIndexOf('\n', pos - 1) + 1, pos).trim()

/**
 * A file's comments as blocks: one `/* *\/`, or a run of `//` lines with only
 * a line break between them. A `//` after code on its line belongs to that
 * line, so it joins no run. `lines` counts the lines of prose, and `doc` marks
 * the two places the longer cap applies: the head of the file, and the line
 * directly above an exported declaration.
 */
export function commentBlocks(src, ranges) {
  const runs = []
  for (const r of ranges) {
    const line = src.startsWith('//', r.pos) && ownLine(src, r.pos)
    const last = runs.at(-1)
    if (line && last?.line && /^[ \t]*\r?\n[ \t]*$/.test(src.slice(last.end, r.pos))) last.end = r.end
    else runs.push({ pos: r.pos, end: r.end, line })
  }
  return runs.map(({ pos, end }) => {
    const text = src.slice(pos, end)
    return {
      text,
      line: lineOf(src, pos),
      lines: text.split('\n').filter(prose).length,
      doc: /^(#!.*\n)?\s*$/.test(src.slice(0, pos)) || /^[ \t]*\r?\n[ \t]*export\b(?!\s*[{*])/.test(src.slice(end)),
    }
  })
}

/**
 * Blocks the branch added or edited that run past their cap.
 *
 * An edited block counts as new: whoever touches it can shorten it. A block
 * holding frozen text is left alone, because a licence or a plugin header is
 * long by someone else's rule.
 */
export function longBlocks(baseBlocks, headBlocks, caps = DEFAULT_CAPS) {
  const before = new Set(baseBlocks.map((b) => b.text))
  const out = []
  for (const b of headBlocks) {
    const cap = b.doc ? caps.doc : caps.block
    if (b.lines <= cap || before.has(b.text) || FROZEN.some((re) => re.test(b.text))) continue
    out.push({
      line: b.line,
      excerpt: b.text.split('\n').find(prose).trim(),
      id: 'long-block',
      say: `runs ${b.lines} lines, over the cap of ${cap} — keep the why${PROTECTED.test(b.text) ? ' and its protected line' : ''}, and cut it or split it beside the lines it governs`,
    })
  }
  return out
}

/**
 * Comments the protected list already covers are never findings.
 *
 * Calibrating against real branches flagged this, in a spec file:
 * "⚠ That asymmetry is the point, and it used to be a bug." The marker means
 * the author paid for that sentence, and "used to be a bug" is the rejected
 * alternative, not a note to a reviewer. Six of six matches on `used to be`
 * were that shape, so the phrase left the rule and this guard stayed.
 */
const PROTECTED = /\u26A0|(?<![\w\/])#\d{1,4}\b|((keep|kept|stay|stays) in sync|must match|source of truth)|\bshortcut:/i

export function findings(comments) {
  const out = []
  for (const c of comments) {
    if (PROTECTED.test(c.text)) continue
    for (const rule of RULES) {
      if (!rule.re.test(c.text)) continue
      // Point at the offending line inside a block comment. Reporting the
      // block's first line shows the reader `/**`, which names nothing.
      const lines = c.text.split('\n')
      const hit = lines.findIndex((l) => rule.re.test(l))
      out.push({
        ...c,
        line: c.line + Math.max(hit, 0),
        excerpt: (hit === -1 ? lines[0] : lines[hit]).trim(),
        id: rule.id,
        say: rule.say,
      })
      break
    }
  }
  return out
}

// ---------------------------------------------------------------- CLI

const git = (root, args) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['pipe', 'pipe', 'ignore'] })

function selftest() {
  const cases = [
    ['// updated to use the v2 client', 'change-narration'],
    ['// as requested, skip the cache', 'change-narration'],
    ['/* per the requirements doc section 3.2 */', 'section-pointer'],
    ['// see spec §7', 'section-pointer'],
    ['// end if', 'block-end'],
    ['} // end if', 'block-end'],
    ['// \u26A0 that asymmetry is the point, and it used to be a bug', null],
    ['// updated to use the v2 client (#812)', null],
    ['// Bacs needs 3 clear working days, not +3 calendar days (WAGE-1234)', null],
    ['// keep in sync with the router target groups', null],
    ['// shortcut: as requested, one process only; move to a shared store at two', null],
    ['// timeout must stay under the interval — ALB rule', null],
    ['// the cache, which is what lets an editor see a save they just made', null],
    ['// Here\u2019s the thing: we retry twice', 'ai-aside'],
  ]
  let fails = 0
  for (const [text, want] of cases) {
    const got = findings([{ text, line: 1 }])[0]?.id ?? null
    const ok = got === want
    if (!ok) fails++
    console.log(`${ok ? '  ok  ' : '  FAIL'} ${want ?? 'clean'}: ${text}`)
  }
  console.log(fails ? `\n${fails} failure(s)` : '\nAll selftests pass, catching and sparing.')
  return fails
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const args = process.argv.slice(2)
  if (args.includes('--selftest')) process.exit(selftest() ? 1 : 0)

  const ri = args.indexOf('--repo')
  const root = ri !== -1 ? resolve(args[ri + 1]) : repoRoot()
  const whole = args.includes('--all')
  const bi = args.indexOf('--base')
  if (bi === -1 && !whole) {
    console.error('usage: comment-lint.mjs (--base <ref> | --all) [--repo <dir>] [--config <path>] [--strict] | --selftest')
    process.exit(2)
  }
  const base = whole ? null : resolveBaseRefOrExit(args[bi + 1], { root }).baseline

  const ts = (() => {
    try {
      return createRequire(join(root, 'package.json'))('typescript')
    } catch {
      return null
    }
  })()
  if (!ts) {
    console.error(`typescript not resolvable from ${root} — skipping`)
    process.exit(0)
  }

  let caps = DEFAULT_CAPS
  try {
    caps = loadLoopConfig(flag(args, 'config'))?.review?.commentLines ?? DEFAULT_CAPS
  } catch (err) {
    // No config in reach, as from an installed plugin: the fallback is the cap.
    if (!/not found/.test(err.message)) throw err
  }

  const files = targets(root, base)

  const all = []
  for (const path of files) {
    let baseSrc = ''
    try {
      if (base) baseSrc = git(root, ['show', `${base}:${path}`])
    } catch {
      baseSrc = ''
    }
    let headSrc
    try {
      headSrc = readFileSync(join(root, path), 'utf8')
    } catch {
      continue
    }
    const baseRanges = commentRanges(baseSrc, path, ts).ranges
    const headRanges = commentRanges(headSrc, path, ts).ranges
    const found = [
      ...findings(addedComments(baseSrc, baseRanges, headSrc, headRanges)),
      ...longBlocks(commentBlocks(baseSrc, baseRanges), commentBlocks(headSrc, headRanges), caps),
    ]
    for (const f of found.sort((a, b) => a.line - b.line)) all.push({ ...f, path })
  }

  if (!all.length) {
    console.log(`${files.length} file(s). No banned or over-long comment${whole ? '' : ' added'}.`)
    process.exit(0)
  }

  console.log(`${all.length} comment(s) ${whole ? 'in the repo' : 'this branch added'} that the rule forbids:\n`)
  for (const f of all) {
    console.log(`  ${f.path}:${f.line}`)
    console.log(`    ${(f.excerpt ?? f.text.split('\n')[0]).slice(0, 90)}`)
    console.log(`    ${f.say}\n`)
  }
  console.log(args.includes('--strict') ? 'Fix each, or say in the PR body why it stays.' : 'Advisory — nothing is blocked.')
  process.exit(args.includes('--strict') ? 1 : 0)
}
