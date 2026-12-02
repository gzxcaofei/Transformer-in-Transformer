// Deterministic shallow parser for English and German clauses.

import { emptyClause } from './clause.js'
import { isTransparent, PERSONS } from './lexicon.js'
import { segmentUnits } from './terms.js'

const set = list => new Set(list.split(' '))

const GRAMMAR = {
  en: {
    ask: set('how why what which who whom whose when where whether'),
    aux: set('is are was were be been being do does did can could may might must shall should will would has have had'),
    support: set('do does did can could may might must shall should will would'),
    be: set('is are was were be been being'),
    have: set('has have had'),
    preps: set('of in on at by for with from into onto over under between among through during before after about against without within as to'),
    articles: set('the a an'),
    pronouns: set('it they this that these those he she we')
  },
  de: {
    ask: set('wie warum weshalb wieso wozu inwiefern wodurch womit woher wohin wann wo worin woraus worauf worüber welche welcher welches welchem welchen'),
    aux: set('ist sind war waren wird werden wurde wurden hat haben hatte kann können muss müssen soll sollen darf'),
    support: set('wird werden wurde wurden hat haben hatte kann können muss müssen soll sollen darf'),
    be: set('wird werden wurde wurden'),
    have: set('hat haben hatte'),
    preps: set('von vom in im an am auf aus bei beim für mit nach über um unter vor durch gegen ohne zwischen zu zum zur als'),
    articles: set('der die das den dem des ein eine einen einem einer eines'),
    pronouns: set('es sie er dies dieses diese wir')
  }
}
const DE_GENITIVE = set('des der eines einer seines seiner ihres ihrer')
const DE_OBJECT_CASE = set('den dem einen einem')
const CONJUNCTIONS = set('und and or oder nor')

// Predicate adjectives end the first noun run after the copula: "Is ethics
// external or internal to algorithms?", "responsible for decisions".
const ADJECTIVE = /(ible|able|ous|ive|ful|less|ical|ary|ernal|onal|ual|cial|tial|insic|pendent|fferent|sistent|herent|manent|cendent|ficient|levant|minant|nstant|ficant|portant|parent|vident|valent|tingent|istinct|nite|real|true|false|free|good|bad)$/i

function tokensOf(text, vocabulary, lang) {
  const units = segmentUnits(text, vocabulary, lang).filter(unit => unit.cls !== 'meta')
  const tokens = units.map(unit => {
    if (/^['’]s?$/.test(unit.t)) return { type: 'genitive', t: unit.t }
    if (unit.cls === 'punct') return { type: 'punct', t: unit.t }
    const low = unit.t.toLowerCase()
    if (unit.cls === 'function' || unit.cls === 'pronoun') return { type: 'function', t: low }
    if (unit.cls === 'modifier') return { type: 'modifier', t: low }
    return { type: unit.cls === 'verb' ? 'verb' : 'noun', t: unit.t, concept: Boolean(unit.concept) }
  })
  if (lang !== 'en') return tokens
  // Reason is a concept; "the reason for X" is an aspect of X.
  return tokens.map((token, i) => {
    if (/^reasons?$/i.test(token.t) && /^(for|behind|why)$/.test(tokens[i + 1]?.t)) return { type: 'noun', t: 'cause', concept: false }
    return /^(for|behind)$/.test(token.t) && /^reasons?$/i.test(tokens[i - 1]?.t || '') ? { type: 'function', t: 'of' } : token
  })
}

const isFunction = (token, words) => token?.type === 'function' && words.has(token.t)

// Question word at the start, also behind a preposition ("In what sense ...").
function askAt(tokens, grammar) {
  if (isFunction(tokens[0], grammar.ask)) return 0
  return isFunction(tokens[0], grammar.preps) && isFunction(tokens[1], grammar.ask) ? 1 : -1
}

/** Index of the predicate, or -1. */
function predicateAt(tokens, lang, grammar) {
  const asks = askAt(tokens, grammar) >= 0
  const content = token => token?.type === 'verb' || token?.type === 'modifier'
  if (lang === 'de') {
    // Verb second: "Wie reguliert die Ethik ...". With an auxiliary the verb
    // stands at the end: "Wie kann die Ethik ... regulieren".
    if (asks && content(tokens[1])) return 1
    const end = tokens.findLastIndex(token => token.type !== 'punct')
    const closing = tokens[end - 1]?.t === 'zu' || tokens.slice(0, end).some(token => isFunction(token, grammar.support))
    if (closing && content(tokens[end]) && /(en|rn|ln|t)$/.test(tokens[end].t)) return end
  }
  const support = tokens.findIndex(token => isFunction(token, grammar.support))
  const skip = from => {
    while (tokens[from]?.type === 'function' && !grammar.preps.has(tokens[from].t) && !grammar.be.has(tokens[from].t)) from += 1
    return from
  }
  const open = token => token?.type === 'noun' || token?.type === 'verb'
  // After do or a modal the verb is in place even if the lexicon lacks it:
  // "Algorithms should foster trust", "What role does the body play".
  if (lang === 'en' && !asks && support > 0) {
    const from = skip(support + 1)
    if (open(tokens[from])) return from
  }
  const known = tokens.findIndex((token, i) => {
    if (token.type !== 'verb') return false
    const previous = tokens[i - 1]
    const governed = previous?.type === 'function'
      && (grammar.articles.has(previous.t) || (grammar.preps.has(previous.t) && previous.t !== 'to'))
    return !governed && (lang === 'de' || asks || tokens.slice(0, i).some(item => item.type === 'noun'))
  })
  if (known >= 0) return known
  if (lang === 'de') {
    // A lower-case word right after a noun is a verb: adjectives precede it.
    return tokens.findIndex((token, i) => token.type === 'modifier' && tokens[i - 1]?.type === 'noun'
      && (/t$|te$|ten$/.test(token.t) || (/en$/.test(token.t) && tokens[i + 1]?.type !== 'noun')))
  }
  if (support < 0) return -1
  const from = skip(support + 1)
  let to = from
  while (tokens[to]?.type === 'noun') to += 1
  if (to - from < 2) return -1
  const bareObject = to - from > 2 && (!tokens[to] || tokens[to].type === 'punct')
  return bareObject ? to - 2 : to - 1
}

/** Noun phrases of a token list: [{ t, det, joined }]; owners go to clause.poss. */
function phrases(list, clause, vocabulary, lang, grammar) {
  const terms = []
  let run = []
  let last = null
  let link = null
  let det = ''
  let joined = false
  const close = () => {
    if (!run.length) return
    const known = run.map(token => token.t).join(' ')
    const pieces = run.length > 1 && !vocabulary.isConcept(known) && run.every(token => token.concept) ? run.map(token => token.t) : [known]
    for (let k = 0; k + 1 < pieces.length; k += 1) clause.poss.push([pieces[k], pieces[k + 1], 0.7])
    const term = { t: pieces[pieces.length - 1], det, joined }
    if (link === 'of' && last) {
      // nature of time: owner = time, owned = nature
      clause.poss.push([pieces[0], last.t, 1])
      if (isTransparent(last.t)) terms[terms.length - 1] = { ...term, det: last.det }
      last = term
    } else if (link === 'genitive' && last) {
      clause.poss.push([last.t, pieces[0], 1])
      if (!isTransparent(pieces[0])) terms[terms.length - 1] = term
      last = terms[terms.length - 1]
    } else {
      terms.push(term)
      last = term
    }
    run = []
    link = null
    det = ''
    joined = false
  }
  for (const token of list) {
    if (token.type === 'noun' || token.type === 'verb') { run.push(token); continue }
    close()
    if (token.type === 'modifier') continue
    if (token.type === 'genitive') link = 'genitive'
    else if (token.type === 'punct') link = null
    else if (lang === 'en' ? token.t === 'of' : last && (token.t === 'von' || DE_GENITIVE.has(token.t))) link = 'of'
    else if (grammar.articles.has(token.t)) det = token.t
    else if (CONJUNCTIONS.has(token.t)) joined = true
    else if (link !== 'of') link = null
  }
  close()
  return terms
}

function splitOblique(list, lang, grammar) {
  const prep = token => isFunction(token, grammar.preps)
  const rest = []
  const oblique = []
  for (let i = 0; i < list.length; i += 1) {
    const genitive = list[i].t === 'of' || (lang === 'de' && list[i].t === 'von' && i > 0)
    if (!prep(list[i]) || genitive) { rest.push(list[i]); continue }
    let j = i + 1
    while (j < list.length && list[j].type !== 'punct' && (!prep(list[j]) || list[j].t === 'of')) j += 1
    oblique.push(...list.slice(i + 1, j), { type: 'punct', t: ',' })
    i = j - 1
  }
  return { rest, oblique }
}

function withoutPredicateAdjectives(list) {
  const out = []
  let run = 0
  let inside = false
  let dropped = false
  list.forEach((token, i) => {
    if (token.type !== 'noun') {
      inside = false
      out.push(token)
      return
    }
    if (!inside) { inside = true; run += 1 }
    const closes = list[i + 1]?.type !== 'noun'
    if (closes && !token.concept && ADJECTIVE.test(token.t) && (run === 1 || dropped)) { dropped = true; return }
    out.push(token)
  })
  return out
}

// "Is knowledge justified true belief": the known concept is the subject.
function cutAfterConcept(list) {
  const first = list.findIndex(token => token.type === 'noun')
  if (first < 0 || !list[first].concept || list[first + 1]?.type !== 'noun') return list
  return [...list.slice(0, first + 1), { type: 'punct', t: ',' }, ...list.slice(first + 1)]
}

// Clauses without a comma between them, and alternatives ("A or does B").
export function splitLatinClause(text, lang) {
  const parts = lang === 'en'
    ? text.split(/\s+(?=(?:because|although|though|while|whereas|when|if|unless|until)\s)/i)
    : [text]
  const or = lang === 'en' ? /\s+or\s+(?=(?:does|do|did|is|are|can|should)\s)/i : /\s+oder\s+(?=[a-zäöü]+\s+(?:der|die|das|den|ein|eine)\s)/
  return parts.flatMap(part => {
    const halves = part.split(or)
    return halves.map(half => ({ text: half, alternative: halves.length > 1 }))
  })
}

/**
 * @param previous  subject of the clause before ("..., when it explains ...")
 */
export function parseLatinClause(text, vocabulary, lang, previous = null) {
  const clause = emptyClause(text)
  const grammar = GRAMMAR[lang] || GRAMMAR.en
  const tokens = tokensOf(text, vocabulary, lang)
  const at = predicateAt(tokens, lang, grammar)
  const read = list => phrases(list, clause, vocabulary, lang, grammar)
  const names = terms => terms.map(term => term.t)
  const split = list => splitOblique(list, lang, grammar)
  // Phrases on one side of the verb: the first (with what is joined to it) is
  // the subject, unless its article says it is the object.
  const roles = terms => {
    let end = 1
    while (end < terms.length && terms[end].joined) end += 1
    const [first, rest] = [terms.slice(0, end), terms.slice(end)]
    return rest.length && DE_OBJECT_CASE.has(terms[0].det) ? [rest, first] : [first, rest]
  }

  if (at >= 0) {
    clause.kind = 'action'
    clause.pred = tokens[at].t
    const support = tokens.findIndex(token => isFunction(token, grammar.support))
    const be = tokens.slice(0, at).some(token => isFunction(token, grammar.be))
    const by = tokens.findIndex((token, i) => token.type === 'function' && (lang === 'en' ? token.t === 'by' && i > at : i > 0 && (token.t === 'durch' || token.t === 'von')))
    const hasNounBefore = tokens.slice(0, at).some(token => token.type === 'noun')
    if (be && (lang === 'de' ? /t$|en$/.test(clause.pred) : /(ed|en|wn|ut|lt|ne|ght)$/.test(clause.pred))) {
      const agent = by < 0 ? [] : (lang === 'en' ? tokens.slice(by + 1) : tokens.slice(by + 1, at))
      const patient = tokens.slice(0, lang === 'de' && by >= 0 ? by : at)
      clause.passive = true
      clause.surface = names(read(patient))
      clause.obj = clause.surface.slice()
      clause.subj = names(read(agent))
    } else if (hasNounBefore) {
      // "What role does the body play": the phrase before the auxiliary is the object.
      const asked = askAt(tokens, grammar)
      const inverted = asked >= 0 && support > asked && support < at
      const fronted = inverted && asked === 0 ? read(tokens.slice(1, support)) : []
      const before = split(tokens.slice(inverted ? support + 1 : 0, at))
      const after = split(tokens.slice(at + 1))
      const left = read(before.rest)
      const right = read(after.rest)
      let sides = [left, right]
      if (lang === 'de') {
        // Verb last, verb second after an adverbial, object in front.
        if (right.length === 0) sides = roles(left)
        else if (left.length === 0) sides = roles(right)
        else if (left.length === 1 && DE_OBJECT_CASE.has(left[0].det)) sides = [right, left]
      }
      clause.subj = names(sides[0])
      clause.obj = [...names(sides[1]), ...names(fronted).filter(term => !isTransparent(term))]
      clause.aspect = names(fronted).find(isTransparent) || ''
      clause.obl = names([...read(before.oblique), ...read(after.oblique)])
    } else {
      // Verb first (German), or a pronoun in the subject slot.
      const after = split(tokens.slice(at + 1))
      const pronoun = lang === 'en' || [tokens[at - 1], tokens[at + 1]].some(token => isFunction(token, grammar.pronouns) || token?.t === 'wer')
      const sides = pronoun ? [[], read(after.rest)] : roles(read(after.rest))
      clause.subj = names(sides[0])
      clause.obj = names(sides[1])
      clause.obl = names(read(after.oblique))
    }
  } else {
    const copula = tokens.findIndex(token => isFunction(token, grammar.aux))
    const asks = tokens.some(token => token.type === 'function' && /^(what|was|which|who|wer|welche)/.test(token.t))
    const relation = /\b(relation|relationship|difference|Verhältnis|Unterschied|Beziehung)\b/i.test(text) && /\b(and|between|und|zwischen)\b/i.test(text)
      || /\bverhält sich\b.*\bzu[mr]?\b|\brelation(ship)? of\b.+\bto\b/i.test(text)
    const aspect = tokens.find(token => token.type === 'noun' && isTransparent(token.t))?.t || ''
    if (relation) {
      clause.kind = 'relation'
      clause.sure = true
      clause.coord = names(read(tokens.filter(token => !(token.type === 'noun' && isTransparent(token.t))))).filter(term => !PERSONS.has(term))
      clause.subj = clause.coord.slice()
      clause.pred = '~'
    } else if (copula >= 0) {
      const before = names(read(split(tokens.slice(0, copula)).rest))
      const parts = split(withoutPredicateAdjectives(tokens.slice(copula + 1)))
      const after = names(read(before.length || asks ? parts.rest : cutAfterConcept(parts.rest)))
      const has = grammar.have.has(tokens[copula].t)
      clause.kind = has ? 'action' : (asks ? 'ask' : 'copula')
      clause.pred = tokens[copula].t
      clause.aspect = aspect
      clause.obl = names(read(parts.oblique))
      if (before.length) {
        clause.subj = before
        clause.obj = after
      } else {
        clause.subj = after.slice(0, asks ? after.length : 1)
        clause.obj = asks ? [] : after.slice(1)
      }
    } else {
      clause.subj = names(read(tokens))
    }
  }
  if (clause.subj.length === 0 && previous?.length && clause.kind !== 'ask' && tokens.some(token => isFunction(token, grammar.pronouns))) {
    clause.subj = previous.slice()
    clause.implied = true
  }
  return clause.subj.length || clause.obj.length || clause.obl.length ? [clause] : []
}
