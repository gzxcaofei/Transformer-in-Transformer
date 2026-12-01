// Deterministic word segmentation fallback.
//
// The domain lexicon is preferred; this layer only keeps the table usable when
// a question has fewer than three known terms. It is built-in ICU word
// segmentation, not an LLM and not character bigrams.

const CJK = /[\u3400-\u9fff]/
const GERMAN = /[äöüß]/i

const STOP = new Set([
  '的', '了', '是', '在', '和', '与', '及', '或', '而', '但', '如果', '因为', '所以',
  '这个', '那个', '这些', '那些', '什么', '怎么', '如何', '为什么', '是否', '可以',
  '一个', '一种', '我们', '你们', '他们', '它', '这', '那', '其', '之', '于', '把',
  '被', '让', '使', '对', '从', '到', '为', '以', '并', '也', '都', '就', '还',
  'the', 'a', 'an', 'and', 'or', 'but', 'if', 'then', 'is', 'are', 'was', 'were',
  'be', 'been', 'being', 'of', 'to', 'in', 'on', 'at', 'for', 'with', 'by', 'from',
  'as', 'that', 'this', 'these', 'those', 'it', 'its', 'we', 'you', 'they', 'what',
  'how', 'why', 'whether', 'can', 'could', 'should', 'would', 'does', 'do', 'did',
  'der', 'die', 'das', 'und', 'oder', 'aber', 'wenn', 'dann', 'ist', 'sind', 'war',
  'waren', 'sein', 'gewesen', 'von', 'zu', 'in', 'auf', 'an', 'für', 'mit', 'bei',
  'aus', 'als', 'dass', 'dies', 'diese', 'dieser', 'es', 'wir', 'sie', 'was', 'wie',
  'warum', 'ob', 'kann', 'könnte', 'sollte', 'würde', 'macht', 'machen',
  'settings', 'plugins', 'plugin', 'json', 'unexpected', 'found', 'unauthorized',
  'api', 'token', 'http', 'https', 'ui', '404', '401'
])

const segmenters = new Map()

function segmenterFor(locale) {
  if (typeof Intl === 'undefined' || typeof Intl.Segmenter !== 'function') return null
  if (!segmenters.has(locale)) segmenters.set(locale, new Intl.Segmenter(locale, { granularity: 'word' }))
  return segmenters.get(locale)
}

export function segmentTerms(text) {
  const source = String(text || '')
  if (!source.trim()) return []
  const locale = CJK.test(source) ? 'zh' : (GERMAN.test(source) ? 'de' : 'en')
  const segmenter = segmenterFor(locale)
  if (!segmenter) return []
  const found = new Map()
  let index = 0
  for (const part of segmenter.segment(source)) {
    const raw = String(part.segment || '').trim()
    if (!part.isWordLike || !raw) {
      index += String(part.segment || '').length
      continue
    }
    const cjk = CJK.test(raw)
    const lower = raw.toLowerCase()
    if (STOP.has(raw) || STOP.has(lower)) {
      index += raw.length
      continue
    }
    if (cjk ? raw.length < 2 : raw.length < 3) {
      index += raw.length
      continue
    }
    if (/^[0-9]+$/.test(raw)) {
      index += raw.length
      continue
    }
    const key = lower
    if (!found.has(key)) found.set(key, { term: raw, freq: 0, first: index })
    found.get(key).freq += 1
    index += raw.length
  }
  return [...found.values()]
    .map(item => ({ ...item, core: false }))
    .sort((a, b) => b.freq - a.freq || b.term.length - a.term.length || a.first - b.first)
}
