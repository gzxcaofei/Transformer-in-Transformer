// Built-in parsers by language.

import { argumentTerms } from './clause.js'
import { parseLatinClause, splitLatinClause } from './syntax-latin.js'
import { parseZhClause } from './syntax-zh.js'
import { languageOf, normalize, splitClauses, splitSentences } from './text.js'

// "所谓绝对知识的立场，就是 …": the copula belongs to the nominal before it.
function joinCopulas(parts, vocabulary, lang) {
  if (lang !== 'zh') return parts
  return parts.reduce((out, part) => {
    const before = out[out.length - 1]
    const nominal = before && /^(就是|即是|便是|乃是|正是|不是|并非|是|即)/.test(part)
      && parseZhClause(before, vocabulary, null).every(clause => clause.kind === 'nominal')
    if (nominal) out[out.length - 1] = before + part
    else out.push(part)
    return out
  }, [])
}

export function parseSentence(sentence, vocabulary, lang = languageOf(sentence)) {
  const clauses = []
  let previous = null
  for (const part of joinCopulas(splitClauses(sentence), vocabulary, lang)) {
    const parsed = lang === 'zh'
      ? parseZhClause(part, vocabulary, previous)
      : splitLatinClause(part, lang).flatMap(({ text, alternative }) => {
          const list = parseLatinClause(text, vocabulary, lang, previous)
          if (list[0]?.subj.length) previous = list[0].subj
          return alternative ? list.map(clause => ({ ...clause, alternative: true, sure: true })) : list
        })
    clauses.push(...parsed)
    const main = parsed[parsed.length - 1]
    if (main && main.subj.length && main.kind !== 'nominal') previous = main.subj
  }
  return clauses
}

/** Built-in syntax evidence for a question. */
export function parseBuiltin(text, vocabulary) {
  // One Latin language per text; a Chinese text may quote Latin sentences.
  const lang = languageOf(text)
  const clauses = splitSentences(normalize(text)).flatMap(sentence => parseSentence(sentence, vocabulary, lang === 'zh' ? languageOf(sentence) : lang))
  const statements = clauses.filter(clause => !clause.instruction)
  return argumentTerms(statements).length ? statements : clauses
}
