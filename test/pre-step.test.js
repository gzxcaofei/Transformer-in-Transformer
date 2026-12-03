import assert from 'node:assert/strict'
import test from 'node:test'
import { apply } from '../index.js'
import { createConfirm, describeEvidence } from '../src/host/confirm.js'
import { createPreStepHandler, TABLE_SOURCE, lastExchange } from '../src/host/pre-step.js'
import { saveSettings } from '../src/store/settings.js'
import { isEmptyTable } from '../src/core/table.js'
import { makeService, tempDir } from './helpers.js'

const user = (text, id = 'm1') => ({ id, role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] })
const agentOf = (extra = {}) => ({ id: 's1', session: { id: 's1', header: {}, deriveMessages: () => extra.messages || [], ...extra.session } })

function host({ answer = 'accept', settings = {}, agent = agentOf() } = {}) {
  const { service, store, dir } = makeService(settings)
  const asked = []
  const confirm = {
    async ask(request) {
      asked.push(request)
      return typeof answer === 'function' ? answer(request) : answer
    }
  }
  const handler = createPreStepHandler({ ctx: { get: () => null }, service, confirm })
  const run = (messages, { step = 1, signal = new AbortController().signal, decision } = {}) =>
    handler({ agent, messages, turn: 1, step, signal }, async () => decision || { kind: 'enter', messages, startsRequestSeries: true })
  return { run, asked, store, service, dir }
}
const injected = decision => decision.messages.filter(message => message.source?.kind === TABLE_SOURCE)

test('question -> ruling -> table after the question and its contexts, nothing else changed', async () => {
  const { run, asked, store } = host()
  const question = user('伦理如何规范算法？')
  const context = { id: 'c', role: 'user', source: { kind: 'system' }, content: [{ type: 'text', text: 'context' }] }
  const out = await run([question, context])
  assert.equal(asked.length, 1)
  assert.equal(out.startsRequestSeries, true, 'other fields of the decision survive')
  assert.equal(out.messages.length, 3)
  assert.equal(out.messages[0], question, 'the user message is the same object')
  assert.equal(out.messages[1], context)
  const table = out.messages[2]
  assert.equal(table.source.kind, TABLE_SOURCE)
  assert.equal(table.source.form, 'notice')
  assert.ok(table.source.summary.length <= 120)
  assert.equal(table.role, 'user')
  assert.match(table.content[0].text, /^<table27 v="1">\nQ\|检验\|X\|主词=伦理 /)
  assert.equal(store.turns()[0].messageId, 'm1')
  assert.equal(store.turns()[0].decision, 'accept')
})

test('silent when the human has nothing to decide', async () => {
  const { run, asked } = host()
  await run([user('伦理如何规范算法？')])
  const out = await run([user('算法的偏见来自哪里？', 'm2')])
  assert.equal(asked.length, 1)
  assert.equal(injected(out).length, 1)
  assert.match(injected(out)[0].content[0].text, /^<table27 v="2">/)
})

for (const answer of ['reject', 'skip', 'unattended', 'aborted']) {
  test(`${answer}: the question passes unchanged and the table stays empty`, async () => {
    const { run, store } = host({ answer })
    const messages = [user('伦理如何规范算法？')]
    const out = await run(messages)
    assert.equal(injected(out).length, 0)
    assert.deepEqual(out.messages, messages)
    assert.equal(isEmptyTable(store.loadTable()), true)
    assert.equal(store.rulings().length, answer === 'reject' ? 1 : 0)
  })
}

test('unattended runs may be configured to accept', async () => {
  const { run, store } = host({ answer: 'unattended', settings: { unattended: 'accept' } })
  assert.equal(injected(await run([user('伦理如何规范算法？')])).length, 1)
  assert.equal(store.turns().length, 1)
})

test('passes through: later steps, rejected steps, aborted turns, subagents, no user message', async () => {
  const on = host()
  assert.equal(injected(await on.run([user('伦理如何规范算法？')], { step: 2 })).length, 0)
  assert.deepEqual(await on.run([user('伦理如何规范算法？')], { decision: { kind: 'reject' } }), { kind: 'reject' })
  const controller = new AbortController()
  controller.abort()
  assert.equal(injected(await on.run([user('伦理如何规范算法？')], { signal: controller.signal })).length, 0)
  assert.equal(injected(await on.run([{ ...user('x'), source: { kind: 'goal' } }])).length, 0)
  // No gate: a technical question is computed like any other.
  assert.equal(injected(await on.run([user('帮我修复这个按钮的报错')])).length, 1)
  assert.equal(on.asked.length, 1)

  const child = host({ agent: { id: 'c', session: { id: 'c', header: { origin: 'subagent' }, deriveMessages: () => [] } } })
  assert.equal(injected(await child.run([user('伦理如何规范算法？')])).length, 0)
})

const EVIDENCE = {
  question: '伦理如何规范算法？',
  claimed: '伦理',
  truth: '算法',
  relation: 'attribute-of',
  subjectShare: 0.8,
  confidence: 0.9,
  thresholds: { subjectShareMin: 0.6, relationConfidenceMin: 0.7 },
  scores: { truth: 1, claimed: 0.8 },
  triples: [],
  engine: 'builtin',
  change: { core: [], score: 0 }
}

test('the host question channel is asked, and its answer becomes the ruling', async () => {
  const asked = []
  const channel = {
    ask: async request => {
      asked.push(request)
      return { answers: [{ id: 'transformer-in-transformer', selected: ['写入'] }] }
    }
  }
  const confirm = createConfirm({ get: () => null }, () => channel)
  assert.equal(await confirm.ask({ agent: {}, evidence: EVIDENCE }), 'accept')
  assert.equal(asked.length, 1)
  assert.equal(asked[0].questions[0].options.length, 2)
  assert.equal(asked[0].questions[0].header, 'Transformer in Transformer')
})

test('an unanswered dialog is a skip, a chosen refusal is a reject', async () => {
  const build = selected => createConfirm({ get: () => null }, () => ({ ask: async () => ({ answers: [{ id: 'transformer-in-transformer', selected }] }) }))
  assert.equal(await build([]).ask({ agent: {}, evidence: EVIDENCE }), 'skip')
  assert.equal(await build(['不写入']).ask({ agent: {}, evidence: EVIDENCE }), 'reject')
})

test('without an injected channel the ruling is unattended, never a silent skip', async () => {
  // ctx.get() throws for a service the plugin did not inject; the old code let
  // that error fall through as "skip", so the first table was never written.
  const confirm = createConfirm({ get: () => { throw new Error('cannot get property "userQuestions" without inject') } })
  assert.equal(await confirm.ask({ agent: {}, evidence: EVIDENCE }), 'unattended')
})

test('never injected twice', async () => {
  const { run } = host()
  const first = await run([user('伦理如何规范算法？')])
  const second = await run(first.messages)
  assert.equal(injected(second).length, 1)
})

test('a failure inside the plugin never costs the answer', async () => {
  const { service, store } = makeService()
  const handler = createPreStepHandler({ ctx: {}, service: { ...service, draft: () => { throw new Error('boom') } }, confirm: {} })
  const messages = [user('伦理如何规范算法？')]
  const out = await handler({ agent: agentOf(), messages, step: 1, turn: 1, signal: new AbortController().signal }, async () => ({ kind: 'enter', messages }))
  assert.deepEqual(out.messages, messages)
  assert.match(store.readLog().at(-1).error, /boom/)
})

test('the last reply is the assistant text after the previous question', () => {
  const text = (role, value, kind) => ({ role, source: kind ? { kind } : { kind: 'model' }, content: [{ type: 'text', text: value }] })
  const session = { deriveMessages: () => [text('user', 'q1', 'user'), text('assistant', 'a1'), text('user', 'q2', 'user'), text('user', 'ctx', 'transformer-in-transformer'), text('assistant', 'a2'), text('assistant', 'a3')] }
  assert.equal(lastExchange(session).reply, 'a2\na3')
})

test('"为什么？" continues the topic only right after it', async () => {
  const messages = []
  const { run, store } = host({ agent: agentOf({ messages }) })
  await run([user('伦理如何规范算法？', 'm1')])
  messages.push(user('伦理如何规范算法？', 'm1'))
  assert.equal(injected(await run([user('为什么？', 'm2')])).length, 1)
  messages.push(user('为什么？', 'm2'), user('帮我打包文件', 'm3'))
  assert.equal(injected(await run([user('为什么？', 'm4')])).length, 0)
  assert.equal(store.turns().length, 2)
})

test('the ruling goes through the host question channel', async () => {
  const calls = []
  const ctx = { get: name => (name === 'userQuestions' ? { ask: async request => { calls.push(request); return { answers: [{ id: 'transformer-in-transformer', selected: [request.questions[0].options[0].label] }] } } } : null) }
  const { service } = makeService()
  const draft = await service.draft({ question: '伦理如何规范算法？', sessionId: 's' })
  const agent = agentOf()
  const signal = new AbortController().signal
  assert.equal(await createConfirm(ctx).ask({ agent, evidence: service.evidence(draft), signal }), 'accept')
  const [request] = calls
  assert.equal(request.agent, agent)
  assert.equal(request.signal, signal)
  assert.equal(request.questions.length, 1)
  assert.match(request.questions[0].question, /“伦理”.*“算法”/)
  for (const fact of ['主位占比 1.00', '关系置信', 'attribute-of', '规范(伦理→算法)', '变动分数']) assert.ok(request.questions[0].detail.includes(fact), fact)
  assert.deepEqual(request.questions[0].options.map(option => option.label), ['采纳修正', '保持原样'])
})

test('second option, skip, dismissal and missing channel are told apart', async () => {
  const { service } = makeService()
  const evidence = service.evidence(await service.draft({ question: '伦理如何规范算法？', sessionId: 's' }))
  const withAnswer = fn => createConfirm({ get: name => (name === 'userQuestions' ? { ask: fn } : null) }).ask({ agent: agentOf(), evidence, signal: new AbortController().signal })
  assert.equal(await withAnswer(async () => ({ answers: [{ id: 'transformer-in-transformer', selected: ['保持原样'] }] })), 'reject')
  assert.equal(await withAnswer(async () => ({ answers: [{ id: 'transformer-in-transformer', selected: [] }] })), 'skip')
  assert.equal(await withAnswer(async () => { throw Object.assign(new Error('x'), { code: 'ASK_CANCELLED' }) }), 'skip')
  assert.equal(await withAnswer(async () => { throw Object.assign(new Error('x'), { code: 'NO_PROVIDER' }) }), 'unattended')
  assert.equal(await createConfirm({ get: () => null }).ask({ evidence }), 'unattended')
  const nobody = { get: name => (name === 'userQuestions' ? { ask: () => new Promise(() => {}) } : { hasLiveClient: () => false }) }
  assert.equal(await createConfirm(nobody).ask({ evidence }), 'unattended')
})

test('first table without an inversion asks whether to write, not whether to correct', async () => {
  const { service } = makeService()
  const card = describeEvidence(service.evidence(await service.draft({ question: '什么是承认？', sessionId: 's' })), 'zh')
  assert.match(card.question, /首次建表/)
  assert.equal(card.accept, '写入')
  const english = describeEvidence(service.evidence(await service.draft({ question: 'How does ethics regulate algorithms?', sessionId: 's' })), 'en')
  assert.match(english.question, /"ethics".*"algorithms"/)
  assert.equal(english.accept, 'Adopt correction')
})

test('a route the host refuses does not stop the others from mounting', () => {
  const routes = []
  const uiCtx = {
    get: () => null,
    effect: fn => fn(),
    connection: { fetch: { register: route => {
      if (route.path.endsWith('/reset')) throw new Error('exact Fetch route is already registered')
      routes.push(route)
    } } }
  }
  const ctx = { on: () => () => {}, get: () => null, effect: fn => fn(), inject: (names, callback) => callback(uiCtx) }
  apply(ctx, { storageDir: tempDir(), srlEndpoint: 'http://127.0.0.1:9' })
  assert.deepEqual(routes.map(route => route.path.split('/').pop()).sort(), ['confirm', 'rollback', 'srl', 'srl-state', 'state', 'update'])
})

test('the panel routes are served on the host web server', async () => {
  const registrations = []
  const uiCtx = {
    get: () => null,
    effect: fn => fn(),
    webServer: { register: options => { registrations.push(options); return () => {} } }
  }
  const ctx = { on: () => () => {}, get: () => null, effect: fn => fn(), inject: (names, callback) => callback(uiCtx) }
  apply(ctx, { storageDir: tempDir(), srlEndpoint: 'http://127.0.0.1:9' })
  // One exact registration per route, on the host web server.
  assert.equal(registrations.length, 7)
  for (const item of registrations) {
    assert.equal(item.kind, 'exact')
    assert.equal(item.auth, 'required')
  }
  assert.deepEqual(registrations.map(item => item.path).sort(), [
    '/api/transformer-in-transformer/confirm', '/api/transformer-in-transformer/reset',
    '/api/transformer-in-transformer/rollback', '/api/transformer-in-transformer/srl',
    '/api/transformer-in-transformer/srl-state', '/api/transformer-in-transformer/state',
    '/api/transformer-in-transformer/update'
  ])
  const status = registrations.find(item => item.path === '/api/transformer-in-transformer/srl-state')
  const res = { statusCode: 0, headers: {}, setHeader(name, value) { this.headers[name] = value }, end(body) { this.body = body } }
  await status.handler({ method: 'GET', url: '/api/transformer-in-transformer/srl-state', headers: {} }, res)
  assert.equal(res.statusCode, 200)
  assert.equal(res.headers['content-type'].includes('application/json'), true)
  const body = JSON.parse(res.body)
  assert.equal(body.ok, true)
  assert.equal(typeof body.srl, 'object')
})

test('apply never reads a service by property without inject', () => {
  // Cordis throws on plain property access for a service it did not inject; an
  // unguarded ctx.connection read used to kill the whole plugin at load.
  const ctx = new Proxy({
    on: () => () => {},
    effect: fn => fn(),
    get: () => null,
    inject: () => {}
  }, {
    get(target, name) {
      if (name in target) return target[name]
      throw new Error(`cannot get property "${String(name)}" without inject`)
    }
  })
  assert.doesNotThrow(() => apply(ctx, { storageDir: tempDir(), srlEndpoint: 'http://127.0.0.1:9' }))
})

test('apply registers the kernel and the session reclaimer, no tool, no prompt; routes follow the connection service', () => {
  const events = []
  const routes = []
  const injects = []
  const forbidden = name => new Proxy({}, { get() { throw new Error(`${name} must not be used`) } })
  const uiCtx = { get: () => null, effect: fn => fn(), connection: { fetch: { register: route => { routes.push(route); return async () => {} } } } }
  const ctx = {
    tools: forbidden('tools'), systemPrompt: forbidden('systemPrompt'), llm: forbidden('llm'),
    on: event => { events.push(event); return () => {} },
    get: () => null,
    effect: fn => fn(),
    inject: (names, callback) => { injects.push(names); callback(uiCtx) }
  }
  apply(ctx, { storageDir: tempDir(), srlEndpoint: 'http://127.0.0.1:9' })
  assert.deepEqual(events, ['agent/pre-step', 'session/disposed', 'internal/service', 'internal/service'])
  assert.deepEqual(injects, [['userQuestions'], ['webServer'], ['connection']])
  assert.deepEqual(routes.map(route => `${route.methods[0]} ${route.path}`).sort(), [
    'GET /api/transformer-in-transformer/srl-state', 'GET /api/transformer-in-transformer/state', 'POST /api/transformer-in-transformer/confirm', 'POST /api/transformer-in-transformer/reset', 'POST /api/transformer-in-transformer/rollback',
    'POST /api/transformer-in-transformer/srl', 'POST /api/transformer-in-transformer/update'
  ])
  // A host without a browser carrier still gets the kernel.
  const bare = []
  apply({ on: event => bare.push(event), get: () => null }, undefined ?? { storageDir: tempDir() })
  assert.deepEqual(bare, ['agent/pre-step', 'session/disposed', 'internal/service', 'internal/service'])
})
