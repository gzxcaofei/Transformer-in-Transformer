// Provider payloads (N-LTP, Stanza) -> clauses.

import { emptyClause } from './clause.js'
import { ADJECTIVE, FUNCTION, isTransparent, META, PRONOUNS } from './lexicon.js'
import { segmentUnits } from './terms.js'
import { languageOf, normalize } from './text.js'
import { parseSentence } from './syntax-builtin.js'

function asArray(value) {
  return Array.isArray(value) ? value : []
}

function tokenSpans(text, tokens) {
  let cursor = 0
  return tokens.map((token, index) => {
    const word = String(token.text ?? token.word ?? token ?? '')
    let start = Number.isInteger(token.start) ? token.start : text.indexOf(word, cursor)
    if (start < 0) start = cursor
    const end = Number.isInteger(token.end) ? token.end : start + word.length
    cursor = Math.max(cursor, end)
    return {
      id: Number(token.id ?? index + 1),
      text: word,
      upos: String(token.upos ?? token.pos ?? ''),
      rel: String(token.deprel ?? token.rel ?? ''),
      head: Number(token.head ?? 0),
      start,
      end
    }
  })
}

// Token -> the kernel's unit that covers it, so that provider tokens and
// cosine terms share one spelling.
function unitResolver(text, vocabulary, lang) {
  const units = []
  const raw = segmentUnits(text, vocabulary, lang)
  for (let i = 0; i < raw.length; i += 1) {
    const unit = raw[i]
    if (unit.cls === 'noun' && !unit.concept && lang === 'zh') {
      let j = i
      let t = unit.t
      while (j + 1 < raw.length && raw[j + 1].cls === 'noun' && !raw[j + 1].concept && raw[j].e === raw[j + 1].s && (t + raw[j + 1].t).length <= 8) {
        t += raw[j + 1].t
        j += 1
      }
      units.push({ t, cls: 'noun', s: unit.s, e: raw[j].e })
      i = j
      continue
    }
    units.push(unit)
  }
  return (start, end) => {
    const hits = units.filter(unit => unit.s < end && unit.e > start)
    return hits[hits.length - 1] || null
  }
}

function contentTerm(resolved, fallback) {
  const term = resolved?.t || fallback
  if (!term || !/\p{L}/u.test(term) || PRONOUNS.has(term) || FUNCTION.has(term) || META.has(term) || ADJECTIVE.has(term)) return null
  return term
}

const LTP_NOUN = /^(n|nh|ni|nl|ns|nt|nz|j|i|ws|g)$/

function clausesFromLtp(sentence, vocabulary) {
  const text = String(sentence.text || '')
  const tokens = tokenSpans(text, asArray(sentence.tokens))
  const resolve = unitResolver(text, vocabulary, 'zh')
  const byId = new Map(tokens.map(token => [token.id, token]))
  const children = id => tokens.filter(token => token.head === id)
  // The engine's own words decide where a compound ends (带来|幸福).
  const termOf = token => {
    const unit = resolve(token.start, token.end)
    const spans = unit && !unit.concept && tokens.some(other => other !== token && other.upos === 'v' && other.start < unit.e && other.end > unit.s)
    return contentTerm(spans ? { t: token.text } : unit, token.text)
  }
  const nominal = token => LTP_NOUN.test(token.upos) || token.upos === 'v' || token.upos === 'r' || token.upos === 'a'
  const expand = token => {
    // Head plus coordinated heads; a transparent head yields its owner.
    const out = []
    const visit = node => {
      const own = termOf(node)
      // 死亡的意义: LTP tags the owner as a verb.
      const owner = children(node.id).findLast(child => child.rel === 'ATT'
        && (LTP_NOUN.test(child.upos) || (/^[va]$/.test(child.upos) && children(child.id).every(mark => mark.rel === 'RAD'))))
      if (own && isTransparent(own) && owner) visit(owner)
      else if (own) out.push(own)
      for (const child of children(node.id)) if (child.rel === 'COO' && nominal(child)) visit(child)
    }
    visit(token)
    return [...new Set(out)]
  }
  const spanHead = (beg, end) => {
    const span = tokens.slice(Math.max(0, beg), Math.max(0, end) + 1)
    const ids = new Set(span.map(token => token.id))
    return span.find(token => !ids.has(token.head) && nominal(token)) || [...span].reverse().find(nominal) || null
  }
  const clauses = []
  const poss = []
  // 伦理要求算法透明: the complement has its own subject, which bears it.
  const complements = new Set()
  for (const token of tokens) {
    if (token.rel !== 'VOB' && token.rel !== 'COO') continue
    const bearers = children(token.id).filter(child => child.rel === 'SBV').flatMap(expand)
    const own = termOf(token)
    if (bearers.length === 0 || !own) continue
    if (token.rel === 'COO' && !complements.has(token.head)) continue
    complements.add(token.id)
    for (const bearer of bearers) poss.push([bearer, own, 0.7])
  }
  for (const token of tokens) {
    if (token.rel !== 'ATT' || !LTP_NOUN.test(token.upos)) continue
    const head = byId.get(token.head)
    if (!head) continue
    const owner = termOf(token)
    const owned = termOf(head)
    if (owner && owned && owner !== owned) poss.push([owner, owned, children(token.id).some(child => child.text === '的') ? 1 : 0.5])
  }
  const predicates = new Map()
  for (const frame of asArray(sentence.srl ?? sentence.frames)) {
    const index = Number(frame.predicate ?? frame.index ?? -1)
    const token = tokens[index]
    if (!token) continue
    predicates.set(token.id, asArray(frame.arguments))
  }
  for (const token of tokens) {
    if (predicates.has(token.id)) continue
    if (children(token.id).some(child => ['SBV', 'VOB', 'FOB'].includes(child.rel))) predicates.set(token.id, [])
  }
  // 知性试图解释对象: the subject of the outer verb is the subject of the inner.
  const controlled = new Map()
  for (const token of tokens) {
    const outer = byId.get(token.head)
    if (token.rel !== 'VOB' || token.upos !== 'v' || !outer || outer.upos !== 'v') continue
    if (children(token.id).some(child => child.rel === 'SBV') || !predicates.has(token.id)) continue
    controlled.set(token.id, outer.id)
  }
  // 它解释的(是…): a headless 的-phrase names no concept.
  const headless = token => token.upos === 'v' && children(token.id).some(mark => mark.text === '的')
  const subjectOf = id => {
    const own = children(id).filter(child => child.rel === 'SBV' && !headless(child)).flatMap(expand)
    if (own.length) return own
    if (controlled.has(id)) return subjectOf(controlled.get(id))
    // 伦理规范算法并约束数据: a coordinated predicate keeps the subject.
    const token = byId.get(id)
    return token.rel === 'COO' && predicates.has(token.head) && !children(id).some(child => child.rel === 'SBV') ? subjectOf(token.head) : own
  }
  const outerOnly = new Set(controlled.values())
  // In text order: the closing predicate weighs more than its preparation.
  for (const [id, args] of [...predicates].sort((a, b) => a[0] - b[0])) {
    if (complements.has(id) || outerOnly.has(id)) continue
    const token = byId.get(id)
    const clause = emptyClause(text)
    // 社会合作的基础: a predicate inside a noun phrase is not the main one.
    if (token.rel === 'ATT') clause.relative = true
    clause.pred = token.text
    clause.kind = /^(是|为|即|就是|作为|等于|叫做|称为)$/.test(token.text) ? 'copula' : 'action'
    const argument = type => {
      const found = args.find(arg => String(arg.type).toUpperCase() === type)
      const head = found && spanHead(Number(found.beg), Number(found.end))
      return head && !headless(head) ? expand(head) : []
    }
    const passiveMark = children(id).some(child => child.rel === 'ADV' && /^(被|受|由|遭)$/.test(child.text))
    const sbv = subjectOf(id)
    const vob = children(id).filter(child => ['VOB', 'IOB'].includes(child.rel)).flatMap(expand)
    const fob = children(id).filter(child => child.rel === 'FOB').flatMap(expand)
    const pob = children(id).filter(child => child.rel === 'ADV').flatMap(adv => children(adv.id).filter(child => child.rel === 'POB').flatMap(expand))
    const a0Terms = argument('A0')
    const a1Terms = argument('A1')
    if (passiveMark || fob.length) {
      clause.passive = true
      clause.subj = a0Terms.length ? a0Terms : pob
      clause.obj = fob.length ? fob : (a1Terms.length ? a1Terms : sbv)
      clause.surface = clause.obj.slice()
    } else {
      // Dependency wins over SRL for the subject slot: N-LTP may label a
      // clause-initial topic A2/A1 while marking it SBV.
      clause.subj = sbv.length ? sbv : a0Terms
      clause.obj = [...new Set(vob.length ? vob : a1Terms.filter(term => !clause.subj.includes(term)))]
      clause.obl = pob.filter(term => !clause.obj.includes(term) && !clause.subj.includes(term))
    }
    if (clause.kind === 'copula') {
      const words = new Set(children(id).filter(child => ['SBV', 'VOB'].includes(child.rel)).map(child => child.text))
      const asks = [...words].some(word => /^(什么|何|谁|哪.*)$/.test(word))
      // 什么是 X / X 是什么: X is the topic.
      if (asks) {
        clause.kind = 'ask'
        if (clause.subj.length === 0) clause.subj = clause.obj
        clause.obj = []
      }
    }
    if (clause.subj.length || clause.obj.length) clauses.push(clause)
  }
  if (clauses.length === 0) {
    const clause = emptyClause(text)
    clause.subj = [...new Set(tokens.filter(token => LTP_NOUN.test(token.upos)).map(termOf).filter(Boolean))]
    if (clause.subj.length) clauses.push(clause)
  }
  if (clauses.length) clauses[0].poss = poss
  return clauses
}

function clausesFromStanza(sentence, vocabulary, lang, previous) {
  const text = String(sentence.text || '')
  const tokens = tokenSpans(text, asArray(sentence.tokens))
  const resolve = unitResolver(text, vocabulary, lang)
  const byId = new Map(tokens.map(token => [token.id, token]))
  const children = id => tokens.filter(token => token.head === id)
  const nounLike = token => /^(NOUN|PROPN|VERB|X)$/.test(token.upos) || token.upos === ''
  const pronoun = token => /^(PRON|DET)$/.test(token.upos)
  const termOf = token => {
    const unit = resolve(token.start, token.end)
    const spelled = unit && (unit.concept || unit.e - unit.s >= token.end - token.start) ? unit.t : token.text
    return contentTerm({ t: spelled }, token.text)
  }
  const expand = token => {
    const out = []
    const visit = node => {
      const own = nounLike(node) ? termOf(node) : null
      const owner = children(node.id).find(child => /^nmod/.test(child.rel))
      // Reason is a concept; "the reason for X" is an aspect of X.
      const forOwner = owner && children(owner.id).some(mark => /^(for|behind)$/i.test(mark.text))
      if (own && owner && (isTransparent(own) || (forOwner && /^reasons?$/i.test(node.text)))) visit(owner)
      else if (own) out.push(own)
      for (const child of children(node.id)) if (child.rel === 'conj') visit(child)
    }
    visit(token)
    return [...new Set(out)]
  }
  const poss = []
  for (const token of tokens) {
    if (!/^(nmod|compound)/.test(token.rel)) continue
    const head = byId.get(token.head)
    if (!head || !nounLike(token) || !nounLike(head)) continue
    const owner = termOf(token)
    const owned = termOf(head)
    if (owner && owned && owner !== owned) poss.push([owner, owned, /^nmod/.test(token.rel) ? 1 : 0.5])
  }

  const subjectNodes = id => children(id).filter(child => /^(nsubj|csubj)/.test(child.rel))
  // Verbs hand their subject on: "Ethics tries to regulate", "A shapes and B".
  const heir = token => (token.rel === 'xcomp' || token.rel === 'conj') && token.upos === 'VERB'
  let before = previous
  const subjectOf = token => {
    const nodes = subjectNodes(token.id)
    const own = nodes.flatMap(expand)
    if (own.length) return { terms: own }
    const head = byId.get(token.head)
    if (token.rel === 'acl:relcl' && head && (nodes.length === 0 || nodes.some(pronoun))) return { terms: expand(head), relative: true }
    if (nodes.length === 0 && heir(token) && head) return subjectOf(head)
    if (nodes.some(node => pronoun(node) && !/^(who|what|which|wer|was)$/i.test(node.text)) && before?.length) return { terms: before, implied: true }
    return { terms: [] }
  }
  const clauses = []
  for (const token of tokens) {
    const kids = children(token.id)
    const subjects = subjectNodes(token.id)
    const complements = kids.filter(child => /^(xcomp|ccomp)/.test(child.rel))
    const objects = [...kids.filter(child => /^(obj|iobj)/.test(child.rel)), ...complements.filter(child => /^(NOUN|PROPN)$/.test(child.upos))]
    const cop = kids.find(child => child.rel === 'cop')
    if (!subjects.length && !objects.length && !(heir(token) && kids.length)) continue
    // The outer verb of "tries to regulate" only carries the inner one.
    if (!objects.length && !cop && complements.some(child => child.upos === 'VERB' && child.rel === 'xcomp')) continue
    const clause = emptyClause(text)
    clause.pred = cop ? cop.text : token.text
    clause.kind = cop ? 'copula' : 'action'
    const passive = subjects.some(child => /:pass$/.test(child.rel))
    const agents = kids.filter(child => /^obl/.test(child.rel) && (child.rel === 'obl:agent' || children(child.id).some(mark => /^(by|von|durch)$/i.test(mark.text)))).flatMap(expand)
    const oblique = kids.filter(child => /^obl/.test(child.rel)).flatMap(expand)
    const subject = subjectOf(token)
    if (passive) {
      clause.passive = true
      clause.subj = agents
      clause.obj = subject.terms
      clause.surface = subject.terms.slice()
    } else {
      clause.subj = subject.terms
      clause.obj = cop && nounLike(token) ? expand(token) : objects.flatMap(expand)
      clause.obl = oblique.filter(term => !agents.includes(term))
    }
    if (subject.implied) clause.implied = true
    if (subject.relative) clause.relative = true
    // "What is X": UD makes the question word the root and X its subject.
    if (clause.kind === 'copula' && clause.obj.length === 0) clause.kind = 'ask'
    if (clause.subj.length || clause.obj.length || clause.obl.length) clauses.push(clause)
    if (clause.subj.length && !clause.implied && !clause.relative) before = clause.subj
  }
  if (clauses.length === 0) {
    const clause = emptyClause(text)
    clause.subj = [...new Set(tokens.filter(token => /^(NOUN|PROPN)$/.test(token.upos)).map(termOf).filter(Boolean))]
    if (clause.subj.length) clauses.push(clause)
  }
  if (clauses.length) clauses[0].poss = poss
  return clauses
}

/** Provider payload -> clauses; null when it carries no usable syntax. */
export function parseProvider(payload, vocabulary) {
  const sentences = asArray(payload?.sentences)
  if (sentences.length === 0) return null
  const engine = String(payload.engine || '')
  const clauses = []
  const subjectBefore = () => clauses.findLast(clause => clause.subj.length && clause.kind !== 'nominal')?.subj || null
  for (const sentence of sentences) {
    const text = normalize(String(sentence.text || ''))
    // Constructions the surface states outright ("A 对 B 的 V", "A 和 B 的关系")
    // are read from the surface; everything else from the engine.
    const lang = payload.lang || languageOf(text)
    const surface = parseSentence(text, vocabulary, lang)
    if (surface.some(clause => clause.sure)) {
      clauses.push(...surface)
      continue
    }
    const usesLtp = engine === 'nltp' || engine === 'ltp'
      || asArray(sentence.srl ?? sentence.frames).length > 0
      || asArray(sentence.tokens).some(token => /^(SBV|VOB|FOB|POB|HED|ATT)$/.test(String(token?.deprel ?? token?.rel ?? '')))
    const parsed = usesLtp ? clausesFromLtp(sentence, vocabulary) : clausesFromStanza(sentence, vocabulary, lang, subjectBefore())
    clauses.push(...parsed)
  }
  return clauses.some(clause => clause.subj.length || clause.obj.length || clause.obl.length) ? clauses : null
}

