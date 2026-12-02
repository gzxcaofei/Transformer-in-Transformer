// Structural memory. The stored facts are turn records (question, syntax,
// reading, ruling); everything the table needs is folded from them. Because the
// fold is pure, taking a turn out and folding again gives exactly the memory
// that would exist had that turn never happened.

import { argumentTerms } from './clause.js'
import { byText } from './text.js'

const DECAY = 0.92
const OTHER_SESSION = 0.5
const REPLY = 0.6
// Contexts fade; topic-role records and rulings do not.
const FADED = 0.01

export function stableKey(truth, claimed, relation) {
  return `${truth}/${claimed}/${relation}`
}

const pairKey = (claimed, truth) => `${claimed}\u0000${truth}`

/**
 * @param turns     active turn records, oldest first
 * @param rulings   active human rulings [{ claimed, truth, decision }], oldest first
 * @param sessionId the session that asks now
 * @param seeds     concept terms of the question (structural recall filter)
 */
export function foldMemory({ turns = [], rulings = [], sessionId = null, seeds = [] }) {
  const seedSet = new Set(seeds)
  const contexts = []
  const clauses = []
  const weights = new Map()
  const pairs = new Map()
  const bySet = new Map()
  const ruled = new Map()
  let previousTheme = ''
  let last = null
  let lastHere = null

  turns.forEach((turn, i) => {
    const age = turns.length - i
    const same = sessionId !== null && turn.sessionId === sessionId
    // Other sessions speak only where the structure meets the question.
    const related = same || (turn.contexts || []).some(list => list.some(term => seedSet.has(term)))
    const w = DECAY ** (age - 1) * (same ? 1 : OTHER_SESSION)
    if (related && w >= FADED) {
      for (const list of turn.contexts || []) contexts.push({ terms: list, w, ref: `问${turn.n}` })
      for (const list of turn.reply || []) contexts.push({ terms: list, w: w * REPLY, ref: `答${turn.n}` })
      for (const clause of turn.clauses || []) clauses.push({ ...clause, w: (clause.w ?? 1) * w })
      const nominal = argumentTerms(turn.clauses || [])
      for (const term of nominal) weights.set(term, (weights.get(term) || 0) + w)
      for (const list of turn.reply || []) for (const term of new Set(list)) if (weights.has(term) || seedSet.has(term)) weights.set(term, (weights.get(term) || 0) + w * REPLY * 0.2)
    }

    const { reading } = turn
    if (reading) {
      const key = stableKey(reading.truth, reading.claimed, reading.relation)
      const set = [reading.truth, reading.claimed].sort(byText).join('\u0000')
      const entry = pairs.get(key) || { key, truth: reading.truth, claimed: reading.claimed, relation: reading.relation, count: 0, version: 0, related: false }
      entry.count += 1
      entry.version += 1
      entry.confidence = reading.confidence
      entry.status = reading.status
      entry.accepted = entry.accepted || turn.decision === 'accept'
      entry.superseded = false
      entry.related = entry.related || related
      entry.order = i
      // The same two concepts in another relation: the newer one stands.
      const older = bySet.get(set)
      if (older && older !== key && pairs.has(older)) pairs.get(older).superseded = true
      bySet.set(set, key)
      pairs.set(key, entry)
      if (turn.decision === 'accept' && reading.truth !== reading.claimed) ruled.set(pairKey(reading.claimed, reading.truth), { decision: 'accept', at: turn.at })
      if (same) previousTheme = reading.truth
    }
    last = turn
    if (same) lastHere = turn
  })
  for (const ruling of rulings) {
    const key = pairKey(ruling.claimed, ruling.truth)
    const known = ruled.get(key)
    if (!known || String(ruling.at) >= String(known.at)) ruled.set(key, { decision: ruling.decision, at: ruling.at })
  }

  const ruling = (claimed, truth) => ruled.get(pairKey(claimed, truth))?.decision || null

  // Memory speaks before the corpus does: a confirmed bearer keeps its place.
  const prior = (claimed, term) => (ruling(claimed, term) === 'accept' ? 0.15 : 0)

  // M circle of the table: the record this reading revises, or, when the
  // question itself shows no displacement, the confirmed record its topic is in.
  const recall = topic => {
    const own = pairs.get(stableKey(topic.truth, topic.claimed, topic.relation))
    const fresh = entry => ({
      truth: topic.truth,
      claimed: topic.claimed,
      relation: topic.relation,
      confidence: topic.confidence,
      status: topic.graph.status,
      stableKey: stableKey(topic.truth, topic.claimed, topic.relation),
      count: (entry?.count || 0) + 1,
      version: (entry?.version || 0) + 1,
      truthWeight: topic.scores[topic.truth]?.score ?? 1,
      claimedWeight: topic.subjectShare,
      recalled: false
    })
    if (topic.truth !== topic.claimed) return fresh(own)
    const held = [...pairs.values()]
      .filter(entry => entry.related && !entry.superseded && entry.accepted && entry.truth !== entry.claimed
        && (entry.claimed === topic.claimed || entry.truth === topic.claimed)
        && ruling(entry.claimed, entry.truth) !== 'reject')
      .sort((a, b) => b.count - a.count || b.order - a.order)[0]
    if (!held) return fresh(own)
    return {
      truth: held.truth,
      claimed: held.claimed,
      relation: held.relation,
      confidence: held.confidence,
      status: held.status,
      stableKey: held.key,
      count: held.count,
      version: held.version,
      truthWeight: topic.scores[held.truth]?.score ?? held.confidence,
      claimedWeight: topic.scores[held.claimed]?.score ?? topic.subjectShare,
      recalled: true
    }
  }

  return { contexts, clauses, weights, pairs, ruling, prior, recall, previousTheme, last, lastHere, size: turns.length }
}
