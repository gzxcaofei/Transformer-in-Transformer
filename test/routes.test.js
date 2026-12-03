import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createRoutes } from '../src/host/routes.js'
import { questionsOf, readQuestions } from '../src/host/sessions.js'
import { ask, DIALOGUE, makeService, values } from './helpers.js'

const message = (role, text, kind) => ({ id: `${role}-${text}`, role, source: { kind: kind || 'model' }, content: [{ type: 'text', text }] })
const live = {
  id: 'live-1',
  header: { createdAt: 2000 },
  deriveMessages: () => [message('user', DIALOGUE[0], 'user'), message('assistant', '算法承载伦理。'), message('user', DIALOGUE[1], 'user')]
}
const empty = { id: 'empty', header: { createdAt: 3000 }, deriveMessages: () => [] }
const child = { id: 'child', header: { createdAt: 2500, origin: 'subagent' }, deriveMessages: () => [message('user', 'x', 'user')] }
const stored = [message('user', '资本如何支配劳动？', 'user')]

function setup(overrides = {}) {
  const { service, store, dir } = makeService()
  const services = {
    sessions: { list: () => [live, empty, child], get: id => [live, empty, child].find(item => item.id === id) },
    sessionTitle: { get: session => (session.id === 'live-1' ? { title: '算法伦理' } : undefined) },
    sessionQuery: {
      listSessions: async () => [
        { header: { id: 'old-1', createdAt: 1000 } },
        { header: { id: 'empty-old', createdAt: 1500 } },
        { header: { id: 'deleted-old', createdAt: 1600 } },
        { header: { id: 'meta-old', createdAt: 1700 } },
        { header: { id: 'live-1', createdAt: 2000 } },
        { header: { id: 'sub', createdAt: 10, origin: 'subagent' } }
      ],
      readTitleSnapshots: async () => [{ status: 'fulfilled', value: { title: { title: '资本与劳动' } } }],
      inspectSession: async (id, read) => {
        if (id === 'old-1') return read({ deriveMessages: () => stored })
        if (id === 'empty-old') return read({ deriveMessages: () => [] })
        if (id === 'meta-old') return read({ deriveMessages: () => [message('user', 'Settings → Plugins 报错', 'user')] })
        throw new Error('deleted')
      }
    },
    ...overrides
  }
  const routes = createRoutes({ get: name => services[name] }, { service, storageDir: dir })
  const call = async (path, body, query = '') => {
    const route = routes.find(item => item.path === `/api/transformer-in-transformer/${path}`)
    const request = new Request(`http://127.0.0.1${route.path}${query}`, body === undefined ? {} : { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) })
    const response = await route.fetch(request)
    return { status: response.status, body: await response.json() }
  }
  return { call, service, store, routes }
}

test('state lists live and stored sessions, without subagents and empty ones', async () => {
  const { call } = setup()
  const { body } = await call('state', undefined, '?fresh=1')
  // Meta/technical questions are conversations too: they stay selectable.
  assert.deepEqual(body.sessions.map(item => [item.id, item.live, item.title, item.turns]), [
    ['live-1', true, '算法伦理', 0],
    ['meta-old', false, 'Settings → Plugins 报错', 0],
    ['old-1', false, '资本与劳动', 0]
  ])
  assert.equal(body.version, 0)
  assert.equal(body.empty, true)
})

test('an uploaded DOCX is parsed for one update and nothing is kept', async () => {
  const { call, store } = setup()
  const bytes = readFileSync(new URL('./fixtures/sample.docx', import.meta.url))
  const update = await call('update', { name: 'sample.docx', data: bytes.toString('base64') })
  assert.equal(update.status, 200)
  assert.ok(update.body.confirm, 'the first table asks before it is written')
  assert.equal(store.corpus().length, 0, 'the uploaded text is not stored')
})

test('no table value ever reaches the panel', async () => {
  const { call, service } = setup()
  await ask(service, DIALOGUE[0], { sessionId: 'live-1' })
  const { body } = await call('state')
  assert.equal('cells' in body, false)
  assert.equal(JSON.stringify(body).includes('subject_reset'), false)
  assert.deepEqual(body.versions.map(item => [item.version, item.claimed, item.truth, item.current]), [[1, '伦理', '算法', true]])
  assert.equal(body.sessions.find(item => item.id === 'live-1').turns, 1)
})

test('every route owns its path: the host keys routes by the exact path', () => {
  const { routes } = setup()
  const paths = routes.map(item => item.path)
  assert.equal(new Set(paths).size, paths.length, paths.join(', '))
})

test('the optional SRL service is started and stopped from the panel', async () => {
  const { service, dir } = makeService()
  let starts = 0
  let stops = 0
  const manager = {
    start: async () => { starts += 1 },
    stop: async () => { stops += 1; return { state: 'stopped' } },
    status: () => ({ state: 'starting', endpoint: 'http://127.0.0.1:8002', port: 8002, detail: '' })
  }
  const routes = createRoutes({ get: () => undefined }, { service, storageDir: dir, srl: manager })
  const call = async (path, body) => {
    const route = routes.find(item => item.path === `/api/transformer-in-transformer/${path}`)
    const response = await route.fetch(new Request(`http://127.0.0.1${route.path}`, { method: 'POST', body: JSON.stringify(body) }))
    return { status: response.status, body: await response.json() }
  }
  const on = await call('srl', { enabled: true })
  assert.equal(on.status, 200)
  assert.equal(on.body.srl.enabled, true)
  assert.equal(service.settings().srl, 'nltp-stanza')
  assert.equal(starts, 1)
  const off = await call('srl', { enabled: false })
  assert.equal(off.status, 200)
  assert.equal(off.body.srl.enabled, false)
  assert.equal(service.settings().srl, null)
  assert.equal(stops, 1)
  const statusRoute = routes.find(item => item.path.endsWith('/srl-state') && item.methods[0] === 'GET')
  const statusBody = await (await statusRoute.fetch(new Request('http://127.0.0.1/api/transformer-in-transformer/srl-state'))).json()
  assert.equal(statusBody.srl.state, 'starting')
})

test('upload, update with confirmation, rollback, reset', async () => {
  const { call, store } = setup()
  const update = await call('update', { sessions: ['live-1', 'old-1'] }, '?lang=zh')
  assert.equal(update.status, 200)
  assert.ok(update.body.confirm.card.rows.length >= 6)
  assert.equal(store.turns().length, 0)
  const confirmed = await call('confirm', { id: update.body.confirm.id, accept: true })
  assert.equal(confirmed.body.action.kind, 'update')
  assert.equal(store.turns().length, 3)
  const before = await call('state')
  // live-1, meta-old (selectable but nothing written), old-1
  assert.deepEqual(before.body.sessions.map(item => item.turns), [2, 0, 1])
  const back = await call('rollback', { sessions: ['old-1'] })
  assert.equal(back.body.action.version, 2)
  const again = await call('rollback', { sessions: ['old-1'] })
  assert.deepEqual([again.status, again.body.code], [409, 'NOTHING_TO_ROLL_BACK'])
  const version = await call('rollback', { version: 1 })
  assert.equal(version.body.action.version, 1)
  const reset = await call('reset', {})
  assert.equal(reset.body.action.kind, 'reset')
  const after = await call('state')
  assert.deepEqual([after.body.version, after.body.versions.length, after.body.files.length], [0, 0, 0])
})

test('a deleted session is not offered, but its turn can still be rolled back', async () => {
  const { call, service } = setup()
  await ask(service, DIALOGUE[0], { sessionId: 'gone' })
  const { body } = await call('state', undefined, '?fresh=1')
  assert.equal(body.sessions.find(item => item.id === 'gone'), undefined)
  const back = await call('rollback', { sessions: ['gone'] })
  assert.equal(back.body.action.version, 0)
})

test('bad input is refused with a code, never with a stack', async () => {
  const { call } = setup()
  for (const [path, body, status, code] of [
    ['update', {}, 400, 'NO_SELECTION'],
    ['update', '{bad', 400, 'BAD_REQUEST'],
    ['update', [], 400, 'BAD_REQUEST'],
    ['update', { text: '  ' }, 400, 'NO_SELECTION'],
    ['update', { text: 5 }, 400, 'NO_SELECTION'],
    ['update', { text: 'x'.repeat(16 * 1024 * 1024 + 1) }, 413, 'TOO_LARGE'],
    ['confirm', { id: 'nope', accept: true }, 409, 'EXPIRED'],
    ['rollback', { sessions: ['nope'], files: [3, null] }, 409, 'NOTHING_TO_ROLL_BACK'],
    ['rollback', { version: -1 }, 409, 'NOTHING_TO_ROLL_BACK']
  ]) {
    const result = await call(path, body)
    assert.deepEqual([path, result.status, result.body], [path, status, { ok: false, code }])
  }
})

test('an unreadable session is reported as empty, not as a crash', async () => {
  const { call } = setup({ sessions: { list: () => [], get: () => undefined }, sessionQuery: { listSessions: async () => { throw new Error('disk') }, inspectSession: async () => { throw new Error('disk') } } })
  assert.equal((await call('state', undefined, '?fresh=1')).status, 200)
  assert.deepEqual((await call('update', { sessions: ['x'] })).body, { ok: false, code: 'NO_QUESTION' })
})

test('every route buffers its body and answers without caching', async () => {
  const { routes } = setup()
  for (const route of routes) assert.equal(route.requestBody, 'buffered')
  const response = await routes.find(item => item.path.endsWith('/state')).fetch(new Request('http://127.0.0.1/api/transformer-in-transformer/state'))
  assert.equal(response.headers.get('cache-control'), 'no-store')
})

test('sessions are read through whichever query the host offers', async () => {
  const events = { events: [{ type: 'user/message', data: stored[0] }, { type: 'turn/end', data: {} }, { type: 'assistant/message', data: { message: message('assistant', 'a') } }] }
  const expected = questionsOf(stored).map(item => item.text)
  for (const query of [{ inspectSession: async (_id, read) => read({ deriveMessages: () => stored }) }, { readSurface: async () => events }, { readSession: async () => events }]) {
    const rows = await readQuestions({ get: name => (name === 'sessionQuery' ? query : undefined) }, 'x')
    assert.deepEqual(rows.map(item => item.text), expected)
  }
  assert.deepEqual(await readQuestions({ get: () => undefined }, 'x'), [])
})

test('the reply attached to a question is the one before it', () => {
  const rows = questionsOf(live.deriveMessages())
  assert.deepEqual(rows.map(item => item.reply), ['', '算法承载伦理。'])
})

test('values keep their place after a panel round trip', async () => {
  const { call, service, store } = setup()
  await ask(service, DIALOGUE[0], { sessionId: 'live-1' })
  const before = values(store.loadTable())
  await call('state')
  assert.deepEqual(values(store.loadTable()), before)
})
