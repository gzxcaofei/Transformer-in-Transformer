import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { makeStore } from '../src/store/store.js'
import { saveSettings } from '../src/store/settings.js'
import { registerUiRoutes } from '../src/host/ui-routes.js'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dialectic-ui-'))
const store = makeStore(dir)
store.saveKb({
  source: 'mock',
  chunks: [
    '概念本源地规定人类经验的可能性和特性。概念不是从经验中抽取出来的类。',
    '经验之所以可能，是因为概念已经先行规定了它。规定是概念与经验之间的中介。'
  ]
})
store.appendKbHistory({ at: new Date().toISOString(), version: 1, kb: store.loadKb() })
saveSettings(dir, { srl: null })

const routes = []
const webServer = {
  register(definition) {
    routes.push(definition)
    return () => {}
  },
  getOrigin() {
    return 'http://test'
  }
}
const session = {
  id: 'session-1',
  header: { id: 'session-1', createdAt: Date.now(), isSeeded: false },
  deriveMessages() {
    return [{
      role: 'user',
      source: { kind: 'user' },
      content: [{ type: 'text', text: '概念本源地规定人类经验的可能性和特性。这句话是什么意思' }]
    }]
  }
}
const sessions = {
  list: () => [session],
  get: id => (id === 'session-1' ? session : undefined)
}
const persistedSession = {
  id: 'persisted-1',
  header: { id: 'persisted-1', createdAt: Date.now() - 1000, isSeeded: false },
  deriveMessages() {
    return [{
      role: 'user',
      source: { kind: 'user' },
      content: [{ type: 'text', text: '精神是意识的真理吗？精神和意识是什么关系' }]
    }]
  }
}
const sessionQuery = {
  listSessions: async () => [{ header: persistedSession.header }],
  readTitle: async () => ({ title: '历史会话' }),
  inspectSession: async (_id, read) => read(persistedSession)
}
const ctx = {
  get(name) {
    if (name === 'webServer') return webServer
    if (name === 'sessions') return sessions
    if (name === 'sessionQuery') return sessionQuery
    return null
  },
  effect(callback) {
    const dispose = callback()
    return typeof dispose === 'function' ? dispose : () => {}
  }
}
registerUiRoutes(ctx, { storageDir: dir }, store)
const byPath = new Map(routes.map(route => [route.path, route.handler]))

async function call(routePath, body, method = 'POST') {
  const handler = byPath.get(`/api/dialectic-audit/${routePath}`)
  if (!handler) throw new Error(`missing route ${routePath}`)
  let payload = ''
  const res = {
    statusCode: 0,
    setHeader() {},
    end(value) { payload = value }
  }
  const req = Readable.from([Buffer.from(JSON.stringify(body || {}))])
  req.method = method
  await handler(req, res)
  return { status: res.statusCode, body: JSON.parse(payload || '{}') }
}

const state = await call('state', {}, 'GET')
console.log('state', { sessions: state.body.sessions?.length, files: state.body.kbHistory?.length })
if (state.body.sessions?.length !== 2) throw new Error('expected live + persisted sessions')
if (!state.body.sessions.some(item => item.id === 'persisted-1' && item.live === false)) {
  throw new Error('persisted session not exposed')
}

const update = await call('update', { items: ['session:session-1'] })
console.log('update', update.status, update.body)
if (!update.body.ok || !update.body.needPopup) throw new Error('initial update must popup')
if (!(await call('confirm', { action: 'record' })).body.ok) throw new Error('initial confirm failed')
if (store.readHistory().length !== 1) throw new Error('update did not write history')
if (store.loadLastAction()?.kind !== 'update') throw new Error('update timestamp missing')

const persistedUpdate = await call('update', { items: ['session:persisted-1'] })
if (!persistedUpdate.body.ok || !persistedUpdate.body.needPopup) throw new Error('persisted update failed')
if (!(await call('confirm', { action: 'record' })).body.ok) throw new Error('persisted confirm failed')
if (store.readHistory().length !== 2) throw new Error('persisted update did not write history')

const rollback = await call('rollback', { items: ['session:session-1'] })
console.log('rollback', rollback.status, rollback.body)
if (!rollback.body.ok) throw new Error('rollback failed')
if (store.loadLastAction()?.kind !== 'rollback') throw new Error('rollback timestamp missing')

const reset = await call('reset', {})
console.log('reset', reset.status, reset.body)
const matrix = store.loadMatrix()
if (!reset.body.ok || matrix?.cells?.length !== 27) throw new Error('reset failed')
if (matrix.cells.some(cell => cell.value)) throw new Error('reset left values')
