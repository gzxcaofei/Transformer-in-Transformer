// Retrieval funnel: lexical cosine -> Ctrl+F literal/expanded hits -> context
// vector filter -> 3 candidates for the merged SRL layer.
//
// The lexical stage is deliberately cheap: coarse chunk cosine first, then
// exact/expanded string search inside those chunks, then a context-vector
// filter. SRL receives the survivors plus their cosine scores.

import { buildDocVectors, cosineMap } from './cosine.js'
import { tokenize, splitSentences } from './text.js'
import { extractLexiconTerms, PHILOSOPHERS } from './lexicon.js'

const LATIN = /[a-zA-Zäöüß]/

export function expandTerm(term, memory = []) {
  const variants = new Set([term])
  const latin = LATIN.test(term)
  if (latin) {
    for (const suffix of ['s', 'es', 'e', 'en', 'n', 'er', 'em', 'ed', 'ing']) {
      variants.add(term + suffix)
    }
  }
  for (const item of memory) {
    if (item.term === term) {
      for (const synonym of item.synonyms || []) variants.add(synonym)
    }
  }
  return [...variants]
}

export function literalSearch(terms, chunks, memory = [], maxHits = 240) {
  const hits = []
  const lowerChunks = chunks.map(chunk => chunk.toLowerCase())
  for (const term of terms) {
    for (const variant of expandTerm(term, memory)) {
      const needle = variant.toLowerCase()
      if (!needle) continue
      const latin = LATIN.test(variant)
      for (let ci = 0; ci < chunks.length; ci += 1) {
        let from = 0
        for (;;) {
          const i = lowerChunks[ci].indexOf(needle, from)
          if (i === -1) break
          if (latin && i > 0 && LATIN.test(lowerChunks[ci][i - 1])) {
            from = i + needle.length
            continue
          }
          const start = Math.max(0, i - 200)
          const end = Math.min(chunks[ci].length, i + needle.length + 200)
          hits.push({
            term,
            variant,
            chunkIndex: ci,
            start,
            window: chunks[ci].slice(start, end)
          })
          if (hits.length >= maxHits) return hits
          from = i + needle.length
        }
      }
    }
  }
  return hits
}

export function contextVectorFilter(hits, query, topK = 6, lexicalProvider = null) {
  if (hits.length === 0) return []
  const texts = [query, ...hits.map(hit => hit.window)]
  let vectors
  try {
    vectors = lexicalProvider && typeof lexicalProvider.vectorize === 'function'
      ? lexicalProvider.vectorize(texts)
      : buildDocVectors(texts).vectors
  } catch {
    vectors = buildDocVectors(texts).vectors
  }
  if (!Array.isArray(vectors) || vectors.length !== texts.length) {
    vectors = buildDocVectors(texts).vectors
  }
  const q = vectors[0]
  const scoreOf = (a, b) => (
    lexicalProvider && typeof lexicalProvider.cosine === 'function'
      ? lexicalProvider.cosine(a, b)
      : cosineMap(a, b)
  )
  const scored = hits
    .map((hit, index) => ({ ...hit, score: scoreOf(q, vectors[index + 1]) }))
    .sort((a, b) => b.score - a.score)
  const seen = new Set()
  const out = []
  for (const hit of scored) {
    const key = `${hit.chunkIndex}:${hit.start}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(hit)
    if (out.length >= topK) break
  }
  return out
}

export function retrievalFunnel(question, coarseChunks, memory = [], topK = 6, lexicalProvider = null) {
  const terms = extractLexiconTerms(question + '\n' + coarseChunks.join('\n'))
    .map(item => item.term)
    .slice(0, 24)
  const hits = literalSearch(terms, coarseChunks, memory)
  const filtered = contextVectorFilter(hits, question, topK, lexicalProvider)
  const contexts = filtered.length > 0
    ? filtered.map(hit => hit.window)
    : coarseChunks.slice(0, topK)
  return {
    terms,
    hits,
    filtered,
    contexts,
    summary: {
      coarse: coarseChunks.length,
      terms: terms.length,
      hits: hits.length,
      filtered: filtered.length,
      lexical: lexicalProvider?.name || 'tfidf',
      srl: 'pending'
    }
  }
}

export function srlCandidates(table, validation, inversion) {
  const out = []
  const seen = new Set()
  const question = String(table.question || '')
  const hasCJK = /[\u4e00-\u9fff]/.test(question)
  const hasLatin = /[a-zA-Zäöüß]/.test(question)
  const langOk = (term) => {
    if (hasCJK && !hasLatin) return /[\u4e00-\u9fff]/.test(term)
    if (hasLatin && !hasCJK) return /[a-zA-Zäöüß]/.test(term)
    return true
  }
  const push = (candidate) => {
    if (!candidate || !candidate.term || !langOk(candidate.term)) return
    const key = `${candidate.type}:${candidate.term}`
    if (seen.has(key)) return
    seen.add(key)
    out.push(candidate)
  }
  const cellTerms = new Set()
  for (const circle of ['check', 'answer', 'derive']) {
    for (const col of ['X', 'E', 'M']) {
      const c = table.cells?.[circle]?.[col]
      if (!c) continue
      cellTerms.add(c.term)
      for (const r of c.related || []) cellTerms.add(r)
    }
  }
  for (const issue of validation.issues || []) {
    if (issue.code === 'POSSIBLE_SYNONYM' || issue.code === 'DUPLICATE_TERM') {
      push({ type: 'synonym', term: issue.a || issue.term, detail: issue })
    }
  }
  if (inversion?.isInversionDetected) {
    push({ type: 'inversion', term: inversion.topTerm, subject: inversion.syntacticSubject })
  }
  for (const term of table.questionTerms || []) {
    if (!cellTerms.has(term) && !PHILOSOPHERS.has(term)) push({ type: 'question-gap', term })
  }
  for (const item of (table.topTerms || []).slice(0, 6)) {
    if (item.score < 0.05 && !PHILOSOPHERS.has(item.term)) {
      push({ type: 'low-centrality', term: item.term, score: item.score })
    }
  }
  for (const item of (table.topTerms || []).slice(0, 8)) {
    if (!cellTerms.has(item.term) && !PHILOSOPHERS.has(item.term)) {
      push({ type: 'related-weak', term: item.term, score: item.score })
    }
  }
  if (out.length < 3) {
    const x = table.cells?.answer?.X?.term
    if (x) push({ type: 'role-check', term: x })
  }
  return {
    mode: 'lexical-only',
    candidates: out.slice(0, 3),
    note: 'Exactly three candidates for the merged SRL layer; lexical stage already narrowed the set.'
  }
}
