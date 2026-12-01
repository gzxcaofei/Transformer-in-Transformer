// Domain lexicon for the M1 lexical kernel.
// This is deliberately a finite list: the table must use meaningful concept
// terms, not arbitrary character bigrams. The semantic/N-LTP path can replace
// this later; the table schema stays the same.

export const LEXICON = [
  // Hegel / Pippin / phenomenology
  '彻底的怀疑论', '怀疑论', '怀疑主义', '确定性', '真理', '科学', '知识', '意见',
  '意识', '自我意识', '对象', '主体', '客体', '实体', '主体性', '客观性',
  '经验', '感性', '感性确定性', '知觉', '知性', '理性', '精神', '绝对精神',
  '绝对知识', '概念', '理念', '逻辑学', '逻辑科学', '辩证逻辑', '形式逻辑',
  '形而上学', '本体论', '认识论', '先验', '先验逻辑', '先验哲学', '辩证法',
  '精神现象学', '现象学', '现象', '本质', '实存', '存在', '定在', '变易',
  '自在', '自为', '自在自为', '为他', '否定', '否定之否定', '扬弃', '中介',
  '直接性', '反思', '规定', '环节', '总体', '体系', '体系哲学', '方法', '开端',
  '逻辑者', '一元论', '自然', '自我认识',
  '判断', '推理', '综合', '分析', '同一', '差异', '矛盾', '根据', '条件',
  '原因', '结果', '目的', '手段', '形式', '内容', '质料', '数量', '质量',
  '尺度', '度', '无限', '有限', '恶的无限', '真无限', '自由', '必然性',
  '可能性', '现实性', '现实', '历史', '时间', '回忆', '表象', '直观',
  '伦理', '道德', '艺术', '宗教', '承认', '欲望', '生命', '劳动',
  '主奴', '主奴关系', '主奴辩证法', '苦恼意识', '斯多葛主义', '哀怨意识',
  '伦理实体', '伦理现实', '法权', '道德主体', '伦理主体', '自我意识',
  '自我', '他者', '他人', '相互承认', '斗争', '死亡', '恐惧', '教化',
  '知性规律', '颠倒的世界', '力的王国', '生命', '类', '意识经验', '经验科学',
  // General argument / method terms
  '前提', '推理', '背景', '原话', '论证', '证据', '理由', '结论', '问题', '回答',
  '意义', '定义', '区别', '关系', '条件', '可能性', '特征', '结构', '过程', '方法',
  '结果', '原因', '矛盾', '解释', '说明', '规则', '规律', '原则', '标准', '界限',
  '限度', '超越', '变化', '发展', '空间', '价值', '应该', '目的', '手段', '内容',
  '怀疑', '信念', '判断力', '意识活动', '自我规定', '自我运动', '自我展开', '自我认识',
  // Philosophers / sources
  '黑格尔', '皮平', '康德', '泰勒', '科耶夫', '霍布斯', '哈贝马斯', '亨利希',
  '罗尔斯', '富尔达', '特乌尼森', '哈特曼', '维特根斯坦', '柏拉图', '基督教',
  '笛卡尔', '休谟', '费希特', '谢林', '海德格尔', '阿多诺', '马克思',
  // English terms
  'skepticism', 'certainty', 'consciousness', 'self-consciousness', 'experience',
  'sensibility', 'perception', 'understanding', 'reason', 'spirit', 'absolute knowledge',
  'concept', 'idea', 'logic', 'dialectic', 'metaphysics', 'ontology', 'epistemology',
  'subject', 'object', 'substance', 'truth', 'recognition', 'desire', 'life', 'labour',
  'lordship', 'bondage', 'negation', 'sublation', 'mediation', 'reflection',
  'immediacy', 'determination', 'moment', 'totality', 'system', 'method', 'beginning',
  'judgment', 'inference', 'identity', 'difference', 'contradiction', 'ground',
  'condition', 'cause', 'effect', 'form', 'content', 'infinite', 'finite', 'freedom',
  'necessity', 'possibility', 'actuality', 'history', 'time', 'recollection',
  'representation', 'intuition', 'ethical life', 'morality', 'art', 'religion',
  'Pippin', 'Hegel', 'Kant', 'Taylor', 'Kojeve', 'Habermas', 'Henrich', 'Rawls',
  'Fulda', 'Theunissen', 'Hartmann', 'Wittgenstein', 'Plato', 'Descartes', 'Hume',
  // German terms: vectorization / lexical matching
  'Anerkennung', 'Aufhebung', 'Geist', 'Bewusstsein', 'Selbstbewusstsein', 'Begriff',
  'Idee', 'Logik', 'Logische', 'Phänomenologie', 'Erfahrung', 'Gewissheit', 'Zweifel', 'Skepsis',
  'Methode', 'System', 'Systemphilosophie', 'Natur', 'Selbsterkenntnis', 'Wissenschaft',
  'Philosophie', 'Monismus', 'das Logische',
  'Unendlichkeit', 'Endlichkeit', 'Vermittlung', 'Entfremdung', 'Sittlichkeit',
  'Moralität', 'Kunst', 'Religion', 'absolutes Wissen', 'Dialektik', 'Metaphysik',
  'Ontologie', 'Erkenntnistheorie', 'Subjekt', 'Objekt', 'Substanz', 'Wahrheit',
  'Freiheit', 'Notwendigkeit', 'Möglichkeit', 'Wirklichkeit', 'Geschichte', 'Zeit',
  'Erinnerung', 'Vorstellung', 'Anschauung', 'Verstand', 'Vernunft', 'Idealismus',
  'Phänomen', 'Wesen', 'Existenz', 'Dasein', 'Werden', 'Sein', 'Nichts',
  'Quantität', 'Qualität', 'Maß', 'Unendliche', 'Endliche', 'Widerspruch',
  'Identität', 'Differenz', 'Grund', 'Bedingung', 'Ursache', 'Wirkung', 'Form',
  'Inhalt', 'Zweck', 'Mittel', 'Selbst', 'Andere', 'Herrschaft', 'Knechtschaft',
  'Arbeit', 'Leben', 'Begierde', 'unglückliches Bewusstsein', 'Stoizismus', 'Skeptizismus'
]

const SORTED = [...LEXICON].sort((a, b) => b.length - a.length)

const CORE_END = LEXICON.indexOf('前提')
const CORE_START = LEXICON.indexOf('黑格尔')
export const CORE_TERMS = new Set([
  ...LEXICON.slice(0, CORE_END > 0 ? CORE_END : LEXICON.length),
  ...LEXICON.slice(CORE_START > 0 ? CORE_START : LEXICON.length)
])

export const PHILOSOPHERS = new Set([
  '黑格尔', '皮平', '康德', '泰勒', '科耶夫', '霍布斯', '哈贝马斯', '亨利希',
  '罗尔斯', '富尔达', '特乌尼森', '哈特曼', '维特根斯坦', '柏拉图', '基督教',
  '笛卡尔', '休谟', '费希特', '谢林', '海德格尔', '阿多诺', '马克思',
  'Pippin', 'Hegel', 'Kant', 'Taylor', 'Kojeve', 'Habermas', 'Henrich', 'Rawls',
  'Fulda', 'Theunissen', 'Hartmann', 'Wittgenstein', 'Plato', 'Descartes', 'Hume'
])

const GERMAN_START = LEXICON.indexOf('Anerkennung')
const GERMAN_END = LEXICON.indexOf('Skeptizismus') + 1
export const GERMAN_TERMS = new Set(
  GERMAN_START >= 0 && GERMAN_END > GERMAN_START
    ? LEXICON.slice(GERMAN_START, GERMAN_END)
    : []
)

function countOccurrences(text, term) {
  let count = 0
  let from = 0
  for (;;) {
    const i = text.indexOf(term, from)
    if (i === -1) break
    count += 1
    from = i + term.length
  }
  return count
}

const LATIN_START = /^[a-zA-Zäöüß]/
const LATIN_CHAR = /[a-zA-Zäöüß]/

export function extractLexiconTerms(text) {
  const lower = String(text || '').toLowerCase()
  const found = new Map()
  const masked = new Array(lower.length).fill(false)
  for (const term of SORTED) {
    const needle = term.toLowerCase()
    const latin = LATIN_START.test(term)
    let from = 0
    for (;;) {
      const i = lower.indexOf(needle, from)
      if (i === -1) break
      const end = i + needle.length
      // Latin terms need a left word boundary; this prevents "Mittel" in
      // "vermittelt" while still allowing German inflection ("Geist" in "Geistes").
      if (latin && i > 0 && LATIN_CHAR.test(lower[i - 1])) {
        from = end
        continue
      }
      let blocked = false
      for (let k = i; k < end; k += 1) if (masked[k]) { blocked = true; break }
      if (!blocked) {
        if (!found.has(term)) found.set(term, { freq: 0, first: i })
        found.get(term).freq += 1
        for (let k = i; k < end; k += 1) masked[k] = true
      }
      from = end
    }
  }
  return [...found.entries()]
    .map(([term, info]) => ({ term, freq: info.freq, first: info.first, core: CORE_TERMS.has(term) }))
    .sort((a, b) => b.freq - a.freq || b.term.length - a.term.length || a.term.localeCompare(b.term))
}
