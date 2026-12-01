export function commitResult(store, result, tableId, mode = 'auto') {
  result.table.tableId = tableId
  store.saveTable(result.table)
  const matrix = { ...result.matrixFull, tableId }
  store.saveMatrix(matrix)
  let version = store.readMemory().length
  for (const update of result.memoryUpdates || []) {
    version += 1
    store.appendMemory({ at: new Date().toISOString(), ...update, version })
  }
  store.appendMemory({
    at: new Date().toISOString(),
    ...result.topicRole,
    source: mode === 'ai-inference' ? 'ai-inference' : result.topicRole.source,
    version
  })
  store.appendHistory({
    at: new Date().toISOString(),
    version: (store.readHistory().length || 0) + 1,
    tableId,
    question: result.table.question,
    sessionId: result.sessionId || null,
    matrix,
    topicRole: result.topicRole,
    table: result.table,
    mode
  })
  store.clearPending()
  return matrix
}
