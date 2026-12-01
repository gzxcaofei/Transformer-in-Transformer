// Structural inversion detector.
//
// The detector is deliberately mathematical: SRL/dependency spans (when a
// provider is available) plus table/centrality structure. There is no
// sentence-template list and no character truncation heuristic.
//
// A real inversion needs both:
//   1. the claimed topic occupies the subject/agent slot often enough;
//   2. the true topic is related to it as a predicate/attribute (not as a
//      second independent subject).

import { splitSentences } from './text.js'

const SUBJECT_DEPRELS = new Set([
  'nsubj', 'nsubj:pass', 'nsubj:outer', 'csubj', 'csubj:pass',
  'agent', 'top', 'subj', 'SBV', 'sbu', 'SUB', 'subj:pass'
])

const OBJECT_DEPRELS = new Set([
  'obj', 'dobj', 'iobj', 'attr', 'xcomp', 'ccomp', 'VOB', 'FOB', 'POB',
  'IOB', 'DBL', 'nmod', 'amod', 'ATT', 'advmod', 'CMP', 'PRED'
])

function clamp01(value) {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(1, value))
}

function asArray(value) {
  return Array.isArray(value) ? value : []
}

function normalizeTokens(raw) {
  return asArray(raw).map((token, index) => {
    if (token && typeof token === 'object') {
      return {
        id: Number(token.id ?? index + 1),
        text: String(token.text ?? token.word ?? token.form ?? ''),
        upos: token.upos ?? token.pos ?? null,
        deprel: token.deprel ?? token.rel ?? token.label ?? null,
        head: token.head ?? null,
        start: Number.isInteger(token.start) ? token.start : null,
        end: Number.isInteger(token.end) ? token.end : null
      }
    }
    return {
      id: index + 1,
      text: String(token ?? ''),
      upos: null,
      deprel: null,
      head: null,
      start: null,
      end: null
    }
  }).filter(token => token.text.length > 0)
}

function normalizeFrames(raw) {
  return asArray(raw).map(frame => {
    if (!frame || typeof frame !== 'object') return null
    const args = asArray(frame.arguments ?? frame.args ?? frame.roles)
    return {
      predicate: frame.predicate ?? frame.pred ?? null,
      arguments: args.map(arg => ({
        type: String(arg.type ?? arg.label ?? arg.role ?? ''),
        beg: Number(arg.beg ?? arg.start ?? arg.from ?? -1),
        end: Number(arg.end ?? arg.to ?? -1)
      })).filter(arg => arg.type && Number.isInteger(arg.beg) && Number.isInteger(arg.end))
    }
  }).filter(Boolean)
}

function normalizeDeps(raw, tokenCount) {
  if (!Array.isArray(raw) || raw.length === 0) return []
  if (Array.isArray(raw[0]) || raw[0] && typeof raw[0] === 'object') {
    return raw.slice(0, tokenCount).map((entry, index) => {
      if (Array.isArray(entry)) {
        return { id: index + 1, head: Number(entry[0] ?? 0), rel: String(entry[1] ?? '') }
      }
      if (entry && typeof entry === 'object') {
        return {
          id: Number(entry.id ?? index + 1),
          head: Number(entry.head ?? entry.parent ?? 0),
          rel: String(entry.rel ?? entry.deprel ?? entry.label ?? '')
        }
      }
      return { id: index + 1, head: 0, rel: '' }
    })
  }
  return []
}

function assignSpans(sentence, tokens) {
  let cursor = 0
  for (const token of tokens) {
    if (token.start !== null && token.end !== null) {
      cursor = Math.max(cursor, token.end)
      continue
    }
    const found = sentence.indexOf(token.text, cursor)
    const start = found >= 0 ? found : cursor
    token.start = start
    token.end = start + token.text.length
    cursor = Math.max(cursor, token.end)
  }
}

function findTermSpans(sentence, term) {
  const spans = []
  if (!term) return spans
  let from = 0
  for (;;) {
    const start = sentence.indexOf(term, from)
    if (start < 0) break
    spans.push({ start, end: start + term.length })
    from = start + Math.max(1, term.length)
  }
  return spans
}

function tokensInSpan(tokens, span) {
  return tokens.filter(token => token.start < span.end && token.end > span.start)
}

function sentenceData(srl, text) {
  const sentences = Array.isArray(srl?.sentences) ? srl.sentences : []
  if (sentences.length > 0) {
    return sentences.map((entry, index) => {
      const sentenceText = String(entry.text || splitSentences(text)[index] || '')
      const tokens = normalizeTokens(entry.tokens)
      assignSpans(sentenceText, tokens)
      return {
        text: sentenceText,
        tokens,
        frames: normalizeFrames(entry.srl ?? entry.frames),
        deps: normalizeDeps(entry.dep ?? entry.deps, tokens.length)
      }
    })
  }
  const tokens = normalizeTokens(srl?.tokens)
  const sentenceText = splitSentences(text)[0] || String(text || '')
  assignSpans(sentenceText, tokens)
  return [{
    text: sentenceText,
    tokens,
    frames: normalizeFrames(srl?.srl ?? srl?.frames),
    deps: normalizeDeps(srl?.dep ?? srl?.deps, tokens.length)
  }]
}

function frameHas(frame, tokens, span) {
  if (!frame || frame.arguments.length === 0) return null
  for (const arg of frame.arguments) {
    const argTokens = tokens.slice(Math.max(0, arg.beg), Math.max(0, arg.end + 1))
    const hit = argTokens.some(token => token.start < span.end && token.end > span.start)
    if (hit) return arg.type.toUpperCase()
  }
  return null
}

function syntacticEvidence(question, srl, claimed, trueTopic) {
  const data = sentenceData(srl, question)
  let subjectHits = 0
  let occurrences = 0
  let relationHits = 0
  let relationSamples = 0
  let mode = 'structural'

  for (const sentence of data) {
    const claimedSpans = findTermSpans(sentence.text, claimed)
    if (claimedSpans.length === 0) continue
    occurrences += claimedSpans.length
    const trueSpans = findTermSpans(sentence.text, trueTopic)

    for (const span of claimedSpans) {
      const claimedTokens = tokensInSpan(sentence.tokens, span)
      let subject = false
      let subjectFromSrl = false
      let objectFromDep = false
      let frameRelation = false

      for (const frame of sentence.frames) {
        const claimedRole = frameHas(frame, sentence.tokens, span)
        if (!claimedRole) continue
        mode = 'srl'
        if (claimedRole === 'A0' || claimedRole === 'A1-SUBJ') {
          subject = true
          subjectFromSrl = true
        }
        for (const trueSpan of trueSpans) {
          const trueRole = frameHas(frame, sentence.tokens, trueSpan)
          if (claimedRole === 'A0' && trueRole && trueRole !== 'A0') {
            relationHits += trueRole === 'A1' ? 1 : 0.7
            relationSamples += 1
            frameRelation = true
          }
        }
      }

      // Dependency is a second opinion. N-LTP can label a clause-initial
      // topic as A2 while still marking it SBV; the subject role must win.
      for (const token of claimedTokens) {
        const deprel = String(token.deprel || '').toLowerCase()
        if (SUBJECT_DEPRELS.has(deprel) || SUBJECT_DEPRELS.has(token.deprel)) {
          subject = true
          mode = 'dependency'
        }
        if (deprel && OBJECT_DEPRELS.has(deprel)) objectFromDep = true
      }
      if (objectFromDep && !subjectFromSrl) subject = false

      if (!frameRelation) {
        for (const trueSpan of trueSpans) {
          for (const token of tokensInSpan(sentence.tokens, trueSpan)) {
            const deprel = String(token.deprel || '').toLowerCase()
            if (OBJECT_DEPRELS.has(deprel) || OBJECT_DEPRELS.has(token.deprel)) {
              relationHits += 1
              relationSamples += 1
              mode = 'dependency'
            }
          }
        }
      }
      if (subject) subjectHits += 1
    }
  }

  return {
    mode,
    occurrences,
    subjectShare: occurrences > 0 ? subjectHits / occurrences : 0,
    relationConfidence: relationSamples > 0 ? clamp01(relationHits / relationSamples) : 0,
    hasSyntactic: data.some(sentence => sentence.frames.length > 0 || sentence.deps.length > 0)
  }
}

function structuralEvidence(question, table, claimed, trueTopic) {
  const sentences = splitSentences(question).filter(Boolean)
  const predicate = table.cells?.check?.E?.term || ''
  let total = 0
  let subject = 0
  for (const sentence of sentences) {
    const at = sentence.indexOf(claimed)
    if (at < 0) continue
    total += 1
    const predicateAt = predicate ? sentence.indexOf(predicate) : -1
    const atStart = sentence.slice(0, at).trim().length === 0
    if (atStart || (predicateAt > at)) subject += 1
  }
  const trueSlot = table.cells?.check?.M?.term === trueTopic
    ? 'middle'
    : (table.cells?.check?.E?.term === trueTopic ? 'predicate' : 'background')
  const base = trueSlot === 'middle' ? 0.9 : (trueSlot === 'predicate' ? 0.8 : 0.45)
  const scores = new Map((table.topTerms || []).map(item => [item.term, Number(item.score) || 0]))
  const claimedScore = scores.get(claimed) || 0
  const trueScore = scores.get(trueTopic) || 0
  const centralityAgreement = trueScore >= claimedScore
    ? 1
    : (claimedScore > 0 ? trueScore / claimedScore : 0)
  return {
    trueSlot,
    subjectShare: total > 0 ? subject / total : 0,
    relationConfidence: clamp01(base * (0.9 + 0.1 * centralityAgreement))
  }
}

export function detectInversion({ question, table, topicRole, srl = null, settings = null }) {
  const claimed = topicRole?.claimed_topic || table.cells?.check?.X?.term || ''
  const trueTopic = topicRole?.true_topic || ''
  const thresholds = {
    subjectShareMin: Number(settings?.inversion?.subjectShareMin ?? 0.6),
    relationConfidenceMin: Number(settings?.inversion?.relationConfidenceMin ?? 0.7)
  }

  if (!claimed || !trueTopic || claimed === trueTopic) {
    return {
      isInversionDetected: false,
      detected: false,
      status: 'no_inversion',
      subjectShare: 0,
      relationConfidence: 0,
      claimedTopic: claimed,
      trueTopic,
      syntacticSubject: claimed,
      topTerm: trueTopic,
      mode: 'structural',
      relation: topicRole?.relation || 'identity',
      trueSlot: topicRole?.trueSlot || 'background',
      thresholds,
      reason: 'claimed and true topic are identical or empty'
    }
  }

  const structural = structuralEvidence(question, table, claimed, trueTopic)
  const syntax = syntacticEvidence(question, srl, claimed, trueTopic)
  const subjectShare = syntax.hasSyntactic && syntax.occurrences > 0
    ? syntax.subjectShare
    : structural.subjectShare
  const relationConfidence = Math.max(syntax.relationConfidence, structural.relationConfidence)
  const detected = subjectShare >= thresholds.subjectShareMin
    && relationConfidence >= thresholds.relationConfidenceMin
  const mode = syntax.mode !== 'structural' ? syntax.mode : 'structural'
  const reason = detected
    ? `inversion: "${claimed}" occupies subject ${subjectShare.toFixed(2)}; "${trueTopic}" is ${structural.trueSlot} with relation confidence ${relationConfidence.toFixed(2)}`
    : `no inversion: subject share ${subjectShare.toFixed(2)}, relation confidence ${relationConfidence.toFixed(2)}`

  return {
    isInversionDetected: detected,
    detected,
    status: detected ? 'inversion_detected' : 'no_inversion',
    subjectShare: Number(subjectShare.toFixed(4)),
    relationConfidence: Number(relationConfidence.toFixed(4)),
    claimedTopic: claimed,
    trueTopic,
    syntacticSubject: claimed,
    topTerm: trueTopic,
    mode,
    relation: topicRole?.relation || 'attribute-of',
    trueSlot: structural.trueSlot,
    thresholds,
    reason
  }
}
