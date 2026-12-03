import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import test from 'node:test'
import { createSrlService, resolveShell } from '../src/host/srl-service.js'
import { tempDir } from './helpers.js'

test('the start script resolves a shell that exists', () => {
  const shell = resolveShell()
  assert.equal(typeof shell, 'string')
  assert.ok(shell.length > 0)
  // PATH names are allowed only as the last resort; absolute paths must exist.
  if (shell !== 'sh' && shell !== 'powershell.exe') assert.equal(fs.existsSync(shell), true, shell)
})

test('an already running local service is adopted instead of spawned', async t => {
  const server = http.createServer((req, res) => {
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({ ok: true, engines: ['nltp', 'stanza'] }))
  })
  t.after(() => { server.close(); server.closeAllConnections() })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const endpoint = `http://127.0.0.1:${server.address().port}`
  const manager = createSrlService({ storageDir: tempDir(), endpoint })
  t.after(() => manager.dispose())
  for (let i = 0; i < 40 && manager.status().state !== 'running'; i += 1) {
    await new Promise(resolve => setTimeout(resolve, 25))
  }
  assert.equal(manager.status().state, 'running')
  const status = await manager.start()
  assert.equal(status.state, 'running')
  assert.equal(typeof status.logPath, 'string')
  assert.equal(status.reason, '')
  assert.equal(status.exitCode, null)
  await manager.stop()
  assert.equal(manager.status().state, 'stopped')
})
