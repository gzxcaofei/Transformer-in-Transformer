// 27 structural cells: three tables, each 3 rings x 3 columns.
//
// Q (question): current check table terms/roles.
// M (memory): topic-role misalignment record (true/claimed/relation/pattern/
//             evidence/status/stable_key/scope/version).
// P (presentation): presentation policy derived from Q and M.
//
// The cells are records, not prose. Inversion detection and the popup decision
// are computed here in one pass; callers only read `needPopup` and `reason`.

import { detectInversion } from './inversion.js'

export const MATRIX_CIRCLES = ['question', 'memory', 'presentation']
export const MATRIX_RINGS = ['check', 'answer', 'derive']
export const MATRIX_COLS = ['X', 'E', 'M']

const P_KEYS = {
  check: { X: 'structure', E: 'tone', M: 'citation' },
  answer: { X: 'subject_reset', E: 'term_definition', M: 'example' },
  derive: { X: 'conclusion', E: 'transition', M: 'proof' }
}

const Q_KEYS = {
  check: { X: 'subject:claimed/actual', E: 'predicate', M: 'middle:misplaced' },
  answer: { X: 'theme', E: 'determination', M: 'example' },
  derive: { X: 'conclusion', E: 'premise', M: 'proof' }
}

const M_KEYS = {
  check: { X: 'true_topic', E: 'claimed_topic', M: 'relation' },
  answer: { X: 'pattern', E: 'evidence', M: 'status' },
  derive: { X: 'stable_key', E: 'scope', M: 'version' }
}

const CORE_KEYS = ['true_topic', 'claimed_topic', 'relation']

function cellKey(circle, ring, col) {
  return `${circle}|${ring}|${col}`
}

function valueOf(circle, ring, col, table, role, q) {
  if (circle === 'question') return q?.term || ''
  if (circle === 'memory') {
    if (!role) return ''
    if (ring === 'check') return role[col === 'X' ? 'true_topic' : col === 'E' ? 'claimed_topic' : 'relation'] || ''
    if (ring === 'answer') {
      if (col === 'X') return role.pattern || ''
      if (col === 'E') return (role.evidence || []).join(' | ')
      return role.status || ''
    }
    if (col === 'X') return role.stable_key || ''
    if (col === 'E') return role.scope || ''
    return String(role.version || '')
  }
  if (col === 'X') {
    if (ring === 'check') return 'three-part: experience / elements / constitution'
    if (ring === 'answer') return `subject_reset:${role?.true_topic || q?.term || ''}`
    return `conclusion:${q?.term || ''}`
  }
  if (col === 'E') {
    if (ring === 'check') return 'academic'
    if (ring === 'answer') return `term:${table.cells?.answer?.X?.term || ''}`
    return `transition:${table.cells?.derive?.E?.term || ''}`
  }
  if (ring === 'check') return 'kb-evidence'
  if (ring === 'answer') return `example:${table.cells?.answer?.M?.term || ''}`
  return `proof:${table.cells?.derive?.M?.term || ''}`
}

function applySrl(cell, srlMap) {
  const hit = srlMap.get(cell.term) || srlMap.get(cell.base_term)
  if (!hit) return
  cell.srlAction = hit.action || null
  cell.srlSimilarity = hit.similarity ?? null
  if (hit.action === 'boost') cell.confidence = Math.max(cell.confidence || 0, Number(hit.similarity) || 0)
}

function previousValue(previousCells, circle, ring, col) {
  return previousCells.get(cellKey(circle, ring, col))?.value ?? ''
}

export function emptyMatrix() {
  const now = new Date().toISOString()
  const cells = []
  for (const circle of MATRIX_CIRCLES) {
    for (const ring of MATRIX_RINGS) {
      for (const col of MATRIX_COLS) {
        const key = circle === 'question'
          ? Q_KEYS[ring][col]
          : (circle === 'memory' ? M_KEYS : P_KEYS)[ring][col]
        cells.push({
          cell_id: cellKey(circle, ring, col),
          circle,
          ring,
          col,
          key,
          term: '',
          value: '',
          base_term: '',
          concept_id: null,
          role: key,
          source: circle,
          count: 0,
          confidence: 0,
          srlAction: null,
          srlSimilarity: null,
          status: 'empty',
          firstSeen: null,
          lastSeen: null
        })
      }
    }
  }
  return {
    version: 0,
    tableId: null,
    updatedAt: now,
    cells,
    inversion: null,
    needPopup: false,
    reason: 'initial empty matrix',
    change: {
      score: 0,
      changed: [],
      critical: [],
      coreChanged: false,
      needPopup: false,
      reason: 'initial empty matrix'
    }
  }
}

export function buildMatrix27({ table, topicRole = null, previous = null, srl = null, settings = null }) {
  const now = new Date().toISOString()
  const srlMap = new Map((srl?.refined || []).map(item => [item.term, item]))
  const updateMap = new Map((srl?.updates || []).map(item => [item.cell_id, item.value]))
  const usablePrevious = previous && previous.cells?.length === 27 && previous.cells.every(cell => 'value' in cell)
    ? previous
    : null
  const previousCells = new Map((usablePrevious?.cells || []).map(cell => [cell.cell_id || cellKey(cell.circle, cell.ring, cell.col), cell]))
  const inversion = detectInversion({
    question: table.question || '',
    table,
    topicRole,
    srl,
    settings
  })

  const cells = []
  for (const circle of MATRIX_CIRCLES) {
    for (const ring of MATRIX_RINGS) {
      for (const col of MATRIX_COLS) {
        const q = table.cells?.[ring]?.[col] || {}
        const value = circle === 'question'
          ? (q.term || '')
          : valueOf(circle, ring, col, table, topicRole, q)
        const prev = previousCells.get(cellKey(circle, ring, col))
        const updated = updateMap.get(cellKey(circle, ring, col))
        const finalValue = updated === undefined ? value : String(updated)
        const same = Boolean(prev && (prev.value ?? prev.term) === finalValue)
        const key = circle === 'question' ? (q.role || 'term') : (circle === 'memory' ? M_KEYS[ring][col] : P_KEYS[ring][col])
        const cell = {
          cell_id: cellKey(circle, ring, col),
          circle,
          ring,
          col,
          key,
          term: finalValue,
          value: finalValue,
          base_term: q.term || finalValue,
          concept_id: q.concept_id || null,
          role: circle === 'question' ? (q.role || '') : key,
          source: circle === 'question' ? (q.source || 'question') : circle,
          count: circle === 'question' ? 1 : (same ? (prev.count || 1) : 1),
          confidence: Number(q.confidence || 0),
          srlAction: null,
          srlSimilarity: null,
          status: finalValue ? 'filled' : 'empty',
          firstSeen: same ? prev.firstSeen : now,
          lastSeen: now
        }
        applySrl(cell, srlMap)
        cells.push(cell)
      }
    }
  }

  const changed = cells
    .filter(cell => {
      const prev = previousCells.get(cell.cell_id)
      return Boolean(prev && (prev.value ?? prev.term) !== cell.value)
    })
  const previousCore = {
    true_topic: previousValue(previousCells, 'memory', 'check', 'X'),
    claimed_topic: previousValue(previousCells, 'memory', 'check', 'E'),
    relation: previousValue(previousCells, 'memory', 'check', 'M')
  }
  const currentCore = {
    true_topic: topicRole?.true_topic || '',
    claimed_topic: topicRole?.claimed_topic || '',
    relation: topicRole?.relation || ''
  }
  const hasPriorCore = Object.values(previousCore).some(value => String(value || '').trim().length > 0)
  const initial = !hasPriorCore
  const coreChanged = CORE_KEYS.filter(key => hasPriorCore && previousCore[key] !== currentCore[key])
  const needPopup = Boolean(initial || (inversion.isInversionDetected && coreChanged.length > 0))
  const reason = needPopup
    ? (initial
        ? `${inversion.reason}; initial table requires confirmation`
        : `${inversion.reason}; core fields changed: ${coreChanged.join(', ')}`)
    : (inversion.isInversionDetected
        ? `${inversion.reason}; core fields unchanged`
        : `${inversion.reason}; no popup`)

  return {
    version: (usablePrevious?.version || 0) + 1,
    tableId: table.tableId || usablePrevious?.tableId || null,
    updatedAt: now,
    cells,
    inversion,
    needPopup,
    reason,
    change: {
      score: needPopup ? 1 : 0,
      changed: changed.map(cell => cell.cell_id),
      critical: coreChanged,
      coreChanged: coreChanged.length > 0,
      needPopup,
      reason
    }
  }
}

export function checkMatrix(matrix) {
  const cells = matrix?.cells || []
  const keys = new Set(cells.map(cell => cell.cell_id))
  const missing = []
  const duplicates = []
  for (const circle of MATRIX_CIRCLES) {
    for (const ring of MATRIX_RINGS) {
      for (const col of MATRIX_COLS) {
        const key = cellKey(circle, ring, col)
        const hits = cells.filter(cell => cell.cell_id === key)
        if (hits.length === 0) missing.push(key)
        if (hits.length > 1) duplicates.push(key)
      }
    }
  }
  const issues = []
  if (cells.length !== 27) issues.push({ code: 'MATRIX_SIZE', expected: 27, actual: cells.length })
  if (keys.size !== 27) issues.push({ code: 'MATRIX_UNIQUE_KEYS', expected: 27, actual: keys.size })
  if (missing.length) issues.push({ code: 'MATRIX_MISSING', missing })
  if (duplicates.length) issues.push({ code: 'MATRIX_DUPLICATE', duplicates })
  return {
    ok: issues.length === 0,
    total: cells.length,
    uniqueCells: keys.size,
    issues
  }
}
