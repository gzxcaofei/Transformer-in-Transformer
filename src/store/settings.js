import fs from 'node:fs'
import path from 'node:path'

export const DEFAULT_SETTINGS = Object.freeze({
  // Optional local syntax provider; null uses the built-in parser only.
  // The settings panel starts the bundled service when this is enabled.
  srl: null,
  // What happens when no human can be asked (headless, SDK, scheduled runs):
  // 'skip' leaves the table as it is, 'accept' writes the computed reading.
  unattended: 'skip',
  inversion: Object.freeze({ subjectShareMin: 0.6, relationConfidenceMin: 0.7 })
})

const file = storageDir => path.join(storageDir, 'settings.json')

const ratio = (value, fallback) => {
  const number = Number(value)
  return Number.isFinite(number) && number >= 0 && number <= 1 ? number : fallback
}

function sanitize(data) {
  const source = data && typeof data === 'object' ? data : {}
  const base = DEFAULT_SETTINGS
  return {
    srl: source.srl === null || typeof source.srl === 'string' ? source.srl : base.srl,
    unattended: source.unattended === 'accept' ? 'accept' : 'skip',
    inversion: {
      subjectShareMin: ratio(source.inversion?.subjectShareMin, base.inversion.subjectShareMin),
      relationConfidenceMin: ratio(source.inversion?.relationConfidenceMin, base.inversion.relationConfidenceMin)
    }
  }
}

export function loadSettings(storageDir) {
  try {
    return sanitize(JSON.parse(fs.readFileSync(file(storageDir), 'utf8')))
  } catch {
    return sanitize({})
  }
}

export function saveSettings(storageDir, patch) {
  const current = loadSettings(storageDir)
  const next = sanitize({ ...current, ...patch, inversion: { ...current.inversion, ...(patch?.inversion || {}) } })
  fs.mkdirSync(storageDir, { recursive: true })
  const temp = `${file(storageDir)}.${process.pid}.tmp`
  fs.writeFileSync(temp, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
  fs.renameSync(temp, file(storageDir))
  return next
}
