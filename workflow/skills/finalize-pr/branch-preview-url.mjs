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
 * Cloudflare LABELS the two hosts: `<a href='…'>Branch Preview URL</a>`.
 *
 * So this script reads the alias. It does not derive one. That matters: the
 * documented slug rule (non-alphanumerics to `-`, truncate to 28) is a
 * guess about a host we do not own. Two branches whose names agree in their
 * first 28 characters would produce one alias, which would resolve 200 and
 * serve the wrong branch. A label cannot collide.
 *
 * Sources, both parsed the same way: the Cloudflare bot's PR comments, and
 * Cloudflare check-run summaries.
 *
 * ## Only our own account's hosts
 *
 * A host is accepted only under `<subdomain>.workers.dev`, the account's
 * subdomain from `cloudflare.workersSubdomain` in `loop-config.json`. The
 * caller already keeps only the Cloudflare app's text, but any Worker on any
 * account gets a `workers.dev` host, so the suffix is what proves the build
 * is ours.
 *
 * The construction fallback below fires only when neither source carries a
 * labelled alias. Even then, it derives the host from the COMMIT alias it
 * did observe, never from a hardcoded project name.
 *
 * ## It is handed the text. It does not fetch it.
 *
 * No script under `workflow/` fetches from GitHub
 * (why: docs/why.md#a-script-here-never-fetches). So the caller
 * gathers the Cloudflare bot's comment bodies and each Cloudflare check
 * run's `output.summary` and pipes
 * them in here. One code path runs identically everywhere.
 *
 * ## Usage
 *
 *   branch-preview-url.mjs [--json] < {"branch":"…","subdomain":"…","bodies":["<body>","<summary>"]}
 *
 * Exits 1 when no alias can be resolved. That is the "preview pending"
 * case. It is not a cue to fall back to a per-commit alias.
 */

import { readFileSync } from 'fs'

const args = process.argv.slice(2)
const JSON_OUT = args.includes('--json')

const COMMIT_LABEL = /^[0-9a-f]{8}(?=-)/

/** `https://<label>.<subdomain>.workers.dev`, one label before the account's subdomain. */
export function accountPreviewHost(subdomain) {
  if (!/^[a-z0-9-]+$/i.test(subdomain || '')) throw new Error('subdomain must be the bare workers.dev account label')
  return new RegExp(`^https://[a-z0-9-]+\\.${subdomain}\\.workers\\.dev/?$`, 'i')
}

/** Every `<a href=…>` in a blob, with its text. */
function anchors(body) {
  const out = []
  const re = /<a\s+[^>]*href=['"]([^'"]+)['"][^>]*>(.*?)<\/a>/gis
  let m
  while ((m = re.exec(body))) out.push({ url: m[1].trim(), text: m[2] })
  return out
}

/** The link whose own text labels it the branch alias, or null. */
export function branchAliasFrom(body, host) {
  if (!body) return null
  const own = anchors(body).find((a) => /branch\s+preview\s+url/i.test(a.text))
  return own && host.test(own.url) ? own.url : null
}

/** The per-deployment alias, kept only to name the project and to build a fallback host. */
export function commitAliasFrom(body, host) {
  if (!body) return null
  const links = anchors(body)
  const hit = links.find(
    (a) => host.test(a.url) && COMMIT_LABEL.test(new URL(a.url).hostname),
  )
  return hit ? hit.url : null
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
  return host.replace(COMMIT_LABEL, '').replace(/^-/, '').split('.')[0] || null
}

/** Last resort: the commit alias's host with the branch slug swapped in. */
function constructFrom(commitUrl, branch) {
  if (!commitUrl) return null
  const url = new URL(commitUrl)
  const host = url.hostname
  const slug = branch
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '-')
    .slice(0, 28)
    .replace(/-+$/, '')
  if (!slug) return null
  return `https://${slug}-${host.replace(COMMIT_LABEL, '').replace(/^-/, '')}`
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

/** Render the rows both paths produce. */
async function report(results) {
  const rows = []
  for (const row of results.values()) rows.push({ ...row, status: await probe(row.url) })

  if (JSON_OUT) console.log(JSON.stringify(rows, null, 2))
  else {
    for (const r of rows) {
      const note = r.constructed ? '  (constructed — verify before use)' : ''
      console.log(
        `${(r.project || '?').padEnd(20)} ${String(r.status ?? 'unreachable').padEnd(12)} ${r.url}${note}`,
      )
    }
  }
  return rows.some((r) => r.status !== null)
}

/** Parse a set of blobs into `{url → row}`. Shared by both input paths. */
function collect(blobs, branch, host) {
  const results = new Map()
  for (const { source, body } of blobs) {
    const commit = commitAliasFrom(body, host)
    const labelled = branchAliasFrom(body, host)
    const alias = labelled || constructFrom(commit, branch)
    if (!alias || results.has(alias)) continue
    results.set(alias, {
      url: alias,
      project: projectFrom(commit),
      source,
      constructed: !labelled,
    })
  }
  return results
}

async function fromStdin() {
  const input = JSON.parse(readFileSync(0, 'utf-8'))
  const blobs = (input.bodies || []).map((body, i) => ({ source: `stdin[${i}]`, body }))
  const results = collect(blobs, input.branch || '', accountPreviewHost(input.subdomain))
  if (!results.size) {
    console.error(
      'No branch preview alias in the supplied bodies. Pass the Cloudflare bot comment bodies and ' +
        'each Cloudflare check run\'s output.summary; if the deploy is still building, say "preview pending".',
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
