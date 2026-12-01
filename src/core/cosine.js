// Deterministic TF-IDF cosine utilities. No embeddings, no network, no prompt.

import { tokenize, termFrequency, uniqueTerms } from './text.js'

export function buildDocVectors(texts) {
  const docs = texts.map(tokenize)
  const df = new Map()
  for (const doc of docs) {
    for (const term of new Set(doc)) df.set(term, (df.get(term) || 0) + 1)
  }
  const n = docs.length || 1
  const idf = new Map()
  for (const [term, count] of df) idf.set(term, Math.log((n + 1) / (count + 1)) + 1)
  const vectors = docs.map(doc => {
    const tf = termFrequency(doc)
    const len = doc.length || 1
    const vec = new Map()
    for (const [term, count] of tf) {
      vec.set(term, (count / len) * (idf.get(term) || 1))
    }
    return vec
  })
  return { docs, vectors, idf }
}

export function cosineMap(a, b) {
  let dot = 0
  let na = 0
  let nb = 0
  for (const v of a.values()) na += v * v
  for (const v of b.values()) nb += v * v
  if (na === 0 || nb === 0) return 0
  const [small, large] = a.size <= b.size ? [a, b] : [b, a]
  for (const [k, v] of small) {
    const w = large.get(k)
    if (w) dot += v * w
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb))
}

export function termVectors(texts) {
  const { docs, vectors } = buildDocVectors(texts)
  const terms = uniqueTerms(texts).map(x => x.term)
  const termVec = new Map()
  for (const term of terms) {
    const vec = new Map()
    for (let i = 0; i < docs.length; i += 1) {
      if (docs[i].includes(term)) vec.set(String(i), vectors[i].get(term) || 0)
    }
    termVec.set(term, vec)
  }
  return { terms, termVec, docs, docVectors: vectors }
}

export function centrality(texts) {
  const { terms, termVec } = termVectors(texts)
  const scores = new Map()
  for (const term of terms) {
    let sum = 0
    let count = 0
    for (const other of terms) {
      if (other === term) continue
      sum += cosineMap(termVec.get(term), termVec.get(other))
      count += 1
    }
    scores.set(term, count ? sum / count : 0)
  }
  return [...scores.entries()]
    .map(([term, score]) => ({ term, score }))
    .sort((a, b) => b.score - a.score || a.term.localeCompare(b.term))
}

export function termCosineMatrix(texts) {
  const { terms, termVec } = termVectors(texts)
  const matrix = new Map()
  for (const a of terms) {
    for (const b of terms) {
      if (a >= b) continue
      matrix.set(`${a}\u0000${b}`, cosineMap(termVec.get(a), termVec.get(b)))
    }
  }
  const get = (a, b) => {
    if (a === b) return 1
    const [x, y] = a < b ? [a, b] : [b, a]
    return matrix.get(`${x}\u0000${y}`) || 0
  }
  return { terms, get }
}

export function clusterTerms(texts, threshold = 0.85) {
  const { terms } = termVectors(texts)
  const parent = new Map(terms.map(t => [t, t]))
  const find = x => {
    let r = x
    while (parent.get(r) !== r) r = parent.get(r)
    while (parent.get(x) !== r) {
      const next = parent.get(x)
      parent.set(x, r)
      x = next
    }
    return r
  }
  const union = (a, b) => {
    const ra = find(a), rb = find(b)
    if (ra !== rb) parent.set(rb, ra)
  }
  const { get } = termCosineMatrix(texts)
  for (let i = 0; i < terms.length; i += 1) {
    for (let j = i + 1; j < terms.length; j += 1) {
      if (get(terms[i], terms[j]) >= threshold) union(terms[i], terms[j])
    }
  }
  const groups = new Map()
  for (const t of terms) {
    const r = find(t)
    if (!groups.has(r)) groups.set(r, [])
    groups.get(r).push(t)
  }
  return [...groups.values()]
}

export function searchChunks(query, chunks, topK = 5) {
  const texts = [query, ...chunks]
  const { vectors } = buildDocVectors(texts)
  const q = vectors[0]
  return chunks
    .map((text, i) => ({ text, score: cosineMap(q, vectors[i + 1]) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)
}
