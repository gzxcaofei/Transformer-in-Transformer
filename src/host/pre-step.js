import { randomUUID } from 'node:crypto'
import { loadSettings } from '../store/settings.js'
import { executeTable, table27 } from './table-service.js'
import { skipPending } from './pending.js'

import { TABLE_SOURCE, cleanQuestion, isMetaQuestion } from '../core/meta.js'

const TABLE_MARKER = '[table27'

function textOf(message) {
  return (message?.content || [])
    .filter(block => block?.type === 'text')
    .map(block => String(block.text || ''))
    .join('\n')
    .trim()
}

function findUserMessage(messages) {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i]?.source?.kind === 'user') return i
  }
  return -1
}

function estimateText(text) {
  const cjk = (String(text).match(/[\u3400-\u9fff]/g) || []).length
  const latin = (String(text).match(/[A-Za-z0-9_]+/g) || []).length
  return cjk + Math.ceil(text.length / 8) + latin
}

function formatTable(matrix) {
  const cells = table27(matrix)
  const lines = [`[table27 v${matrix?.version || 0}]`]
  for (const circle of ['question', 'memory', 'presentation']) {
    for (const ring of ['check', 'answer', 'derive']) {
      for (const col of ['X', 'E', 'M']) {
        const cell = cells?.[circle]?.[ring]?.[col]
        if (!cell) continue
        lines.push(`${circle}|${ring}|${col}|${cell.key}=${JSON.stringify(String(cell.value ?? ''))}`)
      }
    }
  }
  return lines.join('\n')
}

async function waitForPending(store, signal, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs
  while (store.loadPending() && Date.now() < deadline) {
    if (signal?.aborted) break
    await new Promise(resolve => setTimeout(resolve, 200))
  }
  if (store.loadPending()) {
    skipPending(store)
    return 'timeout-skip'
  }
  return 'resolved'
}

function safeLog(store, value) {
  try {
    store.appendJsonl(store.root + '/telemetry.jsonl', value)
  } catch {
    // Telemetry must never block the model step.
  }
}

export function createPreStepHandler({ ctx, config, store }) {
  return async (payload, next) => {
    const settings = loadSettings(config.storageDir)
    if (!settings.enabled) return next()
    if (Number(payload.step) !== 1) return next()

    const decision = await next()
    if (decision.kind === 'reject' || payload.signal?.aborted) return decision
    if (decision.messages.some(message => message?.source?.kind === TABLE_SOURCE)) return decision

    const index = findUserMessage(decision.messages)
    if (index < 0) return decision
    const raw = textOf(decision.messages[index])
    if (raw.includes(TABLE_MARKER)) return decision
    const question = cleanQuestion(raw)
    if (!question) return decision
    if (isMetaQuestion(question)) {
      safeLog(store, {
        at: new Date().toISOString(),
        sessionId: payload.agent?.id || null,
        skipped: 'meta-question',
        question
      })
      return decision
    }

    let result
    try {
      result = await executeTable({
        store,
        config,
        question,
        sessionId: payload.agent?.id || null,
        topK: settings.topK || 6
      })
    } catch (error) {
      safeLog(store, {
        at: new Date().toISOString(),
        sessionId: payload.agent?.id || null,
        ok: false,
        error: String(error?.message || error)
      })
      return decision
    }
    if (!result.ok) {
      safeLog(store, {
        at: new Date().toISOString(),
        sessionId: payload.agent?.id || null,
        ok: false,
        error: result.error || 'table build failed'
      })
      return decision
    }

    let confirmation = 'none'
    if (result.needPopup) {
      confirmation = await waitForPending(store, payload.signal, 30000)
    }

    let matrix
    try {
      matrix = store.loadMatrix()
    } catch {
      return decision
    }
    if (!matrix) return decision
    const block = formatTable(matrix)
    if (!block || block === `[table27 v${matrix.version || 0}]`) return decision

    const injected = {
      id: randomUUID(),
      role: 'user',
      source: {
        kind: TABLE_SOURCE,
        form: 'notice',
        summary: `记忆表 v${matrix.version || 0} 已更新`
      },
      content: [{ type: 'text', text: block }]
    }
    const messages = decision.messages.slice()
    messages.splice(index + 1, 0, injected)
    let injectedTokens = null
    try {
      const meter = typeof ctx.get === 'function' ? ctx.get('tokenMeter') : null
      injectedTokens = meter?.estimateMessage?.(injected) ?? estimateText(block)
    } catch {
      injectedTokens = estimateText(block)
    }
    safeLog(store, {
      at: new Date().toISOString(),
      sessionId: payload.agent?.id || null,
      question,
      tableId: result.tableId,
      needPopup: result.needPopup,
      reason: result.reason,
      confirmation,
      injectedTokens,
      injectedChars: block.length,
      matrixVersion: matrix.version
    })
    return { ...decision, messages }
  }
}
