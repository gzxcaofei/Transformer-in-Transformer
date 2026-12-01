import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { makeStore } from '../src/store/store.js'
import { saveSettings } from '../src/store/settings.js'
import { createPreStepHandler } from '../src/host/pre-step.js'
import { confirmPending } from '../src/host/pending.js'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dialectic-prestep-'))
const store = makeStore(dir)
store.saveKb({
  source: 'mock',
  model: 'lexical-v1',
  chunks: [
    '概念本源地规定人类经验的可能性和特性。概念不是从经验中抽取出来的类。',
    '经验之所以可能，是因为概念已经先行规定了它。规定是概念与经验之间的中介。',
    '精神是意识的真理。意识的对象是感性确定性。精神通过回忆达到自身。'
  ]
})
saveSettings(dir, { srl: null, enabled: true })
const sessions = {
  get() {
    return { header: { origin: undefined } }
  }
}
const ctx = {
  get(name) {
    if (name === 'sessions') return sessions
    return null
  }
}
const handler = createPreStepHandler({ ctx, config: { storageDir: dir }, store })
function autoConfirm() {
  const timer = setInterval(() => {
    if (store.loadPending()) {
      clearInterval(timer)
      confirmPending(store, 'record')
    }
  }, 50)
  return timer
}
const message = {
  id: 'm1',
  role: 'user',
  source: { kind: 'user' },
  content: [{ type: 'text', text: '概念本源地规定人类经验的可能性和特性。这句话是什么意思' }]
}
const decision = { kind: 'enter', messages: [message] }
const next = async () => decision
autoConfirm()
const out = await handler({
  agent: { id: 'session-test' },
  step: 1,
  turn: 1,
  signal: new AbortController().signal,
  messages: [message]
}, next)
if (out.kind !== 'enter') throw new Error('expected enter decision')
const tableMessage = out.messages.find(message => message.source?.kind === 'dialectic-audit')
if (!tableMessage) throw new Error('missing dialectic context message')
const userText = out.messages[0].content.map(block => block.text || '').join('\n')
const text = tableMessage.content.map(block => block.text || '').join('\n')
console.log('injected', {
  hasMarker: text.includes('[table27'),
  userHasMarker: userText.includes('[table27'),
  length: text.length,
  lines: text.split('\n').length,
  matrixCells: store.loadMatrix()?.cells?.length,
  telemetry: store.readJsonl(store.root + '/telemetry.jsonl').slice(-1)
})
if (!text.includes('[table27')) throw new Error('table27 missing from context message')
if (userText.includes('[table27')) throw new Error('table27 leaked into the user message')
if (store.loadMatrix()?.cells?.length !== 27) throw new Error('matrix was not written')

const again = await handler({
  agent: { id: 'session-test' },
  step: 1,
  turn: 1,
  signal: new AbortController().signal,
  messages: out.messages
}, async () => ({ kind: 'enter', messages: out.messages }))
if (again.messages.filter(message => message.source?.kind === 'dialectic-audit').length !== 1) {
  throw new Error('table context was injected twice')
}

saveSettings(dir, { enabled: false })
const disabled = await handler({
  agent: { id: 'session-test' },
  step: 1,
  turn: 1,
  signal: new AbortController().signal,
  messages: [message]
}, next)
if (disabled.messages[0].content.length !== 1) throw new Error('disabled plugin must not inject')
console.log('disabled ok')

saveSettings(dir, { enabled: true })
const metaMessage = {
  id: 'm-meta',
  role: 'user',
  source: { kind: 'user' },
  content: [{ type: 'text', text: 'Settings → Plugins → 辩证检验，显示 Unexpected token JSON 错误' }]
}
const metaOut = await handler({
  agent: { id: 'session-test' },
  step: 1,
  turn: 1,
  signal: new AbortController().signal,
  messages: [metaMessage]
}, async () => ({ kind: 'enter', messages: [metaMessage] }))
if (metaOut.messages[0].content.length !== 1) throw new Error('meta question must not inject table27')
console.log('meta skip ok')

saveSettings(dir, { enabled: true })
const secondMessage = {
  id: 'm2',
  role: 'user',
  source: { kind: 'user' },
  content: [{ type: 'text', text: '精神是意识的真理吗？精神和意识是什么关系' }]
}
setTimeout(() => {
  const timer = setInterval(() => {
    if (store.loadPending()) {
      clearInterval(timer)
      confirmPending(store, 'record')
    }
  }, 50)
}, 0)
const confirmed = await handler({
  agent: { id: 'session-test' },
  step: 1,
  turn: 2,
  signal: new AbortController().signal,
  messages: [secondMessage]
}, async () => ({ kind: 'enter', messages: [secondMessage] }))
const confirmedTable = confirmed.messages.find(message => message.source?.kind === 'dialectic-audit')
const confirmedText = confirmedTable ? confirmedTable.content.map(block => block.text || '').join('\n') : ''
console.log('confirmed', {
  pending: Boolean(store.loadPending()),
  matrixVersion: store.loadMatrix()?.version,
  injectedLines: confirmedText.split('\n').length,
  hasNewClaim: confirmedText.includes('精神')
})
if (store.loadPending()) throw new Error('confirmed pending was not cleared')
if (store.loadMatrix()?.version !== 2) throw new Error('confirmed matrix was not committed')

