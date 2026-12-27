#!/usr/bin/env node

/**
 * Print the BRANCH preview alias for a pull request. That is the host that
 * follows the branch, so a link in the PR body still shows current code
 * after the next push.
 *
 * ## Why this is not the repo's own preview script
 *
 * `get-cloudflare-preview-url.mjs` (SahajAtlasWeb, WeMeditateWeb) ranks a
 * per-deployment alias ABOVE a branch alias, on purpose. Its consumer is the
 * CI smoke gate, which must test exactly the SHA it was handed. Its docblock
 * says a branch alias "names one immutable build … a branch alias names
 * none." That is correct there. It is exactly wrong in a PR body, where the
 * reviewer opens the link days and two pushes later.
 *
 * Reusing that script for the PR body caused SahajAtlasWeb#181 to link
 * the per-commit `c76da223.sahajatlas.pages.dev` twice. The second time it carried a
 * rationale lifted from that script's own header ("these are per-deployment
 * aliases, so they stay pinned to this commit"). Two tools serve two
 * requirements: pinned for the gate, current for the reader. Neither is a
 * bug in the other.
 *
 * ## Discovered, never constructed
 *
 * Cloudflare LABELS the two hosts in its PR comment: `<a href='…'>Commit
 * Preview URL</a>` and `<a href='…'>Branch Preview URL</a>`.
 *
 * So this script reads the alias. It does not derive one, because the slug
 * rule is Cloudflare's, not ours. The documented rule truncates to 28
 * characters, but Workers aliases are not truncated, so a host built from it
 * answers 404. Until the comment lands, the answer is "preview pending".
 *
 * ## Only our own account's hosts
 *
 * A link counts only where `onAccount` in `workflow/lib/preview-host.mjs`
 * accepts it: under `<subdomain>.workers.dev`, the subdomain being
 * `cloudflare.workersSubdomain` from `loop-config.json`. `review-pr` checks a
 * PR body's links with the same function.
 *
 * ## It is handed the text. It does not fetch it.
 *
 * No script under `workflow/` fetches from GitHub
 * (why: docs/why.md#a-script-here-never-fetches). So the caller gathers the
 * Cloudflare bot's comment bodies and pipes them in here.
 *
 * ## Usage
 *
 *   branch-preview-url.mjs [--json] < {"subdomain":"…","bodies":["<comment body>"]}
 *
 * Exits 1 when no alias can be resolved. That is the "preview pending"
 * case. It is not a cue to fall back to a per-commit alias. Exits 2 when the
 * input is unusable, such as a missing subdomain: that is a broken command,
 * never a pending build.
 */

import { readFileSync } from 'fs'
import { assertSubdomain, onAccount } from '../../lib/preview-host.mjs'

const args = process.argv.slice(2)
const JSON_OUT = args.includes('--json')

const COMMIT_LABEL = /^[0-9a-f]{8}-/

/** Every `<a href=…>` in a blob, with its text. */
function anchors(body) {
  const out = []
  const re = /<a\s+[^>]*href=['"]([^'"]+)['"][^>]*>(.*?)<\/a>/gis
  let m
  while ((m = re.exec(body))) out.push({ url: m[1].trim(), text: m[2] })
  return out
}

/** The first link on our account whose own text is `label`, or null. */
function labelled(body, subdomain, label) {
  const hit = anchors(body).find((a) => label.test(a.text) && onAccount(subdomain, a.url))
  return hit ? hit.url : null
}

export const branchAliasFrom = (body, subdomain) => labelled(body, subdomain, /branch\s+preview\s+url/i)

/** The per-deployment alias, kept only to name the project. */
export function commitAliasFrom(body, subdomain) {
  const url = labelled(body, subdomain, /commit\s+preview\s+url/i)
  return url && COMMIT_LABEL.test(new URL(url).hostname) ? url : null
}

/**
 * `wemeditate-web` from `c14f4e66-wemeditate-web.contact-c66.workers.dev`.
 *
 * This reads the COMMIT alias, not the branch one. Only the commit alias
 * has a prefix of known shape to strip. A branch alias's leading label is
 * an arbitrary slug that may itself contain hyphens, so the same split
 * would cut in the wrong place there.
 */
function projectFrom(commitUrl) {
  if (!commitUrl) return null
  const host = new URL(commitUrl).hostname
  return host.replace(COMMIT_LABEL, '').split('.')[0] || null
}

/** Any HTTP answer proves the host exists. Only a transport failure is fatal. */
async function probe(url) {
  try {
    const res = await fetch(url, { redirect: 'follow' })
    return res.status
  } catch {
    return null
  }
}

/** Print one row per alias, probing each. */
async function report(results) {
  const rows = []
  for (const row of results.values()) rows.push({ ...row, status: await probe(row.url) })

  if (JSON_OUT) console.log(JSON.stringify(rows, null, 2))
  else {
    for (const r of rows) {
      console.log(`${(r.project || '?').padEnd(20)} ${String(r.status ?? 'unreachable').padEnd(12)} ${r.url}`)
    }
  }
  return rows.some((r) => r.status !== null)
}

async function fromStdin() {
  let input
  try {
    input = JSON.parse(readFileSync(0, 'utf-8'))
    assertSubdomain(input.subdomain)
  } catch (err) {
    console.error(`branch-preview-url: unusable input, fix the command: ${err?.message || err}`)
    process.exit(2)
  }
  const results = new Map()
  for (const [i, body] of (input.bodies || []).entries()) {
    const alias = branchAliasFrom(body, input.subdomain)
    if (!alias || results.has(alias)) continue
    const project = projectFrom(commitAliasFrom(body, input.subdomain))
    results.set(alias, { url: alias, project, source: `stdin[${i}]` })
  }
  if (!results.size) {
    console.error(
      'No branch preview alias in the supplied comment bodies. If the deploy is still building, say "preview pending".',
    )
    process.exit(1)
  }
  process.exit((await report(results)) ? 0 : 1)
}

// Guarded so a spec can import the parsers without running the CLI.
if (process.argv[1] && process.argv[1].endsWith('branch-preview-url.mjs')) {
  fromStdin().catch((err) => {
    console.error(`branch-preview-url failed: ${err?.message || err}`)
    process.exit(1)
  })
}
