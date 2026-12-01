// Topic-role memory: remembers argument structure, not content.
// It records the true semantic topic, the claimed/syntactic topic, the
// hierarchy relation, the pattern, evidence positions, and a stable key.

import { PHILOSOPHERS } from './lexicon.js'

const META = new Set([
  '根据', '回答', '背景', '原话', '问题', '意义', '定义', '区别', '关系', '条件',
  '过程', '结果', '原因', '解释', '说明', '推理', '论证', '证据', '理由',
  '结论', '内容', '形式', '特征', '结构', '标准', '界限', '限度',
  '请', '请用', '只回答', '不要', '谈', '插件', '工具', '实现', '一段', '通顺', '中文',
  '按照', '之前', '要求', '讨论', '改', '功能', 'ui', '状态', '说明', '模块'
])

function spanText(tokens, beg, end) {
  return tokens.slice(Math.max(0, beg), Math.max(0, end + 1)).map(token => token.text).join('')
}

function trueTopicFromSrl({ srl, table, claimed }) {
  const terms = new Set()
  for (const circle of ['check', 'answer', 'derive']) {
    for (const col of ['X', 'E', 'M']) {
      const cell = table.cells?.[circle]?.[col]
      if (!cell) continue
      terms.add(cell.term)
      for (const related of cell.related || []) terms.add(related)
    }
  }
  const list = [...terms].filter(term => term && term !== claimed)
  const middle = table.cells?.check?.M?.term || ''
  for (const sentence of srl?.sentences || []) {
    const tokens = sentence.tokens || []
    for (const frame of sentence.srl || []) {
      const a0 = (frame.arguments || []).find(arg => String(arg.type).toUpperCase() === 'A0')
      const a1 = (frame.arguments || []).find(arg => String(arg.type).toUpperCase() === 'A1')
      if (!a0 || !a1) continue
      const a0Text = spanText(tokens, a0.beg, a0.end)
      if (!claimed || !a0Text.includes(claimed)) continue
      const a1Text = spanText(tokens, a1.beg, a1.end)
      const hits = list.filter(term => a1Text.includes(term))
      if (hits.includes(middle)) return middle
      if (hits.length > 0) return hits.sort((a, b) => b.length - a.length)[0]
    }
  }
  return ''
}

export function analyzeTopicRole({ table, question = '', contexts = [], memory = [], scope = 'workspace', srl = null }) {
  const claimed = table.cells?.check?.X?.term || ''
  const ranked = (table.topTerms || [])
    .filter(item => item.term && item.term !== claimed && !PHILOSOPHERS.has(item.term) && !META.has(item.term))
  // SRL A1 is the strongest evidence for the displaced topic. Fall back to
  // the structural middle and then to the centrality ranking.
  const srlTrue = trueTopicFromSrl({ srl, table, claimed })
  const ordered = [
    srlTrue,
    table.cells?.check?.M?.term,
    table.cells?.check?.E?.term,
    table.cells?.answer?.E?.term,
    ...ranked.map(item => item.term)
  ]
  const trueTopic = ordered.find(term => term && term !== claimed) || ''
  const relation = !trueTopic || !claimed
    ? 'unclassified'
    : (trueTopic === claimed ? 'identity' : 'attribute-of')
  const trueSlot = table.cells?.check?.E?.term === trueTopic
    ? 'predicate'
    : (table.cells?.check?.M?.term === trueTopic ? 'middle' : 'background')
  const pattern = trueTopic === claimed
    ? 'claimed_topic_matches_true_topic'
    : `claimed_topic_occupies_subject; true_topic_in_${trueSlot}`
  const evidence = contexts
    .filter(Boolean)
    .slice(0, 3)
    .map(text => String(text).replace(/\s+/g, ' ').slice(0, 160))
  const stableKey = `${scope}/topic-role/${trueTopic || '∅'}/${claimed || '∅'}/${relation}`
  const previous = memory
    .filter(item => item.memory_type === 'topic_role_misalignment' && item.stable_key === stableKey)
    .sort((a, b) => (a.version || 0) - (b.version || 0))
    .pop()
  return {
    memory_type: 'topic_role_misalignment',
    scope,
    true_topic: trueTopic,
    claimed_topic: claimed,
    relation,
    true_slot: trueSlot,
    pattern,
    evidence,
    status: 'active',
    stable_key: stableKey,
    version: (previous?.version || 0) + 1,
    source: 'structure',
    question: String(question).slice(0, 200)
  }
}

export function topicRoleCells(record) {
  return {
    check: {
      X: record?.true_topic || '',
      E: record?.claimed_topic || '',
      M: record?.relation || ''
    },
    answer: {
      X: record?.pattern || '',
      E: (record?.evidence || []).join(' | '),
      M: record?.status || ''
    },
    derive: {
      X: record?.stable_key || '',
      E: record?.scope || '',
      M: String(record?.version || '')
    }
  }
}
