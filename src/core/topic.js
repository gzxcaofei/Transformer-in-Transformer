// Claimed topic, true topic, their relation, and the inversion verdict.
//
//   claimed topic  what the syntax puts in the subject slot
//   true topic     what the semantics gathers around (centrality), with the
//                  argument graph deciding while the corpus is still small
//   inversion      claimed != true, subject share >= 0.60, and the relation
//                  "claimed is attribute-of true" holds with confidence >= 0.70
//
// All numbers come from counts and cosines. Nothing here reads a prompt.

import { BEARING, CONCEPTS, isTransparent, isVerbal, META, PERSONS, PRONOUNS } from './lexicon.js'
import { argumentTerms } from './clause.js'
import { centrality, focusTerms, similarityMatrix } from './space.js'
import { EDGES, LOOPS } from './rules.js'
import { byText, clamp01, round } from './text.js'

export const DEFAULT_THRESHOLDS = Object.freeze({ subjectShareMin: 0.6, relationConfidenceMin: 0.7 })

// Evidence mass at which semantics and syntax weigh the same.
const KAPPA = 6
// Mediation holds when the loops agree at least this far.
const COMMUTE_MIN = 0.5

const subjectsOf = clause => (clause.passive ? clause.surface || [] : clause.subj)
const weightOf = clause => (clause.w ?? 1) * (clause.implied ? 0.5 : 1) * (clause.relative ? 0.6 : 1)

function candidatesOf(clauses) {
  const terms = argumentTerms(clauses)
  const usable = terms.filter(term => !PERSONS.has(term) && !PRONOUNS.has(term) && !META.has(term))
  const concrete = usable.filter(term => !isTransparent(term))
  return concrete.length > 0 ? concrete : usable
}

// Where a term stands in each clause: subject beats object beats oblique.
function roleCounts(clauses, candidates) {
  const counts = new Map(candidates.map(term => [term, { subj: 0, obj: 0, obl: 0, owner: 0, owned: 0, total: 0 }]))
  clauses.forEach(clause => {
    const w = weightOf(clause)
    const subjects = new Set(subjectsOf(clause))
    const objects = new Set(clause.passive ? [] : clause.obj)
    const oblique = new Set(clause.passive ? [...clause.subj, ...clause.obl] : clause.obl)
    const owners = new Set(clause.poss.map(pair => pair[0]))
    const owned = new Set(clause.poss.map(pair => pair[1]))
    for (const [term, count] of counts) {
      const role = subjects.has(term) ? 'subj'
        : objects.has(term) ? 'obj'
          : oblique.has(term) ? 'obl'
            : owners.has(term) ? 'owner'
              : owned.has(term) ? 'owned' : null
      if (!role) continue
      count[role] += w
      count.total += w
    }
  })
  return counts
}

// Argument graph: predication flows to what bears it. A governing subject
// passes over to its object, a bearing subject (具有, 包含, 需要) keeps it, a
// predicate nominal is said of its subject, an attribute belongs to its owner.
// Every node keeps a share of its own mass; the stationary mass of the walk is
// the structural weight.
const RETAIN = 0.5
function structuralWeights(clauses, candidates) {
  const nodes = [...candidates]
  const index = new Map(nodes.map((term, i) => [term, i]))
  const flow = nodes.map(() => new Map())
  const edge = (from, to, w) => {
    const i = index.get(from)
    const j = index.get(to)
    if (i === undefined || j === undefined || i === j) return
    flow[i].set(j, (flow[i].get(j) || 0) + w)
  }
  for (const clause of clauses) {
    const w = weightOf(clause)
    if (clause.kind === 'copula') {
      for (const complement of clause.obj) for (const subject of clause.subj) edge(complement, subject, w)
    } else if (clause.kind === 'relation') {
      for (const a of clause.coord) for (const b of clause.coord) edge(a, b, w * 0.5)
    } else if (clause.kind === 'action') {
      const bearing = BEARING.has(clause.pred)
      for (const subject of clause.subj) {
        for (const object of clause.obj) bearing ? edge(object, subject, w) : edge(subject, object, w)
        for (const term of clause.obl) edge(subject, term, w * 0.5)
      }
    }
    for (const [owner, owned, strength = 1] of clause.poss) edge(owned, owner, w * 0.8 * strength)
  }
  const n = nodes.length
  if (n === 0) return new Map()
  let rank = nodes.map(() => 1 / n)
  for (let step = 0; step < 60; step += 1) {
    const next = nodes.map(() => 0.15 / n)
    let dangling = 0
    flow.forEach((targets, i) => {
      const sum = [...targets.values()].reduce((a, b) => a + b, 0)
      if (sum === 0) { dangling += rank[i]; return }
      next[i] += 0.85 * rank[i] * (RETAIN / (sum + RETAIN))
      for (const [j, w] of targets) next[j] += 0.85 * rank[i] * (w / (sum + RETAIN))
    })
    rank = next.map(value => value + 0.85 * dangling / n)
  }
  const top = Math.max(...rank)
  return new Map(nodes.map((term, i) => [term, round(rank[i] / top, 6)]))
}

function normaliseByMax(map, terms) {
  const top = Math.max(0, ...terms.map(term => map.get(term) || 0))
  return term => (top > 0 ? (map.get(term) || 0) / top : 0)
}

// Directed syntactic evidence "claimed is said as if it governed true".
function relationEvidence(clauses, claimed, truth) {
  let forward = 0
  let backward = 0
  let joint = 0
  let equal = 0
  let predicated = 0
  for (const clause of clauses) {
    const w = weightOf(clause)
    const slots = new Set([...clause.subj, ...clause.obj, ...clause.obl, ...clause.coord, ...clause.poss.flatMap(pair => pair.slice(0, 2))])
    if (!slots.has(claimed) || !slots.has(truth)) continue
    joint += w
    const ownersOf = term => clause.poss.filter(pair => pair[1] === term).map(pair => pair[0])
    // 伦理要求算法透明: the bearer inside the complement counts almost fully.
    const reaches = (list, term) => list.includes(term) ? 1 : (list.some(item => ownersOf(item).includes(term)) ? 0.85 : 0)
    const subjects = clause.subj
    const patients = [...clause.obj, ...clause.obl]
    if (clause.kind === 'relation') { equal += w; continue }
    if (clause.kind === 'copula') {
      if (subjects.includes(claimed) && reaches(clause.obj, truth)) predicated += w
      if (subjects.includes(truth) && reaches(clause.obj, claimed)) backward += w
    } else {
      const there = subjects.includes(claimed) ? w * reaches(patients, truth) : 0
      const back = subjects.includes(truth) ? w * reaches(patients, claimed) : 0
      if (BEARING.has(clause.pred)) { forward += back; backward += there } else { forward += there; backward += back }
    }
    for (const [owner, owned, strength = 1] of clause.poss) {
      if (owner === truth && owned === claimed) forward += w * 0.8 * strength
      if (owner === claimed && owned === truth) backward += w * 0.8 * strength
    }
  }
  return { forward, backward, joint, equal, predicated }
}

function classifyRelation(evidence) {
  const { forward, backward, equal, predicated } = evidence
  if (forward > 0 && forward >= backward) return 'attribute-of'
  if (predicated > 0 && predicated >= backward) return 'predicate-of'
  if (backward > 0) return 'bearer-of'
  if (equal > 0) return 'coordinate'
  return 'associated'
}

// Mediation graph S = (X, E, M; p q i r j s). Edge weight = P(to | from) in the
// context space. The frozen condition is L1 ~ L2 and L1 ~ L3'.
export function mediation(space, X, E, M, { predication, same, accepted }) {
  const nodes = { X, E, M }
  const edges = {}
  for (const [id, { from, to }] of Object.entries(EDGES)) edges[id] = round(space.given(nodes[from], nodes[to]), 4)
  const loops = {}
  for (const [name, path] of Object.entries(LOOPS)) loops[name] = round(path.reduce((product, id) => product * edges[id], 1), 4)
  const agree = (a, b) => (Math.max(a, b) === 0 ? 0 : Math.min(a, b) / Math.max(a, b))
  const commute = round(Math.min(agree(loops.L1, loops.L2), agree(loops.L1, loops["L3'"])), 4)
  let status
  if (!predication) status = 'no_predication'
  else if (same) status = 'no_inversion'
  else if (!M) status = 'unmediated'
  else if (M === X || M === E) status = 'trivial_middle'
  else if (Object.values(edges).some(value => value === 0)) status = 'incomplete'
  else if (Object.values(edges).every(value => value === 1)) status = 'trivial_equivalence'
  else if (commute < COMMUTE_MIN) status = 'non_commuting'
  else status = accepted ? 'proved' : 'mediated'
  return { edges, loops, commute, status }
}

/**
 * @param clauses  syntax evidence of the question (weighted)
 * @param past     syntax evidence of earlier turns (already decayed)
 * @param space    cosine space over question, dialogue, corpus
 * @param recall   structural memory: { prior(term) -> bonus, ruling(claimed, truth) }
 */
export function analyzeTopic({ clauses, past = [], space, recall = null, thresholds = DEFAULT_THRESHOLDS }) {
  const candidates = candidatesOf(clauses)
  const predicates = [...new Set(clauses.filter(clause => clause.kind === 'action' && clause.pred).map(clause => clause.pred))]
  const limits = { ...DEFAULT_THRESHOLDS, ...(thresholds || {}) }
  if (candidates.length === 0) return null

  const dialogue = [...(recall?.weights || new Map()).entries()]
    .sort((a, b) => b[1] - a[1] || byText(a[0], b[0]))
    .map(([term]) => term)
    .filter(term => !candidates.includes(term))
    .slice(0, 20)
  // A long text has more terms than the matrix; the heaviest ones are its nodes.
  const heavy = [...candidates, ...predicates.filter(term => !candidates.includes(term))]
    .map((term, i) => [term, space.mass(term), i])
    .sort((a, b) => b[1] - a[1] || a[2] - b[2])
    .slice(0, 40)
    .map(([term]) => term)
  const core = [...heavy, ...dialogue].slice(0, 56)
  const focus = focusTerms(space, core)
  const similarity = similarityMatrix(space, focus)
  const central = centrality(similarity, core)
  const everything = [...clauses, ...past.filter(clause => argumentTerms([clause]).some(term => candidates.includes(term)))]
  const structural = structuralWeights(everything, [...new Set([...candidates, ...argumentTerms(everything)])])
  const roles = roleCounts(clauses, candidates)

  // Claimed topic: most subject mass in the question itself. A known concept
  // outweighs a word that occurs once and nowhere else.
  // In a short question every word is deliberate. A predicate word in a noun
  // slot (出于, 提出) names a concept only when nothing better does.
  const solid = term => (clauses.length < 4 || CONCEPTS.has(term) || recall?.weights?.has(term) || space.df(term) > 2 ? 1 : 0.6)
    * (isVerbal(term) ? 0.5 : 1)
  const bySubject = [...candidates].sort((a, b) => roles.get(b).subj * solid(b) - roles.get(a).subj * solid(a) || candidates.indexOf(a) - candidates.indexOf(b))
  let claimed = bySubject[0]

  // True topic: lambda * semantics + (1 - lambda) * syntax.
  const evidence = space.rows.filter(row => candidates.some(term => row.terms.includes(term))).length
  const lambda = evidence / (evidence + KAPPA)
  const semantic = normaliseByMax(central, candidates)
  const syntactic = normaliseByMax(structural, candidates)
  const scores = new Map(candidates.map(term => [
    term,
    round((lambda * semantic(term) + (1 - lambda) * syntactic(term)) * (0.5 + 0.5 * solid(term)) + (recall?.prior?.(claimed, term) || 0), 6)
  ]))
  const ranked = [...candidates].sort((a, b) => scores.get(b) - scores.get(a) || roles.get(b).total - roles.get(a).total || candidates.indexOf(a) - candidates.indexOf(b) || byText(a, b))
  let truth = ranked[0]

  // No subject slot is filled: nothing is claimed against the true topic.
  if (roles.get(claimed).subj === 0) claimed = truth

  // A margin below noise is identity, not difference.
  const margin = scores.get(truth) > 0 ? (scores.get(truth) - scores.get(claimed)) / scores.get(truth) : 0
  if (truth !== claimed && margin < 0.02) truth = claimed

  // "A 与 B 的关系": both stand as equals; what owns them is no third party.
  const equals = clauses.find(clause => clause.kind === 'relation' && clause.coord.includes(claimed))
  if (equals && !equals.coord.includes(truth)) truth = claimed

  const ruling = recall?.ruling?.(claimed, truth) || null
  if (ruling === 'reject') truth = claimed

  const share = roles.get(claimed).total > 0 ? roles.get(claimed).subj / roles.get(claimed).total : 0
  const relationFacts = relationEvidence(everything, claimed, truth)
  const relation = truth === claimed ? 'identity' : classifyRelation(relationFacts)
  const gap = truth === claimed ? 0 : clamp01(margin)
  const subsume = truth === claimed ? 0 : clamp01(space.given(claimed, truth) - space.given(truth, claimed))
  let confidence = 1
  if (truth !== claimed) {
    const directed = relationFacts.forward + relationFacts.backward
    const purity = directed > 0 ? relationFacts.forward / directed : 0
    const cover = relationFacts.joint > 0 ? Math.min(1, relationFacts.forward / relationFacts.joint) : 0
    const syntax = 0.85 * purity * cover
    confidence = 1 - (1 - syntax) * (1 - 0.6 * gap) * (1 - 0.5 * subsume)
  }
  // "算法的偏见来自哪里": the subject phrase already names its bearer, so the
  // attribute is not standing in the bearer's place.
  const acknowledged = clauses.some(clause => subjectsOf(clause).includes(claimed)
    && clause.poss.some(([owner, owned, strength = 1]) => owner === truth && owned === claimed && strength >= 0.5)
    && ![...clause.obj, ...clause.obl].includes(truth))
  const detected = truth !== claimed
    && !acknowledged
    && relation === 'attribute-of'
    && share >= limits.subjectShareMin
    && confidence >= limits.relationConfidenceMin

  // Middle: the predicate that links both, else the term closest to both.
  const linking = clauses.find(clause => clause.kind === 'action' && clause.pred
    && subjectsOf(clause).includes(claimed) && [...clause.obj, ...clause.obl, ...clause.subj].includes(truth))?.pred
  const middleScore = term => Math.sqrt(similarity.sim(claimed, term) * similarity.sim(term, truth)) * (term === linking ? 1.25 : 1)
  const middles = focus
    .filter(term => term !== claimed && term !== truth && !PERSONS.has(term))
    .sort((a, b) => middleScore(b) - middleScore(a) || byText(a, b))
  const middle = (space.size <= 2 && linking) || middles[0] || linking || ''

  const predication = clauses.some(clause => clause.kind !== 'nominal' && clause.subj.length > 0)
  const graph = mediation(space, truth, claimed, middle, {
    predication, same: truth === claimed, accepted: ruling === 'accept'
  })
  // Predicate of the claimed topic: a verb, else the aspect or complement.
  const predicateOf = clause => (clause.kind === 'action' ? clause.pred
    : clause.kind === 'relation' ? clause.pred
      : clause.aspect || clause.obj.find(term => term !== claimed) || '')
  const mainClause = clauses.find(clause => subjectsOf(clause).includes(claimed) && predicateOf(clause)) || clauses.find(predicateOf) || null
  const slot = term => {
    const count = roles.get(term)
    if (!count) return 'ground'
    if (count.subj >= Math.max(count.obj, count.obl, count.owner, 1e-9)) return 'subject'
    if (count.obj >= Math.max(count.obl, count.owner) && count.obj > 0) return 'object'
    if (count.obl > 0) return 'oblique'
    return count.owner > 0 ? 'owner' : 'ground'
  }

  return {
    candidates,
    predicates,
    claimed,
    truth,
    relation,
    detected,
    ruling,
    subjectShare: round(share),
    confidence: round(clamp01(confidence)),
    margin: round(margin),
    lambda: round(lambda),
    evidence,
    predicate: mainClause ? predicateOf(mainClause) : '',
    middle,
    middles: middles.slice(0, 8),
    graph,
    slots: Object.fromEntries(candidates.map(term => [term, slot(term)])),
    acknowledged,
    scores: Object.fromEntries(ranked.slice(0, 8).map(term => [term, {
      score: round(scores.get(term)),
      centrality: round(central.get(term) || 0),
      structure: round(structural.get(term) || 0)
    }])),
    thresholds: limits,
    focus,
    similarity,
    central,
    structural
  }
}
