// node --test workflow/lib/branch-preview-url.test.mjs
//
// The script only accepts a preview under our own account's workers.dev
// subdomain. Any Cloudflare account gets a workers.dev host, so these cases
// are the hosts the suffix has to refuse.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { branchAliasFrom, commitAliasFrom, accountPreviewHost } from '../skills/finalize-pr/branch-preview-url.mjs'

const host = accountPreviewHost('contact-c66')
const row = (commit, branch) =>
  `| ✅ | wemeditate-web | 33a302d8 | <a href='${commit}'>Commit Preview URL</a><br><br><a href='${branch}'>Branch Preview URL</a> |`

test('accountPreviewHost: one label under our subdomain, nothing else', () => {
  for (const [url, want] of [
    ['https://claude-x-wemeditate-web.contact-c66.workers.dev', true],
    ['https://claude-x-wemeditate-web.contact-c66.workers.dev/', true],
    ['https://claude-x-wemeditate-web.someone-else.workers.dev', false],
    ['https://claude-x.wemeditate-web.contact-c66.workers.dev', false],
    ['https://contact-c66.workers.dev', false],
    ['https://claude-x.contact-c66.workers.dev.evil.example', false],
    ['https://claude-x.sahajatlas.pages.dev', false],
    ['http://claude-x-wemeditate-web.contact-c66.workers.dev', false],
  ]) assert.equal(host.test(url), want, url)
})

test('accountPreviewHost: refuses a subdomain that is not a bare label', () => {
  for (const bad of [undefined, '', 'contact-c66.workers.dev', 'a.b', '.*']) assert.throws(() => accountPreviewHost(bad), String(bad))
})

test('branchAliasFrom: the labelled branch link on our account, never the commit one', () => {
  const ours = row('https://68a85738-wemeditate-web.contact-c66.workers.dev', 'https://claude-x-wemeditate-web.contact-c66.workers.dev')
  assert.equal(branchAliasFrom(ours, host), 'https://claude-x-wemeditate-web.contact-c66.workers.dev')
  assert.equal(commitAliasFrom(ours, host), 'https://68a85738-wemeditate-web.contact-c66.workers.dev')

  const theirs = row('https://68a85738-wemeditate-web.someone-else.workers.dev', 'https://claude-x-wemeditate-web.someone-else.workers.dev')
  assert.equal(branchAliasFrom(theirs, host), null)
  assert.equal(commitAliasFrom(theirs, host), null)
})
