// node --test workflow/lib/branch-preview-url.test.mjs
//
// The script, and review-pr's off-host check, accept a preview only under our
// own account's workers.dev subdomain. Any Cloudflare account gets a workers.dev host, so these cases
// are the hosts the suffix has to refuse. The subdomain is the real one, read
// from loop-config.json, so a malformed value fails here and not at run time.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadLoopConfig } from './config.mjs'
import { branchAliasFrom, commitAliasFrom } from '../skills/finalize-pr/branch-preview-url.mjs'
import { hostVerdict, onAccount } from './preview-host.mjs'

const sub = loadLoopConfig().cloudflare.workersSubdomain
const row = (commit, branch) =>
  `| ✅ | wemeditate-web | 33a302d8 | <a href='${commit}'>Commit Preview URL</a><br><br><a href='${branch}'>Branch Preview URL</a> |`

test('onAccount: one label under our subdomain, nothing else', () => {
  for (const [url, want] of [
    [`https://claude-x-wemeditate-web.${sub}.workers.dev`, true],
    [`https://claude-x-wemeditate-web.${sub}.workers.dev/`, true],
    [`https://claude-x-wemeditate-web.${sub}.workers.dev/en/map?x=1`, true],
    [`https://claude-x-wemeditate-web.${sub}.workers.dev:8443/`, false],
    [`https://u:p@claude-x-wemeditate-web.${sub}.workers.dev/`, false],
    ['not a url', false],
    ['https://claude-x-wemeditate-web.someone-else.workers.dev', false],
    [`https://claude-x.wemeditate-web.${sub}.workers.dev`, false],
    [`https://${sub}.workers.dev`, false],
    [`https://claude-x.${sub}.workers.dev.evil.example`, false],
    ['https://claude-x.sahajatlas.pages.dev', false],
    [`http://claude-x-wemeditate-web.${sub}.workers.dev`, false],
  ]) assert.equal(onAccount(sub, url), want, url)
})

test('onAccount: refuses a subdomain that is not a bare label', () => {
  const url = `https://x.${sub}.workers.dev`
  for (const bad of [undefined, '', `${sub}.workers.dev`, 'a.b', '.*']) assert.throws(() => onAccount(bad, url), String(bad))
})

test('hostVerdict: a discovered alias on our account is on-host, in any repo', () => {
  const library = `https://claude-x-sahajatlas-web-library.${sub}.workers.dev/?path=/story/x`
  // SahajAtlasWeb's shape: a PR-number app host, plus a discovered library alias.
  const atlas = { previewUrl: { pattern: `https://pr-{pr}-sahajatlas-web.${sub}.workers.dev` }, pr: 7, subdomain: sub }
  assert.equal(hostVerdict(atlas, library), 'ON_HOST')
  assert.equal(hostVerdict(atlas, `https://pr-7-sahajatlas-web.${sub}.workers.dev/search`), 'ON_HOST')
  assert.equal(hostVerdict({ pr: 7, subdomain: sub }, library), 'ON_HOST')
  assert.equal(hostVerdict({ pr: 7, subdomain: sub }, 'https://claude-x.someone-else.workers.dev'), 'OFF_HOST')
  // Even a link on the repo's own pattern host needs the subdomain: a missing one is a broken command.
  assert.throws(() => hostVerdict({ previewUrl: atlas.previewUrl, pr: 7 }, library))
})

test('the labelled links on our account, each by its own label', () => {
  const commit = `https://68a85738-wemeditate-web.${sub}.workers.dev`
  const branch = `https://claude-x-wemeditate-web.${sub}.workers.dev`
  assert.equal(branchAliasFrom(row(commit, branch), sub), branch)
  assert.equal(commitAliasFrom(row(commit, branch), sub), commit)

  // A branch slug that starts with eight hex characters is never the commit alias.
  const hexBranch = `<a href='https://deadbeef-fix-wemeditate-web.${sub}.workers.dev'>Branch Preview URL</a>`
  assert.equal(commitAliasFrom(hexBranch, sub), null)

  const theirs = row('https://68a85738-wemeditate-web.someone-else.workers.dev', 'https://claude-x-wemeditate-web.someone-else.workers.dev')
  assert.equal(branchAliasFrom(theirs, sub), null)
  assert.equal(commitAliasFrom(theirs, sub), null)
})
