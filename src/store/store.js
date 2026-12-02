// Storage. Everything the table knows is folded from one append-only journal;
// the table file is only the current view of it.
//
//   journal.jsonl   turn / ruling / revoke / table events
//   table.json      current 27 cells
//   corpus.json     index of uploaded texts, corpus/<id>.txt their content
//   settings.json   see settings.js
//   log.jsonl       bounded run log
//
// Turning a conversation back means marking its turns as revoked: nothing is
// rewritten, so the state without them is exactly the state before them.

import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { emptyTable } from '../core/table.js'
import { normalize, plainText, splitSentences } from '../core/text.js'

const LOG_LIMIT = 256 * 1024
const LEGACY = ['matrix.json', 'matrix-history.jsonl', 'memory.jsonl', 'kb.json', 'kb-history.jsonl', 'pending.json', 'receipts.jsonl', 'telemetry.jsonl', 'last-action.json', 'tables']

export function makeStore(storageDir) {
  const root = path.resolve(storageDir)
  const at = (...parts) => path.join(root, ...parts)
  const files = {
    journal: at('journal.jsonl'),
    table: at('table.json'),
    corpus: at('corpus.json'),
    action: at('last-action.json'),
    log: at('log.jsonl')
  }

  const ensure = () => fs.mkdirSync(at('corpus'), { recursive: true })

  // Write-then-rename: a crash leaves the old file, never half a file.
  function writeText(file, text) {
    ensure()
    const temp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`
    fs.writeFileSync(temp, text, 'utf8')
    fs.renameSync(temp, file)
  }
  const writeJson = (file, value) => writeText(file, `${JSON.stringify(value, null, 1)}\n`)

  function readJson(file, fallback) {
    let text
    try {
      text = fs.readFileSync(file, 'utf8')
    } catch {
      return fallback
    }
    try {
      return JSON.parse(text)
    } catch {
      // Keep the damaged file for inspection instead of overwriting it.
      try { fs.renameSync(file, `${file}.damaged-${Date.now()}`) } catch {}
      return fallback
    }
  }

  function readLines(file) {
    let text
    try {
      text = fs.readFileSync(file, 'utf8')
    } catch {
      return []
    }
    const out = []
    for (const line of text.split('\n')) {
      if (!line.trim()) continue
      // A torn last line (power loss) must not hide the rest of the journal.
      try { out.push(JSON.parse(line)) } catch {}
    }
    return out
  }

  // After a torn write the next event starts on its own line.
  function tornTail(file) {
    let handle
    try {
      handle = fs.openSync(file, 'r')
      const { size } = fs.fstatSync(handle)
      if (size === 0) return false
      const last = Buffer.alloc(1)
      fs.readSync(handle, last, 0, 1, size - 1)
      return last[0] !== 10
    } catch {
      return false
    } finally {
      if (handle !== undefined) fs.closeSync(handle)
    }
  }

  function append(file, value) {
    ensure()
    fs.appendFileSync(file, `${tornTail(file) ? '\n' : ''}${JSON.stringify(value)}\n`, 'utf8')
  }

  // --- journal ---------------------------------------------------------------

  // The journal only grows, so only its new lines are read.
  let cache = null
  function journal() {
    let stat = null
    try { stat = fs.statSync(files.journal) } catch {}
    const size = stat ? stat.size : 0
    const inode = stat ? stat.ino : 0
    if (cache && cache.inode === inode && cache.size === size) return cache
    if (!cache || cache.inode !== inode || size < cache.offset) {
      cache = { inode, size: 0, offset: 0, turns: [], rulings: [], revoked: new Set(), byId: new Map() }
    }
    if (size > cache.offset) {
      const handle = fs.openSync(files.journal, 'r')
      try {
        const buffer = Buffer.alloc(size - cache.offset)
        const read = fs.readSync(handle, buffer, 0, buffer.length, cache.offset)
        // A line that is still being written stays for the next read.
        const end = buffer.subarray(0, read).lastIndexOf(10) + 1
        for (const line of buffer.subarray(0, end).toString('utf8').split('\n')) {
          if (!line.trim()) continue
          try { applyEvent(JSON.parse(line)) } catch {}
        }
        cache.offset += end
      } finally {
        fs.closeSync(handle)
      }
    }
    cache.size = size
    cache.inode = inode
    return cache
  }
  function applyEvent(event) {
    if (event.e === 'turn') { cache.turns.push(event); cache.byId.set(event.id, event) }
    else if (event.e === 'ruling') cache.rulings.push(event)
    else if (event.e === 'revoke') for (const id of event.ids || []) cache.revoked.add(id)
    else if (event.e === 'table' && cache.byId.has(event.id)) cache.byId.get(event.id).table = event.table
  }

  const log = value => {
    try {
      ensure()
      const size = fs.existsSync(files.log) ? fs.statSync(files.log).size : 0
      if (size > LOG_LIMIT) {
        const tail = fs.readFileSync(files.log, 'utf8').slice(-LOG_LIMIT / 2)
        writeText(files.log, tail.slice(tail.indexOf('\n') + 1))
      }
      append(files.log, { at: new Date().toISOString(), ...value })
    } catch {
      // The log must never block a question.
    }
  }

  // --- corpus ----------------------------------------------------------------

  const sentenceCache = new Map()
  const corpusIndex = () => {
    const list = readJson(files.corpus, [])
    return Array.isArray(list) ? list : []
  }
  function sentencesOf(entry) {
    if (sentenceCache.has(entry.id)) return sentenceCache.get(entry.id)
    let text = ''
    try { text = fs.readFileSync(at('corpus', `${entry.id}.txt`), 'utf8') } catch {}
    const label = entry.name.replace(/\.[^.]+$/, '').slice(0, 24)
    const rows = splitSentences(plainText(text))
      .filter(sentence => sentence.length > 5)
      .map((sentence, i) => ({ ref: `${label}§${i + 1}`, text: sentence }))
    sentenceCache.set(entry.id, rows)
    return rows
  }

  const store = {
    root,
    ensure,
    log,
    readLog: () => readLines(files.log),

    turns: () => {
      const { turns, revoked } = journal()
      return turns.filter(turn => !revoked.has(turn.id))
    },
    allTurns: () => journal().turns.map(turn => ({ ...turn, revoked: journal().revoked.has(turn.id) })),
    rulings: () => {
      const { rulings, revoked } = journal()
      return rulings.filter(item => !revoked.has(item.id))
    },
    revision: () => `${journal().inode}:${journal().offset}`,
    appendTurn: turn => append(files.journal, { e: 'turn', ...turn }),
    appendRuling: ruling => append(files.journal, { e: 'ruling', ...ruling }),
    appendTable: (id, table) => append(files.journal, { e: 'table', at: new Date().toISOString(), id, table }),
    revoke: ids => { if (ids.length) append(files.journal, { e: 'revoke', at: new Date().toISOString(), ids }) },

    loadTable: () => {
      const table = readJson(files.table, null)
      return table && Array.isArray(table.cells) && table.cells.length === 27 ? table : emptyTable()
    },
    saveTable: table => writeJson(files.table, table),

    corpus: corpusIndex,
    addCorpus(name, text) {
      const clean = normalize(text).trim()
      if (!clean) throw new Error('EMPTY_TEXT')
      const id = crypto.createHash('sha256').update(clean).digest('hex').slice(0, 12)
      const list = corpusIndex()
      const known = list.find(item => item.id === id)
      if (known) {
        known.enabled = true
        known.name = name || known.name
        sentenceCache.delete(id)
        writeJson(files.corpus, list)
        return { ...known, duplicate: true }
      }
      ensure()
      writeText(at('corpus', `${id}.txt`), clean)
      const entry = { id, name: String(name || 'text').slice(0, 120), at: new Date().toISOString(), chars: clean.length, enabled: true }
      entry.sentences = sentencesOf(entry).length
      writeJson(files.corpus, [...list, entry])
      return { ...entry, duplicate: false }
    },
    setCorpusEnabled(ids, enabled) {
      const list = corpusIndex()
      let changed = 0
      for (const entry of list) {
        if (!ids.includes(entry.id) || entry.enabled === enabled) continue
        entry.enabled = enabled
        changed += 1
      }
      if (changed) writeJson(files.corpus, list)
      return changed
    },
    /** Sentences of the enabled texts, or of exactly the named ones. */
    corpusSentences: ids => corpusIndex().filter(entry => (ids ? ids.includes(entry.id) : entry.enabled)).flatMap(sentencesOf),

    /** Sentences of a text that is used once and never stored. */
    textSentences(text) {
      const clean = plainText(String(text || '')).trim()
      if (!clean) return []
      return splitSentences(clean)
        .filter(sentence => sentence.length > 5)
        .map((sentence, i) => ({ ref: `text§${i + 1}`, text: sentence }))
    },

    /** Uploaded texts are no longer kept: drop what older versions stored. */
    clearCorpus() {
      const list = corpusIndex()
      if (list.length === 0) return 0
      try { fs.rmSync(at('corpus'), { recursive: true, force: true }) } catch {}
      writeJson(files.corpus, [])
      sentenceCache.clear()
      return list.length
    },

    lastAction: () => readJson(files.action, null),
    saveLastAction: action => writeJson(files.action, action),

    /** Table, turns, rulings and log go; uploaded texts stay. */
    reset() {
      for (const file of [files.journal, files.table, files.log]) {
        try { fs.unlinkSync(file) } catch {}
      }
      cache = null
      store.saveTable(emptyTable())
    },

    newId: () => crypto.randomUUID(),

    /** 0.6 layout -> legacy folder; its uploaded texts are kept as corpus. */
    migrate() {
      const present = LEGACY.filter(name => name !== 'last-action.json' && fs.existsSync(at(name)))
      if (present.length === 0) return 0
      const history = readLines(at('kb-history.jsonl'))
      const active = readJson(at('kb.json'), null)
      const target = at('legacy-0.6')
      fs.mkdirSync(target, { recursive: true })
      for (const name of LEGACY) {
        if (!fs.existsSync(at(name))) continue
        try { fs.renameSync(at(name), path.join(target, name)) } catch {}
      }
      const activeText = (active?.chunks || []).join('\n\n').trim()
      for (const item of history) {
        const text = (item.kb?.chunks || []).join('\n\n').trim()
        if (!text) continue
        const entry = store.addCorpus(item.kb.source || 'text', text)
        if (normalize(text).trim() !== normalize(activeText).trim()) store.setCorpusEnabled([entry.id], false)
      }
      return present.length
    }
  }
  return store
}
