// table27 = 3 circles x 3 rings x 3 columns.
//
//   Q (question)      the present question as it stands           -> query
//   M (memory)        the topic-role record kept across turns     -> key / value
//   P (presentation)  attention of Q over the remembered concepts -> output
//
// Rings: check, answer, derive. Columns: X (subject), E (predicate), M (middle).
// A cell is a value and a weight in [0, 1]; both are computed, none is written.
// P = rho * Attn(Q, M, M) + (1 - rho) * Q: without memory P equals Q (identity),
// and it departs from Q as memory accumulates.

import { isTransparent, isVerbal, META, PERSONS, PRONOUNS } from './lexicon.js'
import { writtenRow } from './labels.js'
import { byText, clamp01, round } from './text.js'

export const CIRCLES = ['question', 'memory', 'presentation']
export const RINGS = ['check', 'answer', 'derive']
export const COLS = ['X', 'E', 'M']

export const KEYS = Object.freeze({
  question: {
    check: { X: 'subject:claimed/actual', E: 'predicate', M: 'middle:misplaced' },
    answer: { X: 'theme', E: 'determination', M: 'example' },
    derive: { X: 'conclusion', E: 'premise', M: 'proof' }
  },
  memory: {
    check: { X: 'true_topic', E: 'claimed_topic', M: 'relation' },
    answer: { X: 'pattern', E: 'evidence', M: 'status' },
    derive: { X: 'stable_key', E: 'scope', M: 'version' }
  },
  presentation: {
    check: { X: 'structure', E: 'tone', M: 'citation' },
    answer: { X: 'subject_reset', E: 'term_definition', M: 'example' },
    derive: { X: 'conclusion', E: 'transition', M: 'proof' }
  }
})

export const CORE_IDS = Object.freeze({
  true_topic: 'memory|check|X',
  claimed_topic: 'memory|check|E',
  relation: 'memory|check|M'
})

// Change weights: a core field alone crosses 0.6; evidence, version and
// citation move every turn and weigh nothing.
const CHANGE_WEIGHT = new Map([
  [CORE_IDS.true_topic, 0.6],
  [CORE_IDS.claimed_topic, 0.6],
  [CORE_IDS.relation, 0.6],
  ['memory|answer|M', 0.2],
  ['memory|answer|E', 0],
  ['memory|derive|M', 0],
  ['presentation|check|M', 0]
])
const DEFAULT_CHANGE_WEIGHT = 0.02

export const CELL_IDS = CIRCLES.flatMap(circle => RINGS.flatMap(ring => COLS.map(col => `${circle}|${ring}|${col}`)))

// Cells whose value is one concept; the others hold relations, paths, records.
const CONCEPT_IDS = new Set([
  ...CELL_IDS.filter(id => id.startsWith('question|')),
  'memory|check|X', 'memory|check|E',
  'presentation|answer|X', 'presentation|answer|E', 'presentation|answer|M', 'presentation|derive|X'
])

function cell(id, value, weight) {
  const [circle, ring, col] = id.split('|')
  return { id, circle, ring, col, key: KEYS[circle][ring][col], value: String(value ?? ''), weight: round(clamp01(weight), 2) }
}

export function emptyTable() {
  return { version: 0, cells: CELL_IDS.map(id => cell(id, '', 0)) }
}

/** [value, weight] rows of a stored turn -> cells. */
export function tableFromRows(rows, version) {
  return { version, cells: CELL_IDS.map((id, i) => cell(id, rows[i]?.[0], rows[i]?.[1])) }
}

export const rowsOf = table => table.cells.map(item => [item.value, item.weight])

export function isEmptyTable(table) {
  return !table || table.version === 0 || table.cells.every(item => item.value === '')
}

export function valueAt(table, id) {
  return table?.cells?.find(item => item.id === id)?.value ?? ''
}

const named = term => term && !PERSONS.has(term) && !META.has(term) && !PRONOUNS.has(term)
// What can fill a concept cell: no person, no aspect word (关系, 问题), no predicate.
const usable = term => named(term) && !isTransparent(term) && !isVerbal(term)
// Below this a similarity is noise, not evidence.
const FLOOR = 0.05

// Best unused term; a used one only when nothing else reaches 40% of it.
function pick(pool, score, used) {
  const ranked = pool
    .map(term => [term, score(term)])
    .filter(([, value]) => value >= FLOOR)
    .sort((a, b) => b[1] - a[1] || byText(a[0], b[0]))
  if (ranked.length === 0) return null
  const fresh = ranked.find(([term]) => !used.has(term))
  if (fresh && fresh[1] >= ranked[0][1] * 0.4) return fresh
  return fresh && used.has(ranked[0][0]) ? fresh : ranked[0]
}

function questionCircle(topic, space) {
  const { claimed, truth, middle, predicate, similarity, focus, central } = topic
  const inverted = claimed !== truth
  const sim = similarity.sim
  const maxIdf = Math.max(1e-9, ...focus.map(term => space.idf(term)))
  const nominal = focus.filter(term => usable(term) && !topic.predicates.includes(term))
  const used = new Set()
  const take = (choice, fallback) => {
    const [term, weight] = choice || fallback
    used.add(term)
    return [term, weight]
  }
  const others = nominal.filter(term => term !== claimed && term !== truth)

  const checkX = [claimed, topic.subjectShare]
  used.add(claimed)
  const checkE = predicate
    ? [predicate, sim(claimed, predicate) || 1]
    : take(pick(others, term => sim(claimed, term), used), [middle || truth, sim(claimed, middle || truth) || 1])
  used.add(checkE[0])
  const checkM = inverted
    ? [truth, topic.confidence]
    : take(pick(others, term => sim(truth, term) * (central.get(term) || 0.01), used), [middle || claimed, sim(claimed, middle || claimed)])
  used.add(checkM[0])

  const answerX = [truth, topic.scores[truth]?.score ?? 1]
  used.add(truth)
  const answerE = inverted
    ? [claimed, sim(truth, claimed)]
    : take(pick(others, term => space.given(truth, term) * sim(truth, term), used), [checkE[0], checkE[1]])
  used.add(answerE[0])
  // Example: close to the theme and specific (high idf).
  const answerM = take(pick(others, term => sim(truth, term) * (space.idf(term) / maxIdf), used), [middle || checkE[0], sim(truth, middle || checkE[0])])

  // Conclusion: what both sides return to. Premise: what implies the theme.
  const deriveX = take(pick(others, term => Math.sqrt(sim(truth, term) * sim(claimed, term)) * (central.get(term) || 0.01), used), [truth, answerX[1]])
  const deriveE = take(pick(others, term => space.given(term, truth) * sim(term, truth), used), [claimed, sim(truth, claimed)])
  const deriveM = take(
    pick(topic.middles.filter(named), term => Math.sqrt(sim(claimed, term) * sim(term, truth)), used),
    [middle || checkE[0], topic.graph.commute]
  )
  return {
    check: { X: checkX, E: checkE, M: checkM },
    answer: { X: answerX, E: answerE, M: answerM },
    derive: { X: deriveX, E: deriveE, M: deriveM }
  }
}

// Single attention head per cell: query = similarity row of the Q term, keys
// and values = similarity rows of remembered terms.
function attention({ topic, ledger, space }) {
  const { similarity } = topic
  const index = new Map(similarity.focus.map((term, i) => [term, i]))
  const keys = similarity.focus.filter(term => ledger.weights.has(term) && usable(term) && !topic.predicates.includes(term))
  const rho = keys.length / (keys.length + 8)
  const row = term => (index.has(term) ? similarity.matrix[index.get(term)] : null)
  const dim = Math.sqrt(similarity.focus.length) || 1
  const used = new Set()
  return {
    rho: round(rho),
    attend(query, fallback) {
      const q = row(query)
      if (!q || keys.length === 0) { used.add(fallback[0]); return fallback }
      const logits = keys.map(term => row(term).reduce((sum, value, i) => sum + value * q[i], 0) / dim + Math.log1p(ledger.weights.get(term)) / 4)
      const top = Math.max(...logits)
      const exps = logits.map(value => Math.exp(value - top))
      const total = exps.reduce((sum, value) => sum + value, 0)
      const out = q.map((value, i) => (1 - rho) * value + rho * keys.reduce((sum, term, k) => sum + (exps[k] / total) * row(term)[i], 0))
      const norm = vector => Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0)) || 1
      const outNorm = norm(out)
      const ranked = keys
        .filter(term => !used.has(term))
        .map(term => [term, row(term).reduce((sum, value, i) => sum + value * out[i], 0) / (outNorm * norm(row(term)))])
        .sort((a, b) => b[1] - a[1] || byText(a[0], b[0]))
      const best = ranked[0] || fallback
      used.add(best[0])
      return best
    },
    reserve(...terms) { for (const term of terms) used.add(term) }
  }
}

/**
 * @param topic    result of analyzeTopic
 * @param clauses  syntax evidence of this question
 * @param ledger   folded memory (weights, recall, previous theme)
 * @param mode     interrogative of the question
 * @param sources  ranked evidence [{ ref, text, score }]
 */
export function buildTable({ topic, clauses, space, ledger, mode, sources = [], version }) {
  const Q = questionCircle(topic, space)
  const record = ledger.recall(topic)
  const X = record.truth
  const E = record.claimed
  const { graph } = topic

  const triples = []
  for (const clause of clauses) {
    if (!clause.pred || clause.kind === 'nominal') continue
    const left = [...new Set(clause.subj)].filter(named).join('+') || '∅'
    const right = [...new Set([...clause.obj, ...clause.obl])].filter(named).join('+') || '∅'
    const triple = clause.kind === 'relation' ? `${clause.coord.join('~')}` : `${clause.pred}(${left}→${right})`
    if (!triples.includes(triple)) triples.push(triple)
  }
  const quotes = sources.filter(item => item.quote).slice(0, 2).map(item => `「${item.text}」${item.ref}`)
  const evidence = [...triples.slice(0, 4), ...quotes].join(' ; ') || `${X}`
  const slotOf = term => topic.slots[term] || 'ground'
  const pattern = X === E ? `${X}@${slotOf(X)}` : `${E}@${slotOf(E)} ${X}@${slotOf(X)}`
  const themeBefore = ledger.previousTheme || '∅'
  const taken = new Set([topic.claimed, topic.truth, X, E])
  const scope = [...ledger.weights.entries()]
    .filter(([term]) => usable(term) && !taken.has(term) && !topic.predicates.includes(term))
    .sort((a, b) => b[1] - a[1] || byText(a[0], b[0]))
    .slice(0, 5)
    .map(([term]) => term)
  const scopeValue = scope.length ? scope.join('·') : topic.candidates.join('·')
  const middle = topic.middle || Q.check.E[0]
  const path = (topic.truth === topic.claimed ? [topic.truth, Q.check.E[0], Q.check.M[0]] : [topic.truth, middle, topic.claimed])
    .filter((term, i, list) => term !== list[i - 1])

  // Share of the remembered mass the subject holds; all of it at the start.
  const mass = [...ledger.weights.values()].reduce((sum, value) => sum + value, 0)
  const remembered = term => (mass > 0 ? (ledger.weights.get(term) || 0) / mass : 1)
  const head = attention({ topic, ledger, space })
  head.reserve(X)
  const definition = head.attend(Q.answer.E[0], Q.answer.E)
  const example = head.attend(Q.answer.M[0], Q.answer.M)
  const conclusion = head.attend(Q.derive.X[0], Q.derive.X)
  const premise = head.attend(Q.derive.E[0], Q.derive.E)
  const citation = [...new Set(sources.slice(0, 3).map(item => item.ref))].join(' ') || '∅'

  const cells = []
  for (const ring of RINGS) for (const col of COLS) cells.push(cell(`question|${ring}|${col}`, Q[ring][col][0], Q[ring][col][1]))
  cells.push(
    cell('memory|check|X', X, topic.central.get(X) ?? record.truthWeight),
    cell('memory|check|E', E, record.claimedWeight),
    cell('memory|check|M', record.relation, record.confidence),
    cell('memory|answer|X', pattern, topic.subjectShare),
    cell('memory|answer|E', evidence, clamp01(topic.evidence / (topic.evidence + 6))),
    cell('memory|answer|M', record.status || graph.status, graph.commute),
    cell('memory|derive|X', record.stableKey, clamp01(record.count / (record.count + 2))),
    cell('memory|derive|E', scopeValue, topic.lambda),
    cell('memory|derive|M', String(record.version), clamp01(record.version / (record.version + 4))),
    cell('presentation|check|X', path.join('→'), graph.commute),
    cell('presentation|check|E', mode, 1),
    cell('presentation|check|M', citation, sources[0]?.score ?? 0),
    cell('presentation|answer|X', X, remembered(X)),
    cell('presentation|answer|E', definition[0], definition[1]),
    cell('presentation|answer|M', example[0], example[1]),
    cell('presentation|derive|X', conclusion[0], conclusion[1]),
    cell('presentation|derive|E', [themeBefore, topic.truth, premise[0]].filter((term, i, list) => term !== list[i - 1]).join('→'), premise[1]),
    cell('presentation|derive|M', `L1=${graph.loops.L1} L2=${graph.loops.L2} L3'=${graph.loops["L3'"]}`, graph.commute)
  )
  return { version, cells, rho: head.rho, record }
}

/** Weighted change between two tables, normalised to [0, 1]. */
export function changeBetween(previous, next) {
  const before = new Map((previous?.cells || []).map(item => [item.id, item.value]))
  const changed = next.cells.filter(item => (before.get(item.id) ?? '') !== item.value).map(item => item.id)
  let score = 0
  for (const id of changed) score += CHANGE_WEIGHT.get(id) ?? DEFAULT_CHANGE_WEIGHT
  const core = Object.entries(CORE_IDS)
    .filter(([, id]) => changed.includes(id))
    .map(([name, id]) => ({ field: name, from: before.get(id) ?? '', to: next.cells.find(item => item.id === id).value }))
  return { changed, core, score: round(Math.min(1, score), 2) }
}

/**
 * The single decision field.
 *   initial build                                -> confirm
 *   inversion and a core field really changed    -> confirm, change score 1
 *   a pair the human already ruled on            -> silent
 *   anything else                                -> silent
 */
export function decide({ previous, next, topic }) {
  const change = changeBetween(previous, next)
  const initial = isEmptyTable(previous)
  const ruled = topic.ruling === 'accept' || topic.ruling === 'reject'
  const inverted = topic.detected && change.core.length > 0 && !ruled
  const score = initial || inverted ? 1 : change.score
  return {
    needPopup: initial || inverted,
    reason: inverted ? 'inversion' : (initial ? 'initial' : 'none'),
    inversion: topic.detected && !ruled,
    change: { ...change, score }
  }
}

/** 1 - mean pairwise similarity of the 27 cells: 0 is pure identity. */
export function differentiation(table, sim = () => 0) {
  const cells = table?.cells || []
  if (cells.length === 0) return { distinct: 0, index: 0 }
  let sum = 0
  let pairs = 0
  for (let i = 0; i < cells.length; i += 1) {
    for (let j = i + 1; j < cells.length; j += 1) {
      const a = cells[i]
      const b = cells[j]
      sum += a.value === b.value ? 1 : (CONCEPT_IDS.has(a.id) && CONCEPT_IDS.has(b.id) ? sim(a.value, b.value) : 0)
      pairs += 1
    }
  }
  return { distinct: new Set(cells.map(item => item.value)).size, index: round(1 - sum / pairs) }
}

// <table27 …> now, [table27 …] before 0.7.
export const TABLE_MARKER = /[<[]table27\b/

/** The injected form: 27 rows, values and weights, nothing else. */
export function formatTable(table, lang = 'zh') {
  return [`<table27 v="${table.version}">`, ...table.cells.map(item => writtenRow(item, lang)), '</table27>'].join('\n')
}

export function checkTable(table) {
  const ids = (table?.cells || []).map(item => item.id)
  const missing = CELL_IDS.filter(id => !ids.includes(id))
  const empty = (table?.cells || []).filter(item => item.value === '').map(item => item.id)
  return { ok: ids.length === 27 && new Set(ids).size === 27 && missing.length === 0 && empty.length === 0, missing, empty }
}
