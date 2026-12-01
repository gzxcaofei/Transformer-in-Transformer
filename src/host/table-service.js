import { runPipeline } from '../core/pipeline.js'
import { loadSettings } from '../store/settings.js'
import { commitResult } from './commit.js'

export function table27(matrix) {
  const out = { question: {}, memory: {}, presentation: {} }
  for (const cell of matrix?.cells || []) {
    out[cell.circle] = out[cell.circle] || {}
    out[cell.circle][cell.ring] = out[cell.circle][cell.ring] || {}
    out[cell.circle][cell.ring][cell.col] = {
      key: cell.key,
      value: cell.value ?? cell.term ?? ''
    }
  }
  return out
}

export async function executeTableInner({ store, config, question, kbQuery, topK = 6, sessionId = null, kb: kbOverride = null }) {
  if (!question || !String(question).trim()) {
    return { ok: false, error: 'question is required' }
  }
  const kb = kbOverride || store.loadKb()
  const memory = store.readMemory()
  const settings = loadSettings(config.storageDir)
  const previousMatrix = store.loadMatrix()
  const result = await runPipeline({
    question,
    kb,
    kbQuery,
    topK: topK || settings.topK || 6,
    memory,
    settings,
    previousMatrix
  })
  if (!result.ok) {
    return { ok: false, error: result.error, providers: result.providers }
  }
  if (!result.validation?.ok) {
    return {
      ok: false,
      error: 'table validation failed; no fill',
      validation: result.validation
    }
  }
  const tableId = store.hash(result.table.question + JSON.stringify(result.cells))
  result.table.tableId = tableId
  if (result.matrixFull) result.matrixFull.tableId = tableId
  result.sessionId = sessionId

  const needPopup = Boolean(result.matrixFull?.needPopup)
  const reason = result.matrixFull?.reason || ''
  if (needPopup) {
    const previousTable = store.loadTable()
    const previousMatrix = store.loadMatrix()
    store.saveTable(result.table)
    store.savePending({
      at: new Date().toISOString(),
      tableId,
      sessionId,
      question: result.table.question,
      change: result.matrixFull.change,
      needPopup,
      reason,
      table: result.table,
      previousTable,
      previousMatrix,
      matrix: result.matrixFull,
      topicRole: result.topicRole,
      memoryUpdates: result.memoryUpdates
    })
    return {
      ok: true,
      tableId,
      needPopup: true,
      reason,
      question: result.table.question,
      change: result.matrixFull.change,
      table27: table27(result.matrixFull),
      srl: result.srl
    }
  }

  commitResult(store, result, tableId)
  return {
    ok: true,
    tableId,
    needPopup: false,
    reason,
    question: result.table.question,
    change: result.matrixFull.change,
    table27: table27(result.matrixFull),
    srl: result.srl
  }
}

let tableQueue = Promise.resolve()

export function executeTable(args) {
  const run = () => executeTableInner(args)
  const result = tableQueue.then(run, run)
  tableQueue = result.then(() => undefined, () => undefined)
  return result
}
