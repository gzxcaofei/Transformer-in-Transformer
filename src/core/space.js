// The cosine space. Rows are terms, columns are contexts (clauses); entries are
// TF-IDF weights normalised per context. Centrality is the mean similarity of a
// term to every other focus term, i.e. one minus its mean semantic distance.

import { byText, round } from './text.js'

// contexts: [{ terms: string[], w: number, ref: string }]
export function buildSpace(contexts) {
  const rows = contexts
    .map(context => ({ ...context, terms: context.terms.filter(Boolean) }))
    .filter(context => context.terms.length > 0 && context.w > 0)
  const df = new Map()
  for (const row of rows) for (const term of new Set(row.terms)) df.set(term, (df.get(term) || 0) + 1)
  const total = rows.length
  const idf = term => Math.log((total + 1) / ((df.get(term) || 0) + 1)) + 1

  const vectors = new Map()
  const mass = new Map()
  const members = rows.map(() => new Set())
  rows.forEach((row, column) => {
    const tf = new Map()
    for (const term of row.terms) tf.set(term, (tf.get(term) || 0) + 1)
    let norm = 0
    const weights = []
    for (const [term, count] of tf) {
      const value = (count / row.terms.length) * idf(term)
      weights.push([term, value])
      norm += value * value
    }
    norm = Math.sqrt(norm) || 1
    for (const [term, value] of weights) {
      if (!vectors.has(term)) vectors.set(term, new Map())
      vectors.get(term).set(column, (value / norm) * Math.sqrt(row.w))
      mass.set(term, (mass.get(term) || 0) + row.w)
      members[column].add(term)
    }
  })
  const norms = new Map()
  for (const [term, vector] of vectors) {
    let sum = 0
    for (const value of vector.values()) sum += value * value
    norms.set(term, Math.sqrt(sum))
  }

  const cosine = (a, b) => {
    if (a === b) return vectors.has(a) ? 1 : 0
    const va = vectors.get(a)
    const vb = vectors.get(b)
    if (!va || !vb) return 0
    const [small, large] = va.size <= vb.size ? [va, vb] : [vb, va]
    let dot = 0
    for (const [column, value] of small) {
      const other = large.get(column)
      if (other) dot += value * other
    }
    const scale = norms.get(a) * norms.get(b)
    return scale > 0 ? Math.min(1, dot / scale) : 0
  }

  // P(b | a): how far the contexts of a lie inside the contexts of b. The
  // asymmetry of the two directions is the subsumption measure.
  const given = (a, b) => {
    const va = vectors.get(a)
    if (!va || !vectors.has(b)) return 0
    if (a === b) return 1
    let joint = 0
    for (const column of va.keys()) if (members[column].has(b)) joint += rows[column].w
    return joint / mass.get(a)
  }

  return {
    size: total,
    rows,
    has: term => vectors.has(term),
    terms: () => [...vectors.keys()],
    df: term => df.get(term) || 0,
    mass: term => mass.get(term) || 0,
    idf,
    cosine,
    given
  }
}

// Focus: the text's own terms (question, then dialogue) plus the strongest
// neighbours the corpus offers.
export function focusTerms(space, seeds, limit = 64) {
  const known = [...new Set(seeds)].filter(term => space.has(term)).slice(0, limit)
  const score = new Map()
  for (const seed of known) {
    for (const term of space.terms()) {
      if (known.includes(term)) continue
      const value = space.cosine(seed, term)
      if (value > 0) score.set(term, (score.get(term) || 0) + value)
    }
  }
  const neighbours = [...score.entries()]
    .sort((a, b) => b[1] - a[1] || space.mass(b[0]) - space.mass(a[0]) || byText(a[0], b[0]))
    .slice(0, Math.max(0, limit - known.length))
    .map(([term]) => term)
  return [...known, ...neighbours]
}

// First-order cosine plus second-order cosine (cosine of the cosine rows): two
// terms that never meet but keep the same company are still close.
export function similarityMatrix(space, focus) {
  const n = focus.length
  const first = focus.map(a => focus.map(b => space.cosine(a, b)))
  const norms = first.map(row => Math.sqrt(row.reduce((sum, value) => sum + value * value, 0)) || 1)
  const matrix = first.map((row, i) => row.map((value, j) => {
    if (i === j) return 1
    let dot = 0
    for (let k = 0; k < n; k += 1) dot += first[i][k] * first[j][k]
    return (value + dot / (norms[i] * norms[j])) / 2
  }))
  const index = new Map(focus.map((term, i) => [term, i]))
  return {
    focus,
    matrix,
    sim: (a, b) => {
      if (a === b) return 1
      const i = index.get(a)
      const j = index.get(b)
      return i === undefined || j === undefined ? 0 : matrix[i][j]
    }
  }
}

// Mean similarity to the terms of the text itself (`core`). Corpus neighbours
// refine the similarities but are no nodes of the text, so a term cannot win
// by being frequent in an unrelated file.
export function centrality({ focus, matrix }, core) {
  const nodes = new Set(core)
  const scores = new Map()
  focus.forEach((term, i) => {
    let sum = 0
    let count = 0
    focus.forEach((other, j) => {
      if (j === i || !nodes.has(other)) return
      sum += matrix[i][j]
      count += 1
    })
    scores.set(term, round(count ? sum / count : 0, 6))
  })
  return scores
}

// Ctrl+F then cosine: literal hits for the question terms, ranked by the cosine
// between the sentence and the question.
export function rankSentences(sentences, terms, limit = 24) {
  const needles = [...new Set(terms)].filter(Boolean)
  if (needles.length === 0 || sentences.length === 0) return []
  const lowered = needles.map(term => term.toLowerCase())
  const hits = []
  for (const sentence of sentences) {
    const low = sentence.text.toLowerCase()
    const present = lowered.filter(term => low.includes(term))
    if (present.length) hits.push({ ...sentence, present })
  }
  const df = new Map()
  for (const hit of hits) for (const term of hit.present) df.set(term, (df.get(term) || 0) + 1)
  const weight = term => Math.log((hits.length + 1) / ((df.get(term) || 0) + 1)) + 1
  const queryNorm = Math.sqrt(lowered.reduce((sum, term) => sum + weight(term) ** 2, 0)) || 1
  return hits
    .map(hit => {
      let dot = 0
      for (const term of hit.present) dot += weight(term) ** 2
      const lengthPenalty = Math.sqrt(1 + hit.text.length / 120)
      return { ...hit, score: dot / (queryNorm * Math.sqrt(dot) * lengthPenalty) }
    })
    .sort((a, b) => b.score - a.score || byText(a.ref, b.ref))
    .slice(0, limit)
}
