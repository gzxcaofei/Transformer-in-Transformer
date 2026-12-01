// 9-cell table construction and lexical validation.
// M1 prototype: domain lexicon + lexical centrality, not neural embeddings.

import { centrality } from './cosine.js'
import { extractLexiconTerms, PHILOSOPHERS, GERMAN_TERMS } from './lexicon.js'
import { segmentTerms } from './segment.js'

const M_TERMS = new Set([
  '中介', '过程', '关系', '劳动', '承认', '转化', '时间', '结构', '运动',
  '经验', '意识', '精神', '反思', '回忆', '斗争', '教化', '扬弃',
  'mediation', 'recognition', 'process', 'relation', 'labour', 'experience', 'spirit',
  'Geist', 'Bewusstsein', 'Selbstbewusstsein', 'Anerkennung', 'Aufhebung',
  'Vermittlung', 'Erfahrung', 'Arbeit', 'Leben', 'Begierde'
])

const PROCESS_WORDS = [...M_TERMS]

const META_TERMS = new Set([
  '根据', '回答', '背景', '原话', '问题', '意义', '定义', '区别', '关系', '条件',
  '过程', '结果', '原因', '解释', '说明', '推理', '论证', '证据', '理由',
  '结论', '内容', '形式', '特征', '结构', '标准', '界限', '限度',
  '请', '请用', '只回答', '不要', '谈', '插件', '工具', '实现', '一段', '通顺', '中文',
  '按照', '之前', '要求', '讨论', '改', '功能', 'ui', '状态', '说明', '模块'
])

function focusFromQuestion(question) {
  const q = String(question || '')
  const patterns = [
    /什么是([^？?。；;，,]{1,20})/,
    /([^？?。；;，,]{1,20})是什么/,
    /如何理解([^？?。；;，,]{1,20})/,
    /([^？?。；;，,]{1,20})的含义/
  ]
  for (const p of patterns) {
    const m = q.match(p)
    if (m) return m[1].trim()
  }
  return null
}

function pickProcess(terms) {
  for (const w of PROCESS_WORDS) {
    const hit = terms.find(t => t === w || t.includes(w))
    if (hit) return hit
  }
  return terms[2] || terms[terms.length - 1]
}

function cell(term, related, source, confidence, definition = '', conceptId = null, role = '') {
  return {
    concept_id: conceptId || `c_${term}`,
    term,
    related: related.filter(x => x && x !== term),
    definition,
    source,
    confidence,
    role
  }
}

function mergeTerms(lexical, general, limit = 48) {
  const out = []
  const seen = new Set()
  for (const item of lexical) {
    if (seen.has(item.term)) continue
    seen.add(item.term)
    out.push(item)
  }
  for (const item of general) {
    const term = item.term
    if (seen.has(term)) continue
    if (out.some(existing => existing.term.includes(term) || term.includes(existing.term))) continue
    seen.add(term)
    out.push(item)
    if (out.length >= limit) break
  }
  return out
}

export function buildTable(question, kbChunks = [], memory = []) {
  const texts = [question, ...kbChunks]
  const allText = texts.join('\n')
  const found = mergeTerms(extractLexiconTerms(allText), segmentTerms(allText))
  if (found.length < 3) {
    return {
      ok: false,
      reason: '术语不足：问题/知识库里没有识别到 3 个领域概念。请提供相关文本，或换一个更具体的问题。',
      candidates: found
    }
  }
  const qTerms = mergeTerms(extractLexiconTerms(question), segmentTerms(question))
  const qFound = qTerms
    .filter(x => x.core && !PHILOSOPHERS.has(x.term) && !META_TERMS.has(x.term))
    .sort((a, b) => a.first - b.first || b.term.length - a.term.length)
  const firstCore = qFound[0]?.term
  const secondCore = qFound[1]?.term
  const ranked = centrality(texts)
  const scoreOf = t => ranked.find(x => x.term === t)?.score || 0
  const qAllRaw = qTerms
  const qSet = new Set(qAllRaw.map(x => x.term))
  const memStats = new Map()
  for (const m of memory) {
    if (!m.term) continue
    const cur = memStats.get(m.term) || { count: 0, id: m.concept_id, roles: new Set(), anchor: null }
    cur.count += m.count || 1
    if (m.concept_id) cur.id = m.concept_id
    if (m.role) cur.roles.add(m.role)
    if (m.anchor) cur.anchor = m.anchor
    memStats.set(m.term, cur)
  }
  const memBoost = t => 1 + Math.min(4, (memStats.get(t)?.count || 0) * 0.5)
  const conceptId = t => memStats.get(t)?.id || `c_${t}`
  const scored = found
    .map(x => ({
      ...x,
      score: scoreOf(x.term),
      rank: (x.core ? 5 : 1)
        * (qSet.has(x.term) ? 3 : 1)
        * (1 + x.freq)
        * (1 + scoreOf(x.term))
        * memBoost(x.term)
    }))
    .sort((a, b) => b.rank - a.rank || b.term.length - a.term.length)
  const terms = scored.map(x => x.term)
  const priorAny = (role) => {
    let best = null
    for (const [term, stat] of memStats) {
      if (!stat.roles.has(role) || !qSet.has(term)) continue
      if (!best || stat.count > best.count) best = { term, count: stat.count }
    }
    return best?.term || null
  }
  const priorFor = (role, anchor) => {
    let best = null
    for (const [term, stat] of memStats) {
      if (stat.anchor !== anchor || !stat.roles.has(role) || !terms.includes(term)) continue
      if (!best || stat.count > best.count) best = { term, count: stat.count }
    }
    return best?.term || null
  }
  const focus = focusFromQuestion(question)
  const focusTerm = focus
    ? terms.find(t => t === focus || t.includes(focus) || focus.includes(t))
    : null
  const X = firstCore || priorAny('claimed/actual') || priorAny('definition')
    || focusTerm
    || terms.find(t => !M_TERMS.has(t) && !PHILOSOPHERS.has(t))
    || terms[0]
  const qProcess = [...qSet].find(t => t !== X && M_TERMS.has(t) && !META_TERMS.has(t))
  const M = qProcess
    || priorFor('inversion-middle', X) || priorFor('example/process', X) || priorFor('proof', X)
    || terms.find(t => t !== X && M_TERMS.has(t))
    || pickProcess(terms.filter(t => t !== X))
  const qAll = qAllRaw
    .filter(x => x.term !== X && x.term !== M && !PHILOSOPHERS.has(x.term) && !META_TERMS.has(x.term))
    .filter(x => !x.term.includes(X) && !X.includes(x.term))
    .filter(x => !x.term.includes(M) && !M.includes(x.term))
    .sort((a, b) => a.first - b.first || b.term.length - a.term.length)
  const E = qAll[0]?.term || priorFor('predicate', X)
    || (secondCore && secondCore !== X && secondCore !== M ? secondCore : null)
    || terms.find(t => t !== X && t !== M && !PHILOSOPHERS.has(t))
    || terms[1]
  const hasCJK = /[\u4e00-\u9fff]/.test(question)
  const hasLatin = /[a-zA-Zäöüß]/.test(question)
  const isGerman = /[äöüß]/i.test(question)
    || /\b(der|die|das|und|ist|ein|eine|einer|des|von|mit|als|nicht|sich|wird|durch)\b/i.test(question)
  const langOk = (term) => {
    if (hasCJK && !hasLatin) return /[\u4e00-\u9fff]/.test(term)
    if (hasLatin && !hasCJK) return /[a-zA-Zäöüß]/.test(term)
    return true
  }
  let relatedPool = terms.filter(t => t !== X && t !== E && t !== M && !META_TERMS.has(t) && langOk(t))
  if (isGerman) {
    const german = relatedPool.filter(t => GERMAN_TERMS.has(t))
    if (german.length > 0) relatedPool = german
  }
  const Erelated = relatedPool.slice(0, 3)
  const conf = t => Number((scored.find(x => x.term === t)?.score || 0).toFixed(4))
  const define = t => {
    const hit = memory.find(m => m.term === t || (m.synonyms || []).includes(t))
    return hit ? hit.definition || '' : ''
  }
  const sourceOf = t => (kbChunks.some(c => String(c).includes(t)) ? 'kb' : 'question')
  const roles = {
    check: { X: 'subject:claimed/actual', E: 'predicate', M: 'middle:misplaced' },
    answer: { X: 'theme', E: 'determination', M: 'example' },
    derive: { X: 'conclusion', E: 'premise', M: 'proof' }
  }
  const cells = {}
  const memoryUpdates = []
  const seenRole = new Set()
  for (const circle of ['check', 'answer', 'derive']) {
    cells[circle] = {}
    for (const col of ['X', 'E', 'M']) {
      const term = col === 'X' ? X : (col === 'E' ? E : M)
      const role = roles[circle][col]
      cells[circle][col] = cell(
        term,
        col === 'E' ? Erelated : [],
        sourceOf(term),
        conf(term),
        define(term),
        conceptId(term),
        role
      )
      const key = `${term}\u0000${role}`
      if (!seenRole.has(key)) {
        seenRole.add(key)
        memoryUpdates.push({
          term,
          concept_id: conceptId(term),
          role,
          anchor: X,
          source: 'question',
          count: 1
        })
      }
    }
  }
  return {
    ok: true,
    question,
    model: 'lexical-v1',
    createdAt: new Date().toISOString(),
    questionTerms: qAllRaw
      .filter(x => !META_TERMS.has(x.term) && !PHILOSOPHERS.has(x.term))
      .map(x => x.term)
      .slice(0, 8),
    topTerms: scored.slice(0, 12),
    cells,
    memoryUpdates
  }
}

export function validateTable(table) {
  const issues = []
  const expected = ['check', 'answer', 'derive']
  const cols = ['X', 'E', 'M']
  const byTerm = new Map()
  for (const circle of expected) {
    if (!table.cells || !table.cells[circle]) {
      issues.push({ code: 'MISSING_CIRCLE', circle })
      continue
    }
    for (const col of cols) {
      const c = table.cells[circle][col]
      if (!c || !c.term) {
        issues.push({ code: 'EMPTY_CELL', circle, col })
        continue
      }
      if (!c.concept_id) issues.push({ code: 'MISSING_ID', circle, col })
      if (byTerm.has(c.term) && byTerm.get(c.term) !== c.concept_id) {
        issues.push({ code: 'DUPLICATE_TERM', term: c.term })
      }
      byTerm.set(c.term, c.concept_id)
    }
  }
  const list = [...byTerm.keys()]
  for (let i = 0; i < list.length; i += 1) {
    for (let j = i + 1; j < list.length; j += 1) {
      if (list[i].includes(list[j]) || list[j].includes(list[i])) {
        issues.push({ code: 'POSSIBLE_SYNONYM', a: list[i], b: list[j] })
      }
    }
  }
  return { ok: issues.length === 0, issues }
}
