import { commitResult } from './commit.js'
import { emptyMatrix } from '../core/matrix.js'

export function confirmPending(store, action = 'record') {
  const pending = store.loadPending()
  if (!pending) return { ok: false, error: 'no pending table change' }
  if (action === 'skip') {
    if (pending.previousTable) store.saveTable(pending.previousTable)
    else store.clearTables()
    if (pending.previousMatrix) store.saveMatrix(pending.previousMatrix)
    else store.saveMatrix(emptyMatrix())
    store.clearPending()
    return { ok: true, action: 'skip' }
  }
  const matrix = commitResult(store, {
    table: pending.table,
    matrixFull: pending.matrix,
    topicRole: pending.topicRole,
    memoryUpdates: pending.memoryUpdates,
    sessionId: pending.sessionId
  }, pending.tableId, action === 'ai-inference' ? 'ai-inference' : 'record')
  return { ok: true, action: 'record', matrix }
}

export function skipPending(store) {
  return confirmPending(store, 'skip')
}
