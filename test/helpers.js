import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createService } from '../src/host/service.js'
import { makeStore } from '../src/store/store.js'
import { saveSettings } from '../src/store/settings.js'

export function tempDir(name = 'dialectic') {
  return fs.mkdtempSync(path.join(os.tmpdir(), `${name}-`))
}

/** A service on an empty store that never calls a syntax provider. */
export function makeService(settings = {}) {
  const dir = tempDir()
  saveSettings(dir, { srl: null, ...settings })
  const store = makeStore(dir)
  store.ensure()
  return { dir, store, service: createService({ store, storageDir: dir }) }
}

export const values = table => table.cells.map(item => [item.value, item.weight])
export const at = (table, id) => table.cells.find(item => item.id === id).value

/** Ask one question the way pre-step does, with a fixed ruling. */
export async function ask(service, question, { sessionId = 's1', ruling = 'accept', reply = '' } = {}) {
  const draft = await service.draft({ question, sessionId, reply })
  if (!draft.ok) return { draft, table: null }
  if (draft.decision.needPopup && ruling === 'reject') {
    await service.reject(draft)
    return { draft, table: null }
  }
  const table = await service.commit(draft, { decision: draft.decision.needPopup ? ruling : 'auto' })
  return { draft, table }
}

export const DIALOGUE = [
  '伦理如何规范算法？',
  '算法的偏见来自数据吗？',
  '数据如何影响算法的公正？',
  '谁应当为算法的责任负责？',
  '伦理的基础是什么？',
  '透明能否保证算法的公正？',
  '那么伦理究竟在算法之外还是在算法之内？',
  '算法与伦理的关系是什么？'
]
