// node --test workflow/lib/dev-server.test.mjs
//
// Starts real servers on throwaway worktrees: what matters is that the app
// and its component library never share a port, a state file or a stop.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const script = join(dirname(fileURLToPath(import.meta.url)), 'dev-server.sh')
const serve = (word) => `node -e "require('http').createServer((q,r)=>r.end('${word}')).listen({port})"`

test('the app and the library start, answer and stop apart', async (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dev-server-test-')))
  const env = { ...process.env, XDG_STATE_HOME: join(dir, 'state'), PORT: '' }
  delete env.PORT
  const run = (...args) => spawnSync('bash', [script, ...args], { cwd: dir, encoding: 'utf8', env })
  t.after(() => {
    run('teardown')
    rmSync(dir, { recursive: true, force: true })
  })
  execFileSync('git', ['init', '-q', dir])
  mkdirSync(join(dir, '.claude'))
  writeFileSync(
    join(dir, '.claude', 'workflow.json'),
    JSON.stringify({ devServer: { command: serve('app'), basePort: 38100 }, componentLibrary: { command: serve('library'), basePort: 38200 } }),
  )
  const port = (...args) => JSON.parse(run('info', ...args).stdout).port
  const body = async (p) => (await fetch(`http://localhost:${p}/`)).text()
  assert.match(run('start').stdout, /healthy: /)
  assert.match(run('start', 'library').stdout, /healthy: /)
  assert.equal(await body(port()), 'app')
  assert.equal(await body(port('library')), 'library')
  run('stop')
  await assert.rejects(body(port()))
  assert.equal(await body(port('library')), 'library')
  run('teardown')
  await assert.rejects(body(port('library')), 'teardown stops the library too')
})

test('a repo with no library says which setting is missing', (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dev-server-test-')))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  execFileSync('git', ['init', '-q', dir])
  mkdirSync(join(dir, '.claude'))
  writeFileSync(join(dir, '.claude', 'workflow.json'), JSON.stringify({ devServer: { command: 'true' } }))
  const r = spawnSync('bash', [script, 'start', 'library'], { cwd: dir, encoding: 'utf8' })
  assert.equal(r.status, 1)
  assert.match(r.stderr, /componentLibrary\.command missing/)
})
