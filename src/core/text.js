// Deterministic text primitives shared by the whole kernel.
// No network, no model, no prompt.

export const CJK = /[㐀-鿿]/
const CJK_ALL = /[㐀-鿿]/g
const LATIN_WORD = /[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ'’-]*/g

const GERMAN_LETTER = /[äöüßÄÖÜ]/
const GERMAN_WORD = /\b(der|die|das|und|ist|sind|ein|eine|einer|eines|des|dem|den|von|mit|als|nicht|sich|wird|werden|durch|auch|zu|zum|zur|im|wie|warum|welche|welcher|welches|woher|inwiefern|zwischen|kann|braucht|bedeutet|heißt)\b/gi
const ENGLISH_WORD = /\b(the|of|is|are|and|to|what|how|why|who|which|does|do|did|can|should|that|it|by|with|for|from|between|not)\b/gi

export function normalize(text) {
  return String(text ?? '')
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    // Full-width letters and digits only; CJK punctuation is kept because the
    // sentence splitter depends on it.
    .replace(/[０-９Ａ-Ｚａ-ｚ]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[​-‍﻿]/g, '')
}

export function languageOf(text) {
  const source = String(text ?? '')
  const cjk = (source.match(CJK_ALL) || []).length
  const latin = (source.match(LATIN_WORD) || []).length
  if (cjk > 0 && cjk >= latin) return 'zh'
  if (latin === 0) return cjk > 0 ? 'zh' : 'en'
  if (GERMAN_LETTER.test(source)) return 'de'
  const count = pattern => (source.match(pattern) || []).length
  return count(GERMAN_WORD) > count(ENGLISH_WORD) ? 'de' : 'en'
}

// Sentences: CJK enders, line breaks, and Latin enders followed by a capital
// or an opening quote. Abbreviations such as "z.B." or "p. 12" stay together.
export function splitSentences(text) {
  return String(text ?? '')
    .split(/(?<=[。！？!?；;…])\s*|\n+|(?<=[.])\s+(?=["“„(]?[A-ZÄÖÜ])/)
    .map(part => part.trim())
    .filter(part => part.length > 0)
}

// Markdown marks are layout, not words.
export function plainText(text) {
  return normalize(text)
    .replace(/```[\s\S]*?```/g, '\n')
    .replace(/`([^`\n]*)`/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^[ \t]*(?:#{1,6}[ \t]+|>[ \t]?|[-*+][ \t]+|\d+[.)、][ \t]*)/gm, '')
    .replace(/(\*\*|__|~~)/g, '')
    .replace(/^[ \t]*[-=*_]{3,}[ \t]*$/gm, '')
}

// Clauses are the context unit of the cosine space.
export function splitClauses(sentence) {
  return String(sentence ?? '')
    .split(/[，,；;：:。！？!?…]+|\s[–—-]\s|——/)
    .map(part => part.trim())
    .filter(part => part.length > 0)
}

// Paragraph-aware chunking with a hard bound: a file without blank lines must
// not become one chunk, and a sentence is never cut in half.
export function chunkText(text, maxChars = 900) {
  const chunks = []
  let buffer = ''
  const flush = () => {
    if (buffer.trim()) chunks.push(buffer.trim())
    buffer = ''
  }
  for (const paragraph of normalize(text).split(/\n\s*\n/)) {
    if (!paragraph.trim()) continue
    const pieces = paragraph.length <= maxChars
      ? [paragraph.trim()]
      : splitSentences(paragraph).flatMap(sentence => {
          if (sentence.length <= maxChars) return [sentence]
          const parts = []
          for (let i = 0; i < sentence.length; i += maxChars) parts.push(sentence.slice(i, i + maxChars))
          return parts
        })
    for (const piece of pieces) {
      const joined = buffer ? `${buffer}\n${piece}` : piece
      if (joined.length > maxChars && buffer) {
        flush()
        buffer = piece
      } else {
        buffer = joined
      }
    }
    if (buffer.length >= maxChars * 0.6) flush()
  }
  flush()
  return chunks
}

export function clamp01(value) {
  if (!Number.isFinite(value)) return 0
  return value < 0 ? 0 : (value > 1 ? 1 : value)
}

export function round(value, digits = 4) {
  const scale = 10 ** digits
  return Math.round((Number(value) || 0) * scale) / scale
}

// Code-point order, not locale collation: the same input must give the same
// table on every machine.
export function byText(a, b) {
  return a < b ? -1 : (a > b ? 1 : 0)
}
