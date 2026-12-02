// Syntax evidence. One clause format, three sources:
//
//   nltp    N-LTP frames (A0/A1) and dependency (SBV/VOB/FOB/POB/ATT/COO)
//   stanza  Universal Dependencies (nsubj/obj/obl/nmod/cop)
//   builtin the deterministic shallow parsers (syntax-zh.js, syntax-latin.js)
//
// Clause: {
//   kind:  'action' | 'copula' | 'ask' | 'relation' | 'nominal'
//   pred:  predicate text ('' for a bare nominal clause)
//   subj:  concept terms in the subject / agent slot
//   obj:   concept terms in the object / patient / complement slot
//   obl:   concept terms in adverbial slots (tool, ground, background)
//   poss:  [owner, owned, weight]; "算法的偏见" -> [算法, 偏见, 1], a bare
//          modifier ("人类经验") weighs little
//   coord: concept terms joined as equals ("方法与体系的关系")
//   aspect: transparent head that was resolved to its owner ("时间的本质")
//   implied: the subject was inherited from the previous clause
// }

import { FUNCTION, INTERROGATIVE, META, PERSONS, PRONOUNS } from './lexicon.js'
import { languageOf } from './text.js'

export function emptyClause(text) {
  return { text, kind: 'nominal', pred: '', subj: [], obj: [], obl: [], poss: [], coord: [], aspect: '', implied: false }
}

/** Interrogative mode of the question, taken from its own words. */
export function questionMode(text) {
  const source = String(text || '')
  const lang = languageOf(source)
  if (lang !== 'zh') {
    const hit = /\b(how|why|what|whether|when|where|who|which|wie|warum|was|ob|wann|wo|wer|welche[rsn]?|inwiefern)\b/i.exec(source)
    if (hit) return hit[1].toLowerCase()
    return /\?\s*$/.test(source.trim()) ? '?' : '.'
  }
  let best = null
  for (const word of INTERROGATIVE) {
    const at = source.indexOf(word)
    if (at < 0) continue
    if (!best || at < best.at || (at === best.at && word.length > best.word.length)) best = { at, word }
  }
  if (best) return best.word
  return /[？?]\s*$/.test(source.trim()) ? '？' : '。'
}

/** Terms that fill any argument slot, in text order, without persons. */
export function argumentTerms(clauses) {
  const out = []
  const push = term => {
    if (!term || out.includes(term) || PERSONS.has(term) || PRONOUNS.has(term) || META.has(term) || FUNCTION.has(term)) return
    out.push(term)
  }
  for (const clause of clauses) {
    for (const term of clause.surface || []) push(term)
    for (const term of clause.subj) push(term)
    for (const term of clause.obj) push(term)
    for (const term of clause.obl) push(term)
    for (const [owner, owned] of clause.poss) { push(owner); push(owned) }
    for (const term of clause.coord) push(term)
  }
  return out
}
