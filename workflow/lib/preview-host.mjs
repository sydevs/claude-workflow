#!/usr/bin/env node
/**
 * Where a repo's PR preview lives, so a link can be checked against it.
 *
 * ## Why this is a script
 *
 * `review-pr` reads `## Preview` links out of a PR body that a stranger may have
 * written, and needs one answer to "is this link on a host the repo publishes?".
 * A computation re-derived on every dispatch is a chance to derive it
 * differently, so it is derived here once, from the repo's own
 * `.claude/workflow.json`.
 *
 * It holds no credential and never fetches or opens a connection: no skill sends
 * a request to a preview any more, so the check is only whether a link is the
 * repo's own. (why: docs/why.md#a-preview-link-is-whatever-its-poster-wrote,
 * docs/why.md#a-script-here-never-fetches)
 *
 * Usage, from `review-pr`:
 *
 *   jq -c --arg subdomain <cloudflare.workersSubdomain> \
 *     '{previewUrl, fixture} + {pr: 7, subdomain: $subdomain}' .claude/workflow.json \
 *     | node <claude-workflow>/workflow/lib/preview-host.mjs
 *
 * stdin: `{ previewUrl, fixture, pr, subdomain }` — the repo's two blocks, the
 * PR number, and our Cloudflare account's `workers.dev` subdomain.
 * stdout: `{ host, fixtureHost }`: the origin each block names, or null.
 * exit: 0, or 1 when stdin holds no JSON or the subdomain is unusable.
 *
 * With `--on-host <url>` it answers one of `VERDICTS` for that one URL
 * instead: `ON_HOST` when the URL's origin is `host` or `fixtureHost`, or the
 * URL is a preview on our own account, `OFF_HOST` otherwise.
 */

import { flag } from './config.mjs'
import { extractJson } from './payload.mjs'

const text = (value) => (typeof value === 'string' && value ? value : null)

/** The URL, or null where it will not parse. */
const parsed = (u) => {
  try {
    return new URL(String(u))
  } catch {
    return null
  }
}

// Digits only: an interpolated `1@evil.example/x` would otherwise move the whole
// origin, since the `{pr}` slot sits inside the hostname.
const isPr = (pr) => /^\d+$/.test(String(pr))

/**
 * `previewUrl.pattern` with `{pr}` filled, or null.
 *
 * ⚠ **`https:` only.** A `http:` pattern would name a cleartext host and a
 * `file:` one the disk. A pattern is a protected-path config value rather than
 * caller input, but it is checked where it is read rather than trusted where it
 * is written.
 */
export function previewHost(previewUrl, pr) {
  const pattern = text(previewUrl?.pattern)
  if (!pattern || !isPr(pr)) return null

  const url = parsed(pattern.replaceAll('{pr}', String(pr)))
  if (!url) return null
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    return null
  }
  return `${url.origin}${url.pathname}`.replace(/\/+$/, '')
}

/**
 * The origin `fixture.link` names for this PR, or null.
 *
 * The template carries `{pr}`, `{collection}` and `{id}`; only `{pr}` can sit in
 * the host, so the other two are filled with placeholders to parse it. Same
 * `https:`-only and digits-only rules as `previewHost`.
 */
export function fixtureHost(fixture, pr) {
  const link = text(fixture?.link)
  if (!link || !isPr(pr)) return null

  const url = parsed(
    link.replaceAll('{pr}', String(pr)).replaceAll('{collection}', 'x').replaceAll('{id}', '1'),
  )
  if (!url) return null
  if (url.protocol !== 'https:' || url.username || url.password) return null
  return url.origin
}

/** Throws unless `subdomain` is a bare `workers.dev` account label. */
export function assertSubdomain(subdomain) {
  if (!/^[a-z0-9-]+$/i.test(subdomain || '')) {
    throw new Error('subdomain must be the bare workers.dev account label')
  }
}

/**
 * Whether a URL is a preview on our own Cloudflare account: `https:`, one label
 * under `<subdomain>.workers.dev`, no port or credentials. Every Cloudflare
 * account gets a `workers.dev` host, so only the subdomain shows the build is
 * ours. A branch alias is named by Cloudflare, not by us, so this is how a
 * discovered link is checked. A malformed subdomain throws: a broken command
 * is never read as an answer.
 */
export function onAccount(subdomain, url) {
  assertSubdomain(subdomain)
  const target = parsed(url)
  if (!target) return false
  if (target.protocol !== 'https:' || target.port || target.username || target.password) return false
  return new RegExp(`^[a-z0-9-]+\\.${subdomain}\\.workers\\.dev$`, 'i').test(target.hostname)
}

/** Every verdict this script can print. The skills key on these words. */
export const VERDICTS = ['ON_HOST', 'OFF_HOST']

/**
 * The verdict for one link: the word `review-pr` keys on.
 *
 * Exported, so the precedence is what a test reads rather than what a reader of
 * the CLI block infers — `workflow/lib/*.test.mjs` is this repo's only gate.
 *
 * ⚠ **A pattern that exists and cannot be used** — a `http:` scheme, a
 * non-digit PR — plans no host, so every link is `OFF_HOST` rather than waved
 * past. A missing or malformed `subdomain` throws, for the same reason.
 * (why: docs/why.md#a-discovered-preview-is-checked-against-our-account)
 */
export function hostVerdict(input, target) {
  const account = onAccount(input?.subdomain, target)
  const plan = previewPlan(input)
  return account || onHost(plan.host, target) || onHost(plan.fixtureHost, target) ? 'ON_HOST' : 'OFF_HOST'
}

/**
 * Whether a URL is on `host`: https, and the same origin, nothing else.
 *
 * ⚠ **A `## Preview` link is whatever its poster wrote.** The dispatcher fires
 * `review-pr` on a stranger's PR whenever a person asks for one, so a body can
 * point anywhere. The origin is compared here rather than eyeballed in prose, so
 * `host.evil.example`, a port, `http:` and another PR's host all fail.
 */
export function onHost(host, url) {
  if (!host || !url) return false
  const target = parsed(url)
  if (!target || target.protocol !== 'https:') return false
  const against = parsed(host)
  return Boolean(against) && target.origin === against.origin
}

/** The hosts a repo publishes previews on, for this PR. */
export function previewPlan(input) {
  return {
    host: previewHost(input?.previewUrl, input?.pr),
    fixtureHost: fixtureHost(input?.fixture, input?.pr),
  }
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())
if (isMain) {
  const argv = process.argv.slice(2)
  let stdin = ''
  process.stdin.on('data', (d) => {
    stdin += d
  })
  process.stdin.on('end', () => {
    try {
      const input = extractJson(stdin)
      const target = flag(argv, 'on-host')
      // A verdict word, so a caller reads the answer and never an exit code.
      console.log(
        target ? hostVerdict(input, target) : JSON.stringify(previewPlan(input), null, 2),
      )
    } catch (err) {
      console.error(`preview-host: ${err.message}`)
      process.exit(1)
    }
  })
}
