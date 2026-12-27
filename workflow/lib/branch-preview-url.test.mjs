// node --test workflow/lib/branch-preview-url.test.mjs
//
// The script only accepts a preview under our own account's workers.dev
// subdomain. Any Cloudflare account gets a workers.dev host, so these cases
// are the hosts the suffix has to refuse. The subdomain is the real one, read
// from loop-config.json, so a malformed value fails here and not at run time.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadLoopConfig } from './config.mjs'
import { accountPreviewHost, branchAliasFrom, commitAliasFrom } from '../skills/finalize-pr/branch-preview-url.mjs'

const sub = loadLoopConfig().cloudflare.workersSubdomain
const host = accountPreviewHost(sub)
const row = (commit, branch) =>
  `| ✅ | wemeditate-web | 33a302d8 | <a href='${commit}'>Commit Preview URL</a><br><br><a href='${branch}'>Branch Preview URL</a> |`

test('accountPreviewHost: one label under our subdomain, nothing else', () => {
  for (const [url, want] of [
    [`https://claude-x-wemeditate-web.${sub}.workers.dev`, true],
    [`https://claude-x-wemeditate-web.${sub}.workers.dev/`, true],
    ['https://claude-x-wemeditate-web.someone-else.workers.dev', false],
    [`https://claude-x.wemeditate-web.${sub}.workers.dev`, false],
    [`https://${sub}.workers.dev`, false],
    [`https://claude-x.${sub}.workers.dev.evil.example`, false],
    ['https://claude-x.sahajatlas.pages.dev', false],
    [`http://claude-x-wemeditate-web.${sub}.workers.dev`, false],
  ]) assert.equal(host.test(url), want, url)
})

test('accountPreviewHost: refuses a subdomain that is not a bare label', () => {
  for (const bad of [undefined, '', `${sub}.workers.dev`, 'a.b', '.*']) assert.throws(() => accountPreviewHost(bad), String(bad))
})

test('the labelled links on our account, each by its own label', () => {
  const commit = `https://68a85738-wemeditate-web.${sub}.workers.dev`
  const branch = `https://claude-x-wemeditate-web.${sub}.workers.dev`
  assert.equal(branchAliasFrom(row(commit, branch), host), branch)
  assert.equal(commitAliasFrom(row(commit, branch), host), commit)

  // A branch slug that starts with eight hex characters is never the commit alias.
  const hexBranch = `<a href='https://deadbeef-fix-wemeditate-web.${sub}.workers.dev'>Branch Preview URL</a>`
  assert.equal(commitAliasFrom(hexBranch, host), null)

  const theirs = row('https://68a85738-wemeditate-web.someone-else.workers.dev', 'https://claude-x-wemeditate-web.someone-else.workers.dev')
  assert.equal(branchAliasFrom(theirs, host), null)
  assert.equal(commitAliasFrom(theirs, host), null)
})
