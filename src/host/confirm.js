// The human ruling. The question goes through the host's own user-question
// channel: it belongs to the session that asked, survives a reload, reaches
// every open window, and the agent waits for it inside pre-step.

import { languageOf } from '../core/text.js'

const COPY = {
  zh: {
    header: 'Transformer in Transformer',
    inversion: e => `“${e.claimed}”占据主位，结构中心是“${e.truth}”。是否按修正后的结构写入 table27？`,
    initial: e => `首次建表：是否把“${e.truth}”的 27 项写入 table27？`,
    accept: '采纳修正',
    acceptInitial: '写入',
    reject: '保持原样',
    rejectInitial: '不写入',
    acceptText: '写入 table27，并以此结构回答',
    rejectText: '不写入；记住这是有意的表述，同一组不再询问',
    acceptInitialText: '写入 table27，从这一问开始记忆',
    rejectInitialText: '不写入，按原话回答',
    claimed: '声称主题',
    truth: '真主题',
    relation: '关系',
    share: '主位占比',
    confidence: '关系置信',
    center: '中心性',
    evidence: '句法证据',
    also: '同批颠倒',
    change: '字段变动',
    score: '变动分数',
    engine: { builtin: '内置句法', nltp: 'N-LTP', stanza: 'Stanza' },
    none: '无'
  },
  en: {
    header: 'Transformer in Transformer',
    inversion: e => `"${e.claimed}" stands in the subject slot, the structural centre is "${e.truth}". Write the corrected structure to table27?`,
    initial: e => `First table: write the 27 cells for "${e.truth}" to table27?`,
    accept: 'Adopt correction',
    acceptInitial: 'Write',
    reject: 'Keep as asked',
    rejectInitial: 'Do not write',
    acceptText: 'Write table27 and answer with this structure',
    rejectText: 'Write nothing; remember the wording is intended and do not ask again',
    acceptInitialText: 'Write table27 and start remembering here',
    rejectInitialText: 'Write nothing, answer the question as asked',
    claimed: 'Claimed topic',
    truth: 'True topic',
    relation: 'Relation',
    share: 'Subject share',
    confidence: 'Relation confidence',
    center: 'Centrality',
    evidence: 'Syntax evidence',
    also: 'Also inverted',
    change: 'Changed fields',
    score: 'Change score',
    engine: { builtin: 'built-in syntax', nltp: 'N-LTP', stanza: 'Stanza' },
    none: 'none'
  }
}

const number = value => (Number.isFinite(value) ? value.toFixed(2) : '—')

export function describeEvidence(evidence, locale) {
  const copy = COPY[locale] || COPY.zh
  const inversion = evidence.reason === 'inversion' || evidence.inversion
  const initial = evidence.reason === 'initial' || !inversion
  const score = item => (item ? number(item.score) : '—')
  const rows = [
    [copy.claimed, `${evidence.claimed} · ${copy.share} ${number(evidence.subjectShare)} (≥ ${number(evidence.thresholds.subjectShareMin)})`],
    [copy.truth, `${evidence.truth} · ${copy.center} ${score(evidence.scores.truth)} / ${score(evidence.scores.claimed)}`],
    [copy.relation, `${evidence.relation} · ${copy.confidence} ${number(evidence.confidence)} (≥ ${number(evidence.thresholds.relationConfidenceMin)})`],
    [copy.evidence, `${evidence.triples.join(' ; ') || copy.none} · ${copy.engine[evidence.engine] || evidence.engine}`],
    ...(evidence.also?.length ? [[copy.also, evidence.also.join(' ; ')]] : []),
    [copy.change, evidence.change.core.map(item => `${item.field}: ${item.from || '∅'} → ${item.to}`).join(' ; ') || copy.none],
    [copy.score, number(evidence.change.score)]
  ]
  const escape = text => String(text).replace(/\|/g, '\\|').replace(/\n+/g, ' ')
  return {
    header: copy.header,
    question: (inversion ? copy.inversion : copy.initial)(evidence),
    detail: ['| | |', '|---|---|', ...rows.map(([name, value]) => `| ${escape(name)} | ${escape(value)} |`)].join('\n'),
    rows,
    accept: inversion || !initial ? copy.accept : copy.acceptInitial,
    reject: inversion || !initial ? copy.reject : copy.rejectInitial,
    acceptText: inversion || !initial ? copy.acceptText : copy.acceptInitialText,
    rejectText: inversion || !initial ? copy.rejectText : copy.rejectInitialText
  }
}

function hasHuman(ctx) {
  try {
    const gateway = ctx.get?.('typertGateway')
    return typeof gateway?.hasLiveClient === 'function' ? gateway.hasLiveClient() : true
  } catch {
    return true
  }
}

export function createConfirm(ctx, channelOf = null) {
  // ctx.get() throws for a service the plugin has not injected, and the old
  // direct call turned every ruling into a silent "skip": no dialog, no table.
  const speakerOf = () => {
    if (typeof channelOf === 'function') {
      try { const value = channelOf(); if (value) return value } catch {}
    }
    try { return ctx.get?.('userQuestions') ?? null } catch { return null }
  }
  return {
    /** -> 'accept' | 'reject' | 'skip' | 'unattended' | 'aborted' */
    async ask({ agent, evidence, signal }) {
      const channel = speakerOf()
      if (!channel || typeof channel.ask !== 'function' || !hasHuman(ctx)) return 'unattended'
      const text = describeEvidence(evidence, languageOf(evidence.question) === 'zh' ? 'zh' : 'en')
      try {
        const answer = await channel.ask({
          agent,
          signal,
          questions: [{
            id: 'transformer-in-transformer',
            header: text.header,
            question: text.question,
            detail: text.detail,
            options: [
              { label: text.accept, description: text.acceptText },
              { label: text.reject, description: text.rejectText }
            ]
          }]
        })
        const selected = answer?.answers?.find(item => item.id === 'transformer-in-transformer')?.selected || []
        if (selected.includes(text.accept)) return 'accept'
        // Skipping is no ruling: nothing is written and nothing is remembered.
        return selected.includes(text.reject) ? 'reject' : 'skip'
      } catch (error) {
        if (signal?.aborted) return 'aborted'
        return /NO_PROVIDER|CALLER_NOT_LIVE|DELEGATED_CALLER/.test(String(error?.code || '')) ? 'unattended' : 'skip'
      }
    }
  }
}
