// Written form of the table. What is stored keeps its canonical names; what the
// model reads is in the language of the question, so the table neither pulls the
// answer into another language nor reads like data to be explained.

const CIRCLE = { question: 'Q', memory: 'M', presentation: 'P' }

const zh = {
  ring: { check: '检验', answer: '回答', derive: '推导' },
  key: {
    'question|check|X': '主词', 'question|check|E': '谓词', 'question|check|M': '错位',
    'question|answer|X': '主题', 'question|answer|E': '规定', 'question|answer|M': '例子',
    'question|derive|X': '结论', 'question|derive|E': '前提', 'question|derive|M': '证明',
    'memory|check|X': '真主题', 'memory|check|E': '声称主题', 'memory|check|M': '关系',
    'memory|answer|X': '模式', 'memory|answer|E': '证据', 'memory|answer|M': '状态',
    'memory|derive|X': '稳定键', 'memory|derive|E': '作用域', 'memory|derive|M': '版本',
    'presentation|check|X': '结构', 'presentation|check|E': '语气', 'presentation|check|M': '引用',
    'presentation|answer|X': '主词复位', 'presentation|answer|E': '术语', 'presentation|answer|M': '例子',
    'presentation|derive|X': '结论', 'presentation|derive|E': '过渡', 'presentation|derive|M': '证明'
  },
  value: {
    identity: '同一', 'attribute-of': '属性', 'predicate-of': '谓词', 'bearer-of': '承载', coordinate: '并列', associated: '关联',
    no_predication: '无谓述', no_inversion: '无颠倒', unmediated: '未中介', trivial_middle: '平凡中介', incomplete: '不完全',
    trivial_equivalence: '平凡等价', non_commuting: '未交换', mediated: '已中介', proved: '已证'
  },
  slot: { subject: '主', object: '宾', oblique: '旁', owner: '属', ground: '境' }
}

const en = {
  ring: { check: 'check', answer: 'answer', derive: 'derive' },
  key: {
    'question|check|X': 'subject', 'question|check|E': 'predicate', 'question|check|M': 'displaced',
    'question|answer|X': 'theme', 'question|answer|E': 'determination', 'question|answer|M': 'example',
    'question|derive|X': 'conclusion', 'question|derive|E': 'premise', 'question|derive|M': 'proof',
    'memory|check|X': 'true topic', 'memory|check|E': 'claimed topic', 'memory|check|M': 'relation',
    'memory|answer|X': 'pattern', 'memory|answer|E': 'evidence', 'memory|answer|M': 'status',
    'memory|derive|X': 'stable key', 'memory|derive|E': 'scope', 'memory|derive|M': 'version',
    'presentation|check|X': 'structure', 'presentation|check|E': 'tone', 'presentation|check|M': 'citation',
    'presentation|answer|X': 'subject', 'presentation|answer|E': 'term', 'presentation|answer|M': 'example',
    'presentation|derive|X': 'conclusion', 'presentation|derive|E': 'transition', 'presentation|derive|M': 'proof'
  },
  value: {},
  slot: {}
}

const LABELS = { zh, en }

function writtenValue(cell, labels, lang) {
  const { id, value } = cell
  if (id === 'memory|check|M' || id === 'memory|answer|M') return labels.value[value] || value
  if (id === 'memory|derive|X') return value.replace(/[^/]+$/, name => labels.value[name] || name)
  if (id === 'memory|answer|X') return value.replace(/@([a-z]+)/g, (all, name) => `@${labels.slot[name] || name}`)
  if (id === 'presentation|check|M' && lang === 'en') return value.replace(/问/g, 'q').replace(/答/g, 'a')
  return value
}

/** One cell as a row: Q|检验|X|主词=伦理 1.00 */
export function writtenRow(cell, lang) {
  const labels = LABELS[lang] || zh
  const value = writtenValue(cell, labels, lang).replace(/\s+/g, ' ')
  return `${CIRCLE[cell.circle]}|${labels.ring[cell.ring]}|${cell.col}|${labels.key[cell.id]}=${value} ${cell.weight.toFixed(2)}`
}
