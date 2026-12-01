// The tool kernel for steps 2-8 and 10.
// Everything here runs inside one tool call; the model sees only the compact
// table, never vectors, cosine matrices, or per-term scores.

import { buildTable, validateTable } from './table.js'
import { searchChunks } from './cosine.js'
import { retrievalFunnel, srlCandidates } from './retrieval.js'
import { refineWithSrl } from '../semantic/srl.js'
import { DEFAULT_LEXICAL, getLexicalProvider } from '../semantic/lexical.js'
import { buildMatrix27 } from './matrix.js'
import { analyzeTopicRole } from './topic-role.js'

export function compactCells(table) {
  const out = {}
  for (const circle of ['check', 'answer', 'derive']) {
    out[circle] = {}
    for (const col of ['X', 'E', 'M']) {
      const c = table.cells?.[circle]?.[col]
      out[circle][col] = c
        ? { term: c.term, related: c.related || [], role: c.role || '' }
        : { term: '', related: [], role: '' }
    }
  }
  return out
}

export async function runPipeline({
  question,
  kb,
  kbQuery,
  topK = 6,
  memory = [],
  settings = null,
  srlProvider = null,
  lexicalProvider = null,
  previousMatrix = null
}) {
  const active = settings || { lexical: 'tfidf', srl: null }
  const lexical = lexicalProvider || getLexicalProvider(active.lexical) || DEFAULT_LEXICAL
  const srlName = srlProvider || active.srl || null
  const query = kbQuery || question
  const coarseSearch = typeof lexical.search === 'function'
    ? lexical.search
    : (q, chunks, k) => searchChunks(q, chunks, k)
  let coarse = []
  if ((kb?.chunks || []).length) {
    try {
      coarse = coarseSearch(query, kb.chunks, Math.max(12, topK * 3)) || []
    } catch {
      coarse = searchChunks(query, kb.chunks, Math.max(12, topK * 3))
    }
  }
  coarse = coarse.map(hit => (typeof hit === 'string' ? { text: hit } : hit))
  const funnel = retrievalFunnel(
    question,
    coarse.map(hit => hit.text),
    memory,
    topK,
    lexical
  )
  const contexts = funnel.contexts
  const table = buildTable(question, contexts, memory)
  const providers = {
    lexical: lexical.name || 'custom',
    srl: srlName
  }
  if (!table.ok) {
    return {
      ok: false,
      error: table.reason,
      providers,
      retrieval: funnel.summary
    }
  }
  table.retrieval = funnel.summary
  table.providers = providers
  const validation = validateTable(table)
  const candidateSet = srlCandidates(table, validation, null)
  let srl = candidateSet
  if (srlName && candidateSet.candidates.length) {
    const refined = await refineWithSrl(
      srlName,
      question,
      candidateSet.candidates,
      table
    )
    srl = { ...candidateSet, ...refined, candidates: candidateSet.candidates }
  }
  table.srl = srl
  const topicRole = analyzeTopicRole({
    table,
    question,
    contexts,
    memory,
    scope: active.scope || 'workspace',
    srl
  })
  const matrix = buildMatrix27({
    table,
    topicRole,
    previous: previousMatrix,
    srl,
    settings: active
  })
  const inversion = matrix.inversion
  table.topicRole = topicRole
  table.matrix = matrix
  table.needPopup = matrix.needPopup
  return {
    ok: true,
    table,
    cells: compactCells(table),
    questionTerms: table.questionTerms || [],
    memoryUpdates: table.memoryUpdates || [],
    retrieval: funnel.summary,
    srl,
    topicRole,
    matrixFull: matrix,
    needPopup: matrix.needPopup,
    reason: matrix.reason,
    inversion,
    providers,
    validation
  }
}
