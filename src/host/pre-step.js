// agent/pre-step: question -> table -> (ruling) -> injected table -> model.
//
// The handler registers no tool, writes no prompt and calls no model. It adds
// one user-role message that carries the 27 cells and closes the turn's input:
// question, then the contexts of the host, then the table. The chat shows it as
// a one-line notice.

import { randomUUID } from 'node:crypto'
import { formatTable, isEmptyTable } from '../core/table.js'

export const TABLE_SOURCE = 'transformer-in-transformer'

export function textOf(message) {
  return (message?.content || [])
    .filter(block => block?.type === 'text')
    .map(block => String(block.text || ''))
    .join('\n')
    .trim()
}

// Last message the user really wrote in this step.
function userMessageIndex(messages) {
  for (let i = messages.length - 1; i >= 0; i -= 1) if (messages[i]?.source?.kind === 'user') return i
  return -1
}

function messagesOf(session) {
  try {
    return session?.deriveMessages?.() || []
  } catch {
    return []
  }
}

/** The previous user question and the assistant text after it. */
export function lastExchange(session) {
  const messages = messagesOf(session)
  const parts = []
  let messageId = null
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i]
    if (message?.role === 'assistant') parts.unshift(textOf(message))
    else if (message?.role === 'user' && message.source?.kind === 'user') {
      messageId = message.id ?? null
      break
    }
  }
  return { messageId, reply: parts.join('\n').slice(0, 24_000) }
}

function isSubagent(agent) {
  const header = agent?.session?.header
  return header?.origin === 'subagent' || (header?.delegationDepth || 0) > 0
}

function tokensOf(ctx, message, block) {
  try {
    const value = ctx.get?.('tokenMeter')?.estimateMessage?.(message)
    if (Number.isFinite(value)) return value
  } catch {}
  const cjk = (block.match(/[㐀-鿿]/g) || []).length
  return Math.ceil(cjk * 0.7 + (block.length - cjk) / 3.6)
}

export function createPreStepHandler({ ctx, service, confirm }) {
  const { store } = service
  return async (payload, next) => {
    const decision = await next()
    try {
      if (decision.kind !== 'enter' || Number(payload.step) !== 1 || payload.signal?.aborted) return decision
      if (isSubagent(payload.agent)) return decision
      if (decision.messages.some(message => message?.source?.kind === TABLE_SOURCE)) return decision
      const index = userMessageIndex(decision.messages)
      if (index < 0) return decision
      const message = decision.messages[index]
      const sessionId = payload.agent?.session?.id ?? payload.agent?.id ?? null

      const started = Date.now()
      const { messageId: previousMessageId, reply } = lastExchange(payload.agent?.session)
      const draft = await service.draft({ question: textOf(message), sessionId, reply, previousMessageId, signal: payload.signal })
      if (!draft.ok) {
        store.log({ event: 'skip', reason: draft.reason, sessionId })
        return decision
      }
      const computedMs = Date.now() - started

      let ruling = 'auto'
      if (draft.decision.needPopup) {
        ruling = await confirm.ask({ agent: payload.agent, evidence: service.evidence(draft), signal: payload.signal })
        if (ruling === 'aborted') return decision
        if (ruling === 'unattended') ruling = service.settings().unattended === 'accept' ? 'accept' : 'unattended'
        if (ruling === 'reject') await service.reject(draft)
        if (ruling !== 'accept') {
          store.log({ event: 'kept', ruling, sessionId, reason: draft.decision.reason, claimed: draft.reading.claimed, truth: draft.reading.truth })
          return decision
        }
      }

      const table = await service.commit(draft, { decision: ruling, messageId: message.id ?? null })
      if (!table || isEmptyTable(table)) return decision
      const block = formatTable(table, draft.lang === 'zh' ? 'zh' : 'en')
      const injected = {
        id: randomUUID(),
        role: 'user',
        source: { kind: TABLE_SOURCE, form: 'notice', summary: `table27 v${table.version} · ${draft.reading.truth}` },
        content: [{ type: 'text', text: block }]
      }
      store.log({
        event: 'table',
        sessionId,
        version: table.version,
        engine: draft.engine,
        ruling,
        reason: draft.decision.reason,
        score: draft.decision.change.score,
        claimed: draft.reading.claimed,
        truth: draft.reading.truth,
        differentiation: draft.differentiation,
        computedMs,
        waitedMs: Date.now() - started - computedMs,
        chars: block.length,
        tokens: tokensOf(ctx, injected, block)
      })
      return { ...decision, messages: [...decision.messages, injected] }
    } catch (error) {
      // A failed table must never cost the user an answer.
      store.log({ event: 'error', error: String(error?.stack || error) })
      return decision
    }
  }
}
