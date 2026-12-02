// One pass: question + memory + corpus -> reading, 27 cells, one decision.
// Pure apart from the optional syntax provider, which is called by the host and
// handed in as `syntax`.

import { statementOf } from './gate.js'
import { foldMemory } from './memory.js'
import { argumentTerms, parseBuiltin, parseProvider, questionMode } from './syntax.js'
import { buildSpace, rankSentences } from './space.js'
import { buildTable, decide, differentiation, emptyTable } from './table.js'
import { contextTerms, Vocabulary } from './terms.js'
import { analyzeTopic } from './topic.js'
import { languageOf, normalize, splitClauses, splitSentences } from './text.js'

const CORPUS_CONTEXTS = 24
const REPLY_CONTEXTS = 24
// Evidence quotes are whole sentences or absent, never cut.
const QUOTE_MAX = 140

// The question weighs more than anything around it, and its closing
// interrogative clause more than its preparation.
function weighClauses(clauses) {
  const lastIndex = clauses.findLastIndex(clause => !clause.relative)
  return clauses.map((clause, i) => ({ ...clause, w: i === lastIndex && clauses.length > 1 && !clause.alternative ? 1.5 : 1 }))
}

function contextsOf(text, vocabulary) {
  const out = []
  for (const sentence of splitSentences(normalize(text))) {
    const parts = splitClauses(sentence)
    for (const part of parts) {
      const terms = contextTerms(part, vocabulary)
      if (terms.length) out.push({ terms, w: 1 })
    }
    if (parts.length > 1) {
      const terms = contextTerms(sentence, vocabulary)
      if (terms.length > 1) out.push({ terms, w: 0.5 })
    }
  }
  return out
}

/** Dialogue text (an assistant reply) -> context rows kept in the turn record. */
export function replyContexts(text, vocabulary, seeds) {
  const rows = []
  for (const sentence of splitSentences(normalize(text)).slice(0, 160)) {
    const terms = [...new Set(contextTerms(sentence, vocabulary))]
    if (terms.length < 2) continue
    const hits = terms.filter(term => seeds.has(term)).length
    if (hits > 0) rows.push({ terms: terms.slice(0, 24), hits })
  }
  return rows.sort((a, b) => b.hits - a.hits).slice(0, REPLY_CONTEXTS).map(row => row.terms)
}

/**
 * @param question  cleaned question text
 * @param syntax    provider payload ({ engine, sentences }) or null
 * @param parsed    { engine, clauses, reply } of a stored turn that is read again
 * @param turns     active turn records, oldest first
 * @param rulings   active human rulings
 * @param corpus    [{ ref, text }] sentences of the enabled files
 * @param follows   the question comes right after the session's last turn
 * @param previous  current table
 */
export function evaluate({ question, syntax = null, parsed = null, turns = [], rulings = [], corpus = [], sessionId = null, follows = true, reply = '', previous = null, thresholds, version }) {
  const known = [...new Set(turns.flatMap(turn => argumentTerms(turn.clauses || [])))]
  const vocabulary = new Vocabulary(known)
  // A stored engine reading cannot be asked for again; the built-in one can.
  const stored = parsed && parsed.engine !== 'builtin' ? parsed.clauses : null
  const provided = !stored && syntax ? parseProvider(syntax, vocabulary) : null
  const clauses = stored ? structuredClone(stored) : weighClauses(provided || parseBuiltin(statementOf(question), vocabulary))
  const engine = stored ? parsed.engine : (provided ? String(syntax.engine || 'provider') : 'builtin')
  let terms = argumentTerms(clauses)

  // Ellipsis ("为什么？", "再展开一点"): the question continues its session's topic.
  const lastHere = [...turns].reverse().find(turn => turn.sessionId === sessionId) || null
  let continued = false
  if (terms.length === 0) {
    if (!lastHere?.reading || !follows) return { ok: false, reason: 'no-concept' }
    continued = true
    clauses.push({ text: question, kind: 'ask', pred: '', subj: [lastHere.reading.claimed], obj: [], obl: [], poss: [], coord: [], implied: true, w: 1 })
    if (lastHere.reading.truth !== lastHere.reading.claimed) clauses[clauses.length - 1].obl.push(lastHere.reading.truth)
    terms = argumentTerms(clauses)
  }
  vocabulary.add(terms)

  const ledger = foldMemory({ turns, rulings, sessionId, seeds: terms })
  const own = contextsOf(question, vocabulary).map(context => ({ ...context, ref: '问' }))
  if (continued) own.push({ terms: [...terms], w: 1, ref: '问' })
  const predicates = clauses.map(clause => clause.pred).filter(Boolean)
  const seeds = new Set([...terms, ...predicates])
  const replies = parsed ? parsed.reply || [] : (reply ? replyContexts(reply, vocabulary, seeds) : [])
  const hits = rankSentences(corpus, terms, CORPUS_CONTEXTS)
  // A corpus sentence speaks about the structure of the question only where it
  // relates two of its terms; a single hit is weak background.
  const joint = hits.filter(hit => hit.present.length > 1).length
  const contexts = [
    ...own.map(context => ({ ...context, w: context.w * 2 })),
    ...ledger.contexts,
    ...replies.map(list => ({ terms: list, w: 0.6, ref: lastHere ? `答${lastHere.n}` : '答' })),
    ...hits
      .filter(hit => terms.length < 2 || hit.present.length > 1 || joint < 4)
      .map(hit => ({ terms: contextTerms(hit.text, vocabulary), w: terms.length < 2 || hit.present.length > 1 ? 0.5 + hit.score : 0.1, ref: hit.ref }))
  ]
  const space = buildSpace(contexts)
  const topic = analyzeTopic({ clauses, past: ledger.clauses, space, recall: ledger, thresholds })
  if (!topic) return { ok: false, reason: 'no-concept' }

  const sources = [
    ...hits
      .filter(hit => hit.present.includes(topic.truth.toLowerCase()) || hit.present.includes(topic.claimed.toLowerCase()))
      .filter(hit => terms.length < 2 || hit.present.length > 1)
      .slice(0, 3)
      .map(hit => ({ ref: hit.ref, text: hit.text, score: hit.score, quote: hit.text.length <= QUOTE_MAX })),
    ...ledger.contexts.filter(context => context.terms.some(term => term === topic.truth || term === topic.claimed)).slice(-3).map(context => ({ ref: context.ref, score: context.w, quote: false })),
    { ref: '问', score: 1, quote: false }
  ]
  const table = buildTable({ topic, clauses, space, ledger, mode: questionMode(question), sources, version: version ?? turns.length + 1 })
  const decision = decide({ previous: previous || emptyTable(), next: table, topic })
  return {
    ok: true,
    question,
    engine,
    lang: languageOf(question),
    clauses: clauses.map(({ text, ...clause }) => clause),
    contexts: own.map(context => context.terms),
    reply: replies,
    topic,
    reading: {
      claimed: topic.claimed,
      truth: topic.truth,
      relation: topic.relation,
      confidence: topic.confidence,
      subjectShare: topic.subjectShare,
      status: topic.graph.status,
      detected: topic.detected
    },
    table,
    decision,
    differentiation: differentiation(table, topic.similarity.sim)
  }
}

/** Structured evidence for the human ruling. */
export function evidenceOf(result) {
  const { topic, decision, engine, question } = result
  return {
    question,
    engine,
    reason: decision.reason,
    inversion: decision.inversion,
    claimed: topic.claimed,
    truth: topic.truth,
    relation: topic.relation,
    subjectShare: topic.subjectShare,
    confidence: topic.confidence,
    thresholds: topic.thresholds,
    scores: {
      claimed: topic.scores[topic.claimed] || null,
      truth: topic.scores[topic.truth] || null
    },
    slots: topic.slots,
    middle: topic.middle,
    status: topic.graph.status,
    loops: topic.graph.loops,
    triples: String(result.table.cells.find(item => item.id === 'memory|answer|E').value).split(' ; ').filter(part => !part.startsWith('「')),
    change: decision.change
  }
}
