import fs from 'node:fs'
import path from 'node:path'

export const DEFAULT_SETTINGS = Object.freeze({
  enabled: true,
  lexical: 'tfidf',
  srl: 'nltp-stanza',
  topK: 6,
  inversion: Object.freeze({
    subjectShareMin: 0.6,
    relationConfidenceMin: 0.7
  })
})

export function settingsFile(storageDir) {
  return path.join(storageDir, 'settings.json')
}

function mergeSettings(base, patch) {
  return {
    ...base,
    ...patch,
    inversion: { ...base.inversion, ...(patch.inversion || {}) }
  }
}

export function loadSettings(storageDir) {
  try {
    const data = JSON.parse(fs.readFileSync(settingsFile(storageDir), 'utf8'))
    // Removed fields from older files.
    delete data.semantic
    delete data.gates
    delete data.toolBudgetTokens
    delete data.autoUpdate
    return mergeSettings({ ...DEFAULT_SETTINGS }, data)
  } catch {
    return mergeSettings({ ...DEFAULT_SETTINGS }, {})
  }
}

export function saveSettings(storageDir, patch) {
  const current = loadSettings(storageDir)
  const next = mergeSettings(current, patch)
  delete next.gates
  delete next.toolBudgetTokens
  delete next.autoUpdate
  fs.mkdirSync(storageDir, { recursive: true })
  fs.writeFileSync(settingsFile(storageDir), JSON.stringify(next, null, 2), 'utf8')
  return next
}
