import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import test from 'node:test'
import { evaluate } from '../src/core/pipeline.js'
import { listSrlProviders, providerState, providerSyntax, registerNltpStanzaHttpProvider, registerSrlProvider } from '../src/semantic/srl.js'

// Payloads recorded from semantic/srl_server.py with the real engines.
const RECORDED = Object.fromEntries(Object.entries(JSON.parse(fs.readFileSync(new URL('./fixtures/engine-payloads.json', import.meta.url), 'utf8'))).map(([question, payload]) => [question, {
  ...payload,
  sentences: payload.sentences.map(sentence => ({
    ...sentence,
    tokens: sentence.tokens.map(([id, text, upos, head, deprel, start, end]) => ({ id, text, upos, head, deprel, start, end }))
  }))
}]))

const ENGINE_CASES = [
  // N-LTP marks this subject A2; the dependency SBV decides
  ['伦理如何规范算法？', 'nltp', '伦理', '算法', true],
  ['算法如何被伦理规范？', 'nltp', '算法', '算法', false],
  ['社会存在决定社会意识是什么意思？', 'nltp', '社会存在', '社会意识', true],
  ['什么是承认？', 'nltp', '承认', '承认', false],
  ['货币为什么能够作为一般等价物？', 'nltp', '货币', '货币', false],
  ['知性试图用整体性的规律来解释对象，但它在一开始解释的实际上就是它自己？', 'nltp', '知性', '对象', true],
  ['How does ethics regulate algorithms?', 'stanza', 'ethics', 'algorithms', true],
  ['Why does the understanding explain only itself when it explains its objects?', 'stanza', 'understanding', 'object', true],
  ['What is recognition?', 'stanza', 'recognition', 'recognition', false],
  ['Who is responsible for algorithmic decisions?', 'stanza', 'decisions', 'decisions', false],
  ['Inwiefern bestimmt das gesellschaftliche Sein das Bewusstsein?', 'stanza', 'Sein', 'Bewusstsein', true],
  ['Woher kommt die Voreingenommenheit der Algorithmen?', 'stanza', 'Voreingenommenheit', 'Algorithmen', false],
  ['Wie werden Algorithmen durch die Ethik reguliert?', 'stanza', 'Algorithmen', 'Algorithmen', false]
]
for (const [question, engine, claimed, truth, detected] of ENGINE_CASES) {
  test(`${engine}: ${question}`, () => {
    const result = evaluate({ question, syntax: RECORDED[question], sessionId: 's' })
    assert.equal(result.engine, engine)
    assert.deepEqual([result.reading.claimed, result.reading.truth, result.reading.detected], [claimed, truth, detected])
  })
}

test('N-LTP: the bearer inside a complement and a coordinated predicate', () => {
  const complement = evaluate({ question: '伦理要求算法透明、数据公正。', syntax: RECORDED['伦理要求算法透明、数据公正。'], sessionId: 's' })
  assert.equal(complement.reading.claimed, '伦理')
  assert.ok(complement.clauses.some(clause => clause.poss.some(([owner, owned]) => owner === '算法' && owned === '透明')))
  const serial = evaluate({ question: '伦理规范算法并约束数据。', syntax: RECORDED['伦理规范算法并约束数据。'], sessionId: 's' })
  assert.deepEqual(serial.clauses.map(clause => [clause.pred, clause.subj, clause.obj]), [['规范', ['伦理'], ['算法']], ['约束', ['伦理'], ['数据']]])
})

test('an empty or foreign payload falls back to the built-in parser', () => {
  for (const syntax of [null, {}, { engine: 'nltp', sentences: [] }, { engine: 'x', sentences: [{ text: 'y', tokens: [] }] }]) {
    const result = evaluate({ question: '伦理如何规范算法？', syntax, sessionId: 's' })
    assert.equal(result.engine, 'builtin')
    assert.equal(result.reading.truth, '算法')
  }
})

test('a slow or broken provider rests and never throws', async () => {
  const errors = []
  registerSrlProvider('broken', { analyze: async () => { throw new Error('down') } })
  assert.equal(await providerSyntax('broken', 'x', 'zh', { onError: error => errors.push(error.message) }), null)
  assert.deepEqual(errors, ['down'])
  assert.equal(providerState('broken', 'zh'), 'resting')
  assert.equal(providerState('broken', 'de'), 'ready', 'an engine rests per language')
  assert.equal(await providerSyntax('broken', 'x', 'zh', { onError: () => errors.push('again') }), null)
  assert.equal(errors.length, 1, 'a resting provider is not called')

  // AbortSignal.timeout does not hold the event loop; a host process does.
  const keepAlive = setInterval(() => {}, 1000)
  const warmed = []
  registerSrlProvider('slow', { analyze: ({ signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))), warm: lang => { warmed.push(lang) } })
  const started = Date.now()
  assert.equal(await providerSyntax('slow', 'x', 'zh', { budget: 60 }), null)
  assert.ok(Date.now() - started < 1000)
  assert.deepEqual(warmed, ['zh'])
  assert.equal(await providerSyntax('missing', 'x', 'zh'), null)
  clearInterval(keepAlive)
})

test('the HTTP router sends Chinese to N-LTP and Latin text to Stanza', async t => {
  const seen = []
  const server = http.createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = JSON.parse(Buffer.concat(chunks).toString() || '{}')
    seen.push([req.url, body.engine, body.lang])
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify(RECORDED[body.text]))
  })
  t.after(() => { server.close(); server.closeAllConnections() })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const dispose = registerNltpStanzaHttpProvider({ name: 'http-test', endpoint: `http://127.0.0.1:${server.address().port}/analyze` })
  assert.ok(listSrlProviders().includes('http-test'))
  assert.equal((await providerSyntax('http-test', '伦理如何规范算法？', 'zh')).engine, 'nltp')
  assert.equal((await providerSyntax('http-test', 'How does ethics regulate algorithms?', 'en')).engine, 'stanza')
  assert.deepEqual(seen, [['/analyze', 'nltp', 'zh'], ['/analyze', 'stanza', 'en']])
  dispose()
  assert.equal(listSrlProviders().includes('http-test'), false)
})
