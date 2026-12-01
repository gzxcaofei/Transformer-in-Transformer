import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

export function makeStore(storageDir) {
  const root = path.resolve(storageDir || '.dsh-dialectic')
  const tablesDir = path.join(root, 'tables')
  const kbFile = path.join(root, 'kb.json')
  const memoryFile = path.join(root, 'memory.jsonl')
  const receiptsFile = path.join(root, 'receipts.jsonl')
  const matrixFile = path.join(root, 'matrix.json')
  const pendingFile = path.join(root, 'pending.json')
  const historyFile = path.join(root, 'matrix-history.jsonl')
  const kbHistoryFile = path.join(root, 'kb-history.jsonl')
  const lastActionFile = path.join(root, 'last-action.json')

  function ensure() {
    fs.mkdirSync(tablesDir, { recursive: true })
  }

  function writeJson(file, value) {
    ensure()
    fs.writeFileSync(file, JSON.stringify(value, null, 2), 'utf8')
  }

  function readJson(file, fallback = null) {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'))
    } catch {
      return fallback
    }
  }

  function appendJsonl(file, value) {
    ensure()
    fs.appendFileSync(file, JSON.stringify(value) + '\n', 'utf8')
  }

  function readJsonl(file) {
    try {
      return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line))
    } catch {
      return []
    }
  }

  return {
    root,
    ensure,
    writeJson,
    readJson,
    appendJsonl,
    readJsonl,
    saveTable(table) {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-')
      writeJson(path.join(tablesDir, `table-${stamp}.json`), table)
      writeJson(path.join(tablesDir, 'latest.json'), table)
    },
    loadTable() {
      return readJson(path.join(tablesDir, 'latest.json'), null)
    },
    clearTables() {
      try { fs.rmSync(tablesDir, { recursive: true, force: true }) } catch {}
      fs.mkdirSync(tablesDir, { recursive: true })
    },
    saveReceipt(receipt) {
      appendJsonl(receiptsFile, receipt)
    },
    readReceipts() {
      return readJsonl(receiptsFile)
    },
    saveKb(kb) {
      writeJson(kbFile, kb)
    },
    loadKb() {
      return readJson(kbFile, { chunks: [], source: null })
    },
    appendKbHistory(item) {
      appendJsonl(kbHistoryFile, item)
    },
    readKbHistory() {
      return readJsonl(kbHistoryFile)
    },
    loadKbVersion(version) {
      return readJsonl(kbHistoryFile).find(item => item.version === version) || null
    },
    restoreKbVersion(version) {
      const item = readJsonl(kbHistoryFile).find(entry => entry.version === version)
      if (!item) return null
      writeJson(kbFile, item.kb)
      return item
    },
    appendMemory(item) {
      appendJsonl(memoryFile, item)
    },
    readMemory() {
      return readJsonl(memoryFile)
    },
    saveMatrix(matrix) {
      writeJson(matrixFile, matrix)
    },
    loadMatrix() {
      return readJson(matrixFile, null)
    },
    savePending(pending) {
      writeJson(pendingFile, pending)
    },
    loadPending() {
      return readJson(pendingFile, null)
    },
    clearPending() {
      try { fs.unlinkSync(pendingFile) } catch {}
    },
    appendHistory(snapshot) {
      appendJsonl(historyFile, snapshot)
    },
    readHistory() {
      return readJsonl(historyFile)
    },
    loadHistoryVersion(version) {
      return readJsonl(historyFile).find(item => item.version === version) || null
    },
    saveLastAction(action) {
      writeJson(lastActionFile, action)
    },
    loadLastAction() {
      return readJson(lastActionFile, null)
    },
    reset() {
      for (const file of [memoryFile, historyFile, receiptsFile, pendingFile]) {
        try { fs.unlinkSync(file) } catch {}
      }
      try { fs.unlinkSync(path.join(root, 'telemetry.jsonl')) } catch {}
      try { fs.rmSync(tablesDir, { recursive: true, force: true }) } catch {}
      fs.mkdirSync(tablesDir, { recursive: true })
    },
    hash(text) {
      return crypto.createHash('sha256').update(String(text)).digest('hex').slice(0, 16)
    }
  }
}
