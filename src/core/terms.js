// Text -> units. A unit is one concept term or one closed-class word with its
// character span. The same vocabulary segments the question, the dialogue and
// the corpus, so a concept keeps one spelling in the whole cosine space.

import {
  ADJECTIVE, CONCEPTS, PERSONS, META, PRONOUNS, FUNCTION, VERBS, EN_VERBS, DE_VERBS, SUFFIX
} from './lexicon.js'
import { CJK, languageOf } from './text.js'

const SINGLE_NOUNS = new Set([...'人神美善恶爱死道心物理气仁义礼智'])
const PUNCT = /^[\s\p{P}\p{S}]+$/u
const NUMBER = /^[0-9０-９.,%％]+$/
const LATIN = /[A-Za-zÀ-ɏ]/

const segmenters = new Map()
function segmenter(lang) {
  if (typeof Intl === 'undefined' || typeof Intl.Segmenter !== 'function') return null
  if (!segmenters.has(lang)) segmenters.set(lang, new Intl.Segmenter(lang, { granularity: 'word' }))
  return segmenters.get(lang)
}

// Intl.Segmenter exists in every supported Node; the fallback keeps the kernel
// deterministic (single characters) when a build ships without ICU.
function icuWords(text, lang) {
  const tool = segmenter(lang)
  const parts = tool
    ? [...tool.segment(text)].map(part => ({ text: part.segment, start: part.index }))
    : [...text].map((ch, i) => ({ text: ch, start: i }))
  return lang === 'zh' ? parts.flatMap(splitGlued) : parts
}

// ICU glues function words to content: 同样是 -> 同样|是, 性的 -> 性|的.
const KEEP_SHI = new Set(['还是', '而是', '于是', '但是', '可是', '要是', '若是', '总是', '凡是', '不是', '就是', '便是', '即是', '乃是', '是'])
const KEEP_DE = new Set(['目的', '标的', '有的', '似的', '别的', '真的', '的', '是的', '众矢之的'])
const known = word => FUNCTION.has(word) || PRONOUNS.has(word) || META.has(word) || VERBS.has(word) || ADJECTIVE.has(word) || CONCEPTS.has(word) || PERSONS.has(word)

// 也不会 -> 也|不会, 那就 -> 那|就: a piece made of closed-class words only.
function closedParts(text, limit = 4) {
  if (text === '') return []
  if (limit === 0) return null
  for (let length = text.length; length > 0; length -= 1) {
    const head = text.slice(0, length)
    if (!FUNCTION.has(head) && !PRONOUNS.has(head)) continue
    const tail = closedParts(text.slice(length), limit - 1)
    if (tail) return [head, ...tail]
  }
  return null
}

function splitGlued(part) {
  const { text, start } = part
  if (text.length < 2 || !CJK.test(text) || known(text)) return [part]
  const cut = at => [{ text: text.slice(0, at), start }, { text: text.slice(at), start: start + at }].flatMap(splitGlued)
  if (text.endsWith('是') && !KEEP_SHI.has(text)) return cut(text.length - 1)
  // 知觉中起什么作用 -> 中|起
  if (/^[中里内外上下][起有是会能]$/.test(text)) return cut(1)
  if (text.endsWith('的') && !KEEP_DE.has(text)) return cut(text.length - 1)
  // 条件下, 历史上
  if (text.length >= 3 && /[下中里上内]$/.test(text)) return cut(text.length - 1)
  const parts = closedParts(text)
  if (!parts || parts.length < 2) return [part]
  let at = start
  return parts.map(word => {
    const piece = { text: word, start: at }
    at += word.length
    return piece
  })
}

// Closed-class words the segmenter cuts apart (换言之, 取决于).
const LONG_CLOSED = new Map()
for (const word of [...FUNCTION, ...VERBS, ...META]) {
  if (word.length < 3 || !CJK.test(word)) continue
  if (!LONG_CLOSED.has(word[0])) LONG_CLOSED.set(word[0], [])
  LONG_CLOSED.get(word[0]).push(word)
}
for (const list of LONG_CLOSED.values()) list.sort((a, b) => b.length - a.length)
// 经济发展为什么: 为 belongs to 为什么.
const closedAt = (text, at) => (LONG_CLOSED.get(text[at]) || [])
  .find(word => text.startsWith(word, at) && !(word.endsWith('为') && text.startsWith('什么', at + word.length)))

// Pippin, pippin, pipin: one letter off a long name is still the name.
const LATIN_NAMES = [...PERSONS].filter(name => /^[A-Z][a-z]{4,}$/.test(name)).map(name => ({ name, low: name.toLowerCase() }))
function nameOf(word) {
  if (word.length < 4 || !/^[A-Za-z]+$/.test(word)) return null
  const typed = word.toLowerCase()
  const hit = LATIN_NAMES.find(({ low }) => {
    if (low === typed) return true
    if (low[0] !== typed[0] || Math.abs(low.length - typed.length) > 1) return false
    let i = 0
    while (i < low.length && low[i] === typed[i]) i += 1
    const [a, b] = [low.slice(i), typed.slice(i)]
    return a.slice(1) === b || a === b.slice(1) || a.slice(1) === b.slice(1)
  })
  return hit ? hit.name : null
}

// Longest-match dictionary over a set of terms, keyed by first character.
export class Vocabulary {
  constructor(extra = []) {
    this.extra = new Set()
    this.byHead = new Map()
    for (const term of CONCEPTS) this.#index(term, false)
    for (const term of PERSONS) this.#index(term, false)
    this.add(extra)
  }

  #index(term, extra) {
    const key = term[0].toLowerCase()
    if (!this.byHead.has(key)) this.byHead.set(key, [])
    const lang = !LATIN.test(term[0]) ? 'zh' : (/^[A-Z\u00c4\u00d6\u00dc]/.test(term) ? 'de' : 'en')
    this.byHead.get(key).push({ term, low: term.toLowerCase(), lang, extra })
  }

  add(terms) {
    for (const raw of terms || []) {
      const term = String(raw || '').trim()
      if (term.length < 2 || this.extra.has(term) || CONCEPTS.has(term) || PERSONS.has(term)) continue
      this.extra.add(term)
      this.#index(term, true)
    }
    return this
  }

  isConcept(term) {
    return CONCEPTS.has(term) || this.extra.has(term)
  }

  // Longest entry starting at `at`; returns its canonical spelling and length.
  // Latin lexicon entries only match text of their own language, so English
  // "nature" never becomes German "Natur". Persons match everywhere.
  match(text, at, lang) {
    const bucket = this.byHead.get(text[at]?.toLowerCase())
    if (!bucket) return null
    let best = null
    for (const entry of bucket) {
      const { term, low } = entry
      if (best && low.length <= best.length) continue
      if (entry.lang !== 'zh') {
        const slice = text.slice(at, at + low.length)
        if (PERSONS.has(term)) {
          if (slice.toLowerCase() !== low) continue
        } else if (entry.extra) {
          if (slice !== term) continue
        } else if (entry.lang === 'de' ? (lang !== 'de' || slice !== term) : (lang === 'de' || slice.toLowerCase() !== low)) continue
        if (!latinBoundary(text, at, low.length)) continue
      } else if (text.slice(at, at + low.length) !== term) continue
      best = { term, length: low.length }
    }
    return best
  }
}

// Latin terms need a left boundary and allow a short inflection on the right
// ("Geist" in "Geistes"), but not a longer compound ("Form" in "Formation").
function latinBoundary(text, at, length) {
  if (at > 0 && /[A-Za-zÀ-ɏ-]/.test(text[at - 1])) return false
  const tail = /^[A-Za-zÀ-ɏ]*/.exec(text.slice(at + length))[0]
  return tail.length === 0 || /^(s|es|e|en|n|er|em|ens)$/.test(tail)
}

function latinTail(text, end) {
  return /^[A-Za-zÀ-ɏ]*/.exec(text.slice(end))[0].length
}

// 这篇, 该书的该, 第九章: pointers, not concepts.
const POINTER = /^(这|那|该|本|此|每|某|哪|各)(篇|个|句|段|种|本|章|部|点|样|些|里|位|次|类|项|样子)?(文章|文本|论文|书|话|词)?$/
const ORDINAL = /^第[一二三四五六七八九十百千0-9]+(章|节|页|条|篇|部|卷|段|点|次|个|步)?$/

const DE_FORMAL = new Set(['Sie', 'Ihr', 'Ihre', 'Ihnen', 'Ihren', 'Ihrem', 'Ihrer'])

function classify(word, lang, first = false) {
  const low = word.toLowerCase()
  if (PUNCT.test(word)) return 'punct'
  if (NUMBER.test(word) || POINTER.test(word)) return 'function'
  if (ORDINAL.test(word)) return 'meta'
  if (PERSONS.has(word)) return 'person'
  // German nouns are capitalised: das Sein, das Werden.
  if (lang === 'de' && !first && /^[A-ZÄÖÜ]/.test(word) && !DE_FORMAL.has(word) && !META.has(word) && !META.has(low)) return 'noun'
  if (PRONOUNS.has(word) || PRONOUNS.has(low)) return 'pronoun'
  if (FUNCTION.has(word) || FUNCTION.has(low)) return 'function'
  if (META.has(word) || META.has(low)) return 'meta'
  if (VERBS.has(word)) return 'verb'
  if (CJK.test(word)) {
    // 没说, 未提到; 显露出来
    if (/^[没不未别]/.test(word) && (VERBS.has(word.slice(1)) || /^.(说|讲|提|看|想|做|给|让|用|懂)$/.test(word))) return VERBS.has(word.slice(1)) ? 'verb' : 'function'
    if (word.length >= 4 && /(出来|起来|下去|下来|出去|上来|过来|进来)$/.test(word)) return 'verb'
  }
  // English adverbs qualify, they name nothing.
  if (lang === 'en' && word.length > 5 && /[a-z]ly$/.test(low) && !/(family|assembly|anomaly|monopoly|supply)$/.test(low)) return 'modifier'
  if (lang === 'en' && EN_VERBS.has(low)) return 'verb'
  if (lang === 'de') {
    if (DE_VERBS.has(word) || (first && DE_VERBS.has(low))) return 'verb'
    return /^[A-ZÄÖÜ]/.test(word) ? 'noun' : 'modifier'
  }
  if (CJK.test(word)) return word.length >= 2 || SINGLE_NOUNS.has(word) ? 'noun' : 'char'
  return word.length >= 2 ? 'noun' : 'function'
}

// Raw units in text order. Compounds are formed later, when the parser knows
// which verb is the predicate.
export function segmentUnits(text, vocabulary, lang = languageOf(text)) {
  const source = String(text || '')
  const pieces = icuWords(source, lang)
  const boundaries = new Set([0, source.length])
  for (const piece of pieces) {
    boundaries.add(piece.start)
    boundaries.add(piece.start + piece.text.length)
  }
  const units = []
  let index = 0
  let pieceIndex = 0
  while (index < source.length) {
    while (pieceIndex < pieces.length && pieces[pieceIndex].start + pieces[pieceIndex].text.length <= index) pieceIndex += 1
    if (/\s/.test(source[index])) { index += 1; continue }
    const hit = vocabulary.match(source, index, lang)
    if (hit) {
      const latin = LATIN.test(hit.term[0])
      let end = index + hit.length
      if (latin) end += latinTail(source, end)
      // Two-character CJK entries must sit on real word boundaries; longer
      // entries are specific enough to override the segmenter.
      const aligned = latin || hit.length >= 3 || (boundaries.has(index) && boundaries.has(end))
      if (aligned) {
        const cls = PERSONS.has(hit.term) ? 'person' : (VERBS.has(hit.term) ? 'verb' : 'noun')
        units.push({ t: hit.term, cls, s: index, e: end, concept: !PERSONS.has(hit.term) })
        index = end
        continue
      }
    }
    // 自由和平等: between two concepts the conjunction wins over 和平.
    if (lang === 'zh' && /[和与及或]/.test(source[index]) && units[units.length - 1]?.concept && vocabulary.match(source, index + 1, lang)?.length >= 2) {
      units.push({ t: source[index], cls: 'function', s: index, e: index + 1, concept: false })
      index += 1
      const next = vocabulary.match(source, index, lang)
      units.push({ t: next.term, cls: PERSONS.has(next.term) ? 'person' : (VERBS.has(next.term) ? 'verb' : 'noun'), s: index, e: index + next.length, concept: !PERSONS.has(next.term) })
      index += next.length
      continue
    }
    const piece = pieces[pieceIndex]
    const start = index
    const closed = boundaries.has(index) ? closedAt(source, index) : null
    const end = closed ? index + closed.length : (piece ? piece.start + piece.text.length : index + 1)
    const written = source.slice(start, end)
    const word = nameOf(written) || written
    const cls = classify(word, lang, units.length === 0)
    if (cls !== 'punct' || word.trim()) units.push({ t: word, cls, s: start, e: end, concept: false })
    index = end
  }
  return lang === 'zh' ? joinCharacters(units) : units
}

// 决定+论 -> 决定论, 局+域 -> 局域; the segmenter cuts unknown words to
// characters, and a lone character is not a concept.
function joinCharacters(units) {
  const out = []
  for (const unit of units) {
    const last = out[out.length - 1]
    const adjacent = last && last.e === unit.s
    if (unit.cls === 'char' && adjacent) {
      if (SUFFIX.has(unit.t) && (last.cls === 'noun' || last.cls === 'verb') && last.e - last.s <= 6) {
        out[out.length - 1] = { t: last.t + unit.t, cls: 'noun', s: last.s, e: unit.e, concept: false }
        continue
      }
      if (last.cls === 'char') {
        const joined = last.t + unit.t
        const cls = classify(joined, 'zh')
        out[out.length - 1] = { t: joined, cls: cls === 'char' ? 'noun' : cls, s: last.s, e: unit.e, concept: false }
        continue
      }
    }
    out.push(unit)
  }
  return out.map(unit => (unit.cls === 'char' ? { ...unit, cls: 'function' } : unit))
}

const NOMINAL = new Set(['noun'])

// Terms of one context for the cosine space: concepts, nouns, and predicates
// (a predicate is the candidate middle between two concepts).
export function contextTerms(text, vocabulary, lang = languageOf(text)) {
  const out = []
  const units = segmentUnits(text, vocabulary, lang)
  for (let i = 0; i < units.length; i += 1) {
    const unit = units[i]
    if (unit.cls === 'verb') { out.push(unit.t); continue }
    if (!NOMINAL.has(unit.cls)) continue
    // Same compound rule as the parser: adjacent unknown nouns form one term.
    let j = i
    let term = unit.t
    while (
      !unit.concept && j + 1 < units.length && units[j + 1].cls === 'noun' && !units[j + 1].concept
      && joinable(units[j], units[j + 1]) && term.length + units[j + 1].t.length <= 8
    ) {
      term = joinText(term, units[j + 1].t)
      j += 1
    }
    if (lang === 'zh') { out.push(term); i = j } else { out.push(unit.t) }
  }
  return out
}

export function joinable(a, b) {
  // AI伦理 is a compound, "pdf内容" is not.
  if (a.e === b.s) return !(/^[a-z]{3,}$/.test(a.t) && CJK.test(b.t)) && !(CJK.test(a.t) && /^[a-z]{3,}$/.test(b.t))
  return LATIN.test(a.t) && LATIN.test(b.t) && b.s - a.e === 1
}

export function joinText(a, b) {
  return LATIN.test(a[a.length - 1]) && LATIN.test(b[0]) ? `${a} ${b}` : a + b
}
