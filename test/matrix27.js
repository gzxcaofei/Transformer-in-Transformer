import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { makeStore } from '../src/store/store.js'
import { executeTable, table27 } from '../src/host/table-service.js'
import { saveSettings } from '../src/store/settings.js'
import { confirmPending } from '../src/host/pending.js'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dialectic-matrix-'))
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
saveSettings(dir, { srl: null })
const config = { storageDir: dir }
const first = await executeTable({
  store,
  config,
  question: '概念本源地规定人类经验的可能性和特性。这句话是什么意思',
  sessionId: 'session-a'
})
if (!first.needPopup) throw new Error('initial table must popup')
if (!confirmPending(store, 'record').ok) throw new Error('initial confirm failed')
const firstMatrix = store.loadMatrix()
const second = await executeTable({
  store,
  config,
  question: '精神是意识的真理吗？精神和意识是什么关系',
  sessionId: 'session-b'
})
const secondMatrix = store.loadMatrix()
console.log('first', {
  needPopup: first.needPopup,
  version: firstMatrix.version,
  total: firstMatrix.cells.length,
  filled: firstMatrix.cells.filter(cell => cell.value).length,
  distinctValues: new Set(firstMatrix.cells.map(cell => cell.value)).size,
  distinctByCircle: Object.fromEntries(['question', 'memory', 'presentation'].map(circle => [
    circle,
    new Set(firstMatrix.cells.filter(cell => cell.circle === circle).map(cell => cell.value)).size
  ]))
})
console.log('second', {
  needPopup: second.needPopup,
  reason: second.reason,
  pendingMatrixVersion: secondMatrix.version,
  pending: Boolean(store.loadPending()),
  change: second.change
})
if (!first.needPopup) throw new Error('first table must popup')
if (!second.needPopup) throw new Error('second table must popup on a structural core change')
if (!store.loadPending()) throw new Error('popup decision must create a pending record')
const confirmed = confirmPending(store, 'record')
if (!confirmed.ok) throw new Error('confirm failed')
const committed = store.loadMatrix()
console.log('committed', { version: committed.version, total: committed.cells.length, history: store.readHistory().length })
console.log('table27 circles', Object.keys(table27(committed)))
console.log('sample', committed.cells.filter(cell => cell.circle === 'memory').slice(0, 3))
