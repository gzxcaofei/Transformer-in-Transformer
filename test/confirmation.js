import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { makeStore } from '../src/store/store.js'
import { executeTable } from '../src/host/table-service.js'
import { saveSettings } from '../src/store/settings.js'
import { confirmPending } from '../src/host/pending.js'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dialectic-confirm-'))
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

const cancelDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dialectic-confirm-cancel-'))
const cancelStore = makeStore(cancelDir)
cancelStore.saveKb(store.loadKb())
saveSettings(cancelDir, { srl: null })
const initialCancel = await executeTable({ store: cancelStore, config: { storageDir: cancelDir }, question: '概念本源地规定人类经验的可能性和特性。这句话是什么意思' })
if (!initialCancel.needPopup) throw new Error('initial cancel must popup')
if (!confirmPending(cancelStore, 'skip').ok) throw new Error('initial skip failed')
if (cancelStore.loadTable() !== null) throw new Error('initial skip left a table')
if (cancelStore.loadMatrix()?.cells?.some(cell => cell.value)) throw new Error('initial skip left matrix values')
console.log('initial cancel ok')

const first = await executeTable({ store, config, question: '概念本源地规定人类经验的可能性和特性。这句话是什么意思' })
if (!first.needPopup) throw new Error('initial table must popup')
if (!confirmPending(store, 'record').ok) throw new Error('initial confirm failed')
const firstTableId = store.loadTable().tableId
const firstVersion = store.loadMatrix().version
const second = await executeTable({ store, config, question: '精神是意识的真理吗？精神和意识是什么关系' })
if (!second.needPopup) throw new Error('expected popup')
console.log('pending', Boolean(store.loadPending()), second.reason)
const skipped = confirmPending(store, 'skip')
if (!skipped.ok) throw new Error('skip failed')
console.log('after skip', {
  tableRestored: store.loadTable().tableId === firstTableId,
  matrixRestored: store.loadMatrix().version === firstVersion,
  pending: Boolean(store.loadPending())
})
if (store.loadTable().tableId !== firstTableId) throw new Error('skip did not restore table')
if (store.loadMatrix().version !== firstVersion) throw new Error('skip did not restore matrix')

const third = await executeTable({ store, config, question: '精神是意识的真理吗？精神和意识是什么关系' })
if (!third.needPopup) throw new Error('expected popup after re-run')
const recorded = confirmPending(store, 'record')
if (!recorded.ok) throw new Error('record failed')
console.log('after record', {
  pending: Boolean(store.loadPending()),
  matrixVersion: store.loadMatrix().version,
  history: store.readHistory().length,
  needPopup: store.loadMatrix().needPopup
})
