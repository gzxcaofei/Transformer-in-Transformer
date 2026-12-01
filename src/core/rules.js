// Frozen framework manifest.
//
// This file is the plugin's own rule. It must not be changed by Config or by a
// user patch. Changing it requires a new plugin version and a migration.
//
// The formal model:
//   p: X -> E      subject-predicate statement
//   q: E -> X      subject-predicate inversion
//   i: X -> M      subject enters the middle
//   r: M -> X      middle returns to the subject
//   j: E -> M      predicate enters the middle
//   s: M -> E      middle returns to the predicate
//
// Loops:
//   L1  = p ; q          X -> E -> X
//   L2  = i ; r          X -> M -> X
//   L3  = j ; s          E -> M -> E
//   L3' = p ; L3 ; q     X -> E -> M -> E -> X
//
// Mediation condition:
//   L1 ≈ L2  and  L1 ≈ L3'

export const RULES_VERSION = '1.0.0'

export const FRAMEWORK = 'mediation-graph/three-circles'

export const CONDITION = "L1 ≈ L2 且 L1 ≈ L3'"

export const OBJECTS = Object.freeze({
  X: 'subject',
  E: 'predicate',
  M: 'middle'
})

export const EDGES = Object.freeze({
  p: Object.freeze({ from: 'X', to: 'E', kind: 'predication' }),
  q: Object.freeze({ from: 'E', to: 'X', kind: 'inversion' }),
  i: Object.freeze({ from: 'X', to: 'M', kind: 'enter' }),
  r: Object.freeze({ from: 'M', to: 'X', kind: 'return' }),
  j: Object.freeze({ from: 'E', to: 'M', kind: 'enter' }),
  s: Object.freeze({ from: 'M', to: 'E', kind: 'return' })
})

export const LOOPS = Object.freeze({
  L1: Object.freeze(['p', 'q']),
  L2: Object.freeze(['i', 'r']),
  L3: Object.freeze(['j', 's']),
  "L3'": Object.freeze(['p', 'j', 's', 'q'])
})

export const STATUSES = Object.freeze([
  'no_predication',
  'no_inversion',
  'detected',
  'unmediated',
  'trivial_middle',
  'incomplete',
  'non_commuting',
  'equivocation',
  'ungrounded',
  'trivial_equivalence',
  'mediated',
  'proved',
  'unknown'
])

const REQUIRED_STATUSES = Object.freeze([
  'no_predication',
  'no_inversion',
  'detected',
  'unmediated',
  'trivial_middle',
  'incomplete',
  'non_commuting',
  'equivocation',
  'ungrounded',
  'trivial_equivalence',
  'mediated',
  'proved',
  'unknown'
])

// Compose a list of edge ids and return its start/end. A loop is well-formed
// only when every edge starts where the previous one ended.
export function chainEndpoints(edgeIds) {
  if (!Array.isArray(edgeIds) || edgeIds.length === 0) {
    return { ok: false, reason: 'empty path' }
  }
  const first = EDGES[edgeIds[0]]
  if (!first) return { ok: false, reason: `unknown edge: ${edgeIds[0]}` }
  let from = first.from
  let to = first.to
  for (let index = 1; index < edgeIds.length; index += 1) {
    const edge = EDGES[edgeIds[index]]
    if (!edge) return { ok: false, reason: `unknown edge: ${edgeIds[index]}` }
    if (edge.from !== to) {
      return {
        ok: false,
        reason: `gap: ${edgeIds[index - 1]} ends at ${to}, ${edgeIds[index]} starts at ${edge.from}`
      }
    }
    to = edge.to
  }
  return { ok: true, from, to }
}

// The M0 self-check: the frozen manifest must be internally consistent.
export function validateManifest() {
  const checks = []

  for (const [name, edgeIds] of Object.entries(LOOPS)) {
    const result = chainEndpoints(edgeIds)
    const expectedBase = name === 'L3' ? 'E' : 'X'
    checks.push({
      id: `loop:${name}`,
      ok: Boolean(result.ok) && result.from === expectedBase && result.to === expectedBase,
      detail: result.ok ? `${result.from}→${result.to}` : result.reason,
      expected: `${expectedBase}→${expectedBase}`
    })
  }

  checks.push({
    id: "conjugation:L3'",
    ok: JSON.stringify(LOOPS["L3'"]) === JSON.stringify(['p', ...LOOPS.L3, 'q']),
    detail: `L3' = ${LOOPS["L3'"].join(';')}`,
    expected: 'p ; L3 ; q'
  })

  checks.push({
    id: 'statuses:complete',
    ok: REQUIRED_STATUSES.every((status) => STATUSES.includes(status)),
    detail: REQUIRED_STATUSES.filter((status) => !STATUSES.includes(status)).join(',') || 'all present',
    expected: REQUIRED_STATUSES.join(',')
  })

  checks.push({
    id: 'edges:frozen',
    ok: Object.isFrozen(EDGES) && Object.values(EDGES).every((edge) => Object.isFrozen(edge)),
    detail: 'EDGES and each edge are frozen',
    expected: 'frozen'
  })

  checks.push({
    id: 'objects:frozen',
    ok: Object.isFrozen(OBJECTS),
    detail: 'OBJECTS is frozen',
    expected: 'frozen'
  })

  return {
    ok: checks.every((check) => check.ok),
    rulesVersion: RULES_VERSION,
    checks
  }
}
