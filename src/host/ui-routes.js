import { loadSettings, saveSettings } from '../store/settings.js'
import { confirmPending } from './pending.js'
import { executeTable } from './table-service.js'
import { chunkText } from '../core/text.js'
import { emptyMatrix } from '../core/matrix.js'
import { META_QUESTION, cleanQuestion } from '../core/meta.js'

function send(res, status, value) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(value))
}

async function readBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  if (!chunks.length) return {}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

function textOfMessage(message) {
  return (message?.content || [])
    .filter(block => block?.type === 'text')
    .map(block => String(block.text || ''))
    .join('\n')
    .trim()
}

function lastUserQuestion(session) {
  let messages = []
  try {
    messages = session?.deriveMessages?.() || []
  } catch {
    messages = []
  }
  let fallback = ''
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i]
    if (message?.role !== 'user' || message.source?.kind !== 'user') continue
    const clean = cleanQuestion(textOfMessage(message))
    if (!clean) continue
    if (!fallback) fallback = clean
    if (!META_QUESTION.test(clean)) return clean
  }
  return fallback
}

function titleOf(ctx, session) {
  try {
    return ctx.get('sessionTitle')?.get?.(session)?.title || ''
  } catch {
    return ''
  }
}

function liveSessions(ctx) {
  const store = typeof ctx.get === 'function' ? ctx.get('sessions') : null
  const ids = new Set()
  for (const session of store?.list?.() || []) ids.add(session.id)
  const agents = typeof ctx.get === 'function' ? ctx.get('agents') : null
  for (const agent of agents?.list?.() || []) {
    if (agent?.id) ids.add(agent.id)
  }
  return [...ids]
    .map(id => store?.get?.(id))
    .filter(Boolean)
}

async function sessionSummary(ctx) {
  const summaries = []
  const seen = new Set()
  for (const session of liveSessions(ctx)) {
    if (session?.header?.origin === 'subagent') continue
    try {
      summaries.push({
        id: session.id,
        live: true,
        title: titleOf(ctx, session),
        question: lastUserQuestion(session),
        createdAt: session.header?.createdAt || null
      })
      seen.add(session.id)
    } catch {}
  }

  const query = typeof ctx.get === 'function' ? ctx.get('sessionQuery') : null
  if (query?.listSessions) {
    try {
      const records = await query.listSessions()
      for (const record of records.slice(0, 30)) {
        const id = record?.header?.id
        if (!id || seen.has(id) || record.header?.origin === 'subagent') continue
        let title = ''
        try {
          title = (await query.readTitle?.(id))?.title || ''
        } catch {}
        summaries.push({
          id,
          live: false,
          title,
          question: '',
          createdAt: record.header?.createdAt || null
        })
        seen.add(id)
      }
    } catch {}
  }

  return summaries.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
}

function historySummary(store) {
  return store.readHistory().slice(-80).map(item => ({
    version: item.version,
    at: item.at,
    tableId: item.tableId,
    sessionId: item.sessionId || null,
    question: item.question,
    mode: item.mode,
    trueTopic: item.topicRole?.true_topic || null,
    claimedTopic: item.topicRole?.claimed_topic || null
  }))
}

function kbSummary(store) {
  return store.readKbHistory().slice(-40).map(item => ({
    version: item.version,
    at: item.at,
    source: item.kb?.source || item.source || 'uploaded-text',
    chunks: (item.kb?.chunks || []).length
  }))
}

function restoreHistory(store, snapshot) {
  if (!snapshot) return false
  store.saveMatrix(snapshot.matrix)
  if (snapshot.table) {
    store.saveTable(snapshot.table)
  } else {
    const cells = { check: {}, answer: {}, derive: {} }
    for (const cell of snapshot.matrix?.cells || []) {
      if (cell.circle !== 'question') continue
      cells[cell.ring] = cells[cell.ring] || {}
      cells[cell.ring][cell.col] = {
        term: cell.value,
        related: [],
        role: cell.role,
        concept_id: cell.concept_id,
        source: cell.source,
        confidence: cell.confidence
      }
    }
    store.saveTable({
      tableId: snapshot.tableId,
      question: snapshot.question,
      createdAt: new Date().toISOString(),
      cells
    })
  }
  if (snapshot.topicRole) {
    store.appendMemory({
      at: new Date().toISOString(),
      ...snapshot.topicRole,
      source: 'rollback',
      restoredFrom: snapshot.version
    })
  }
  return true
}

async function resolveSessionQuestion(ctx, sessionId) {
  const live = typeof ctx.get === 'function' ? ctx.get('sessions')?.get?.(sessionId) : null
  if (live) return lastUserQuestion(live) || titleOf(ctx, live)
  const query = typeof ctx.get === 'function' ? ctx.get('sessionQuery') : null
  if (query?.inspectSession) {
    try {
      const question = await query.inspectSession(sessionId, session => lastUserQuestion(session))
      if (question) return question
    } catch {}
  }
  return ''
}

function latestHistoryForSession(store, sessionId) {
  return store.readHistory()
    .filter(item => item.sessionId === sessionId)
    .pop() || null
}

export function registerUiRoutes(ctx, config, store) {
  const base = '/api/dialectic-audit'
  const webServer = typeof ctx.get === 'function' ? ctx.get('webServer') : null
  if (!webServer) return
  let sessionCache = []
  let sessionCacheAt = 0
  let stateLogged = false

  async function currentSessions() {
    if (Date.now() - sessionCacheAt < 10000) return sessionCache
    sessionCache = await sessionSummary(ctx)
    sessionCacheAt = Date.now()
    return sessionCache
  }

  const state = async (req, res) => {
    if (req.method !== 'GET') return send(res, 405, { ok: false, error: 'method not allowed' })
    const settings = loadSettings(config.storageDir)
    const pending = store.loadPending()
    const sessions = await currentSessions()
    if (!stateLogged) {
      stateLogged = true
      try {
        store.appendJsonl(store.root + '/telemetry.jsonl', {
          at: new Date().toISOString(),
          event: 'state-first',
          sessions: sessions.length,
          files: store.readKbHistory().length
        })
      } catch {}
    }
    return send(res, 200, {
      ok: true,
      enabled: Boolean(settings.enabled),
      settings,
      sessions,
      history: historySummary(store),
      kbHistory: kbSummary(store),
      lastAction: store.loadLastAction(),
      pending: pending
        ? {
            tableId: pending.tableId,
            question: pending.question,
            needPopup: pending.needPopup,
            reason: pending.reason,
            change: pending.change
          }
        : null
    })
  }

  const upload = async (req, res) => {
    if (req.method !== 'POST') return send(res, 405, { ok: false, error: 'method not allowed' })
    try {
      const body = await readBody(req)
      const text = String(body.text || '')
      if (!text.trim()) return send(res, 400, { ok: false, error: 'empty text' })
      const chunks = chunkText(text, 900)
      const kb = {
        source: body.name || 'uploaded-text',
        chunks,
        model: 'lexical-v1',
        attachedAt: new Date().toISOString()
      }
      store.saveKb(kb)
      const version = (store.readKbHistory().length || 0) + 1
      store.appendKbHistory({ at: kb.attachedAt, version, kb })
      return send(res, 200, { ok: true, source: kb.source, chunks: chunks.length, version })
    } catch (error) {
      return send(res, 400, { ok: false, error: String(error?.message || error) })
    }
  }

  const update = async (req, res) => {
    if (req.method !== 'POST') return send(res, 405, { ok: false, error: 'method not allowed' })
    try {
      const body = await readBody(req)
      const items = Array.isArray(body.items) ? body.items.map(String) : []
      if (items.length === 0) return send(res, 400, { ok: false, error: 'no selection' })

      const questions = []
      let sessionId = null
      const fileChunks = []
      const fileNames = []
      for (const item of items) {
        const [kind, raw] = item.split(':', 2)
        if (kind === 'session') {
          const question = await resolveSessionQuestion(ctx, raw)
          if (!question) continue
          questions.push(question)
          if (!sessionId) sessionId = raw
        } else if (kind === 'history') {
          const snapshot = store.loadHistoryVersion(Number(raw))
          if (!snapshot?.question) continue
          questions.push(snapshot.question)
          if (!sessionId && snapshot.sessionId) sessionId = snapshot.sessionId
        } else if (kind === 'file') {
          const entry = store.loadKbVersion(Number(raw))
          if (!entry?.kb) continue
          fileChunks.push(...(entry.kb.chunks || []))
          fileNames.push(entry.kb.source || `file-${raw}`)
        }
      }

      let question = questions.join('\n\n').trim()
      if (!question && fileChunks.length > 0) question = fileChunks.join('\n').trim()
      if (!question) return send(res, 409, { ok: false, error: 'selection has no question text' })

      const kb = fileChunks.length > 0
        ? { source: fileNames.join(', '), chunks: fileChunks }
        : null
      const result = await executeTable({
        store,
        config,
        question,
        sessionId,
        topK: 6,
        kb
      })
      if (!result.ok) return send(res, 422, { ok: false, error: result.error || 'table build failed' })
      const at = new Date().toISOString()
      const lastAction = {
        at,
        kind: result.needPopup ? 'update-pending' : 'update',
        label: `${questions.length} 个会话 / ${fileNames.length} 个文件`
      }
      store.saveLastAction(lastAction)
      return send(res, 200, {
        ok: result.ok,
        needPopup: Boolean(result.needPopup),
        reason: result.reason,
        change: result.change,
        error: result.error,
        at,
        lastAction
      })
    } catch (error) {
      return send(res, 400, { ok: false, error: String(error?.message || error) })
    }
  }

  const confirm = async (req, res) => {
    if (req.method !== 'POST') return send(res, 405, { ok: false, error: 'method not allowed' })
    try {
      const body = await readBody(req)
      const result = confirmPending(store, body.action === 'skip' ? 'skip' : 'record')
      if (result.ok) {
        const at = new Date().toISOString()
        const lastAction = {
          at,
          kind: body.action === 'skip' ? 'skip' : 'update',
          label: body.action === 'skip' ? '取消写入' : '确认写入'
        }
        store.saveLastAction(lastAction)
        return send(res, 200, { ...result, at, lastAction })
      }
      return send(res, 409, result)
    } catch (error) {
      return send(res, 400, { ok: false, error: String(error?.message || error) })
    }
  }

  const rollback = async (req, res) => {
    if (req.method !== 'POST') return send(res, 405, { ok: false, error: 'method not allowed' })
    try {
      const body = await readBody(req)
      const items = Array.isArray(body.items)
        ? body.items.map(String)
        : (body.version !== undefined ? [`history:${Number(body.version)}`] : [])
      if (items.length === 0) return send(res, 400, { ok: false, error: 'no selection' })

      let restored = 0
      for (const item of items) {
        const [kind, raw] = item.split(':', 2)
        if (kind === 'history') {
          if (restoreHistory(store, store.loadHistoryVersion(Number(raw)))) restored += 1
        } else if (kind === 'session') {
          if (restoreHistory(store, latestHistoryForSession(store, raw))) restored += 1
        } else if (kind === 'file') {
          if (store.restoreKbVersion(Number(raw))) restored += 1
        }
      }
      if (restored === 0) return send(res, 404, { ok: false, error: 'nothing to restore' })
      store.clearPending()
      const at = new Date().toISOString()
      const lastAction = { at, kind: 'rollback', label: `${restored} 项` }
      store.saveLastAction(lastAction)
      return send(res, 200, { ok: true, at, restored, lastAction })
    } catch (error) {
      return send(res, 400, { ok: false, error: String(error?.message || error) })
    }
  }

  const reset = async (req, res) => {
    if (req.method !== 'POST') return send(res, 405, { ok: false, error: 'method not allowed' })
    try {
      store.reset()
      store.saveMatrix(emptyMatrix())
      const at = new Date().toISOString()
      const lastAction = { at, kind: 'init', label: '初始化' }
      store.saveLastAction(lastAction)
      return send(res, 200, { ok: true, at, lastAction })
    } catch (error) {
      return send(res, 400, { ok: false, error: String(error?.message || error) })
    }
  }

  const settings = async (req, res) => {
    if (req.method !== 'POST') return send(res, 405, { ok: false, error: 'method not allowed' })
    try {
      const body = await readBody(req)
      const current = loadSettings(config.storageDir)
      const patch = {}
      if (typeof body.enabled === 'boolean') patch.enabled = body.enabled
      if (body.inversion && typeof body.inversion === 'object') {
        patch.inversion = {
          subjectShareMin: Number(body.inversion.subjectShareMin ?? current.inversion.subjectShareMin),
          relationConfidenceMin: Number(body.inversion.relationConfidenceMin ?? current.inversion.relationConfidenceMin)
        }
      }
      if (body.topK !== undefined) patch.topK = Math.max(1, Math.min(20, Number(body.topK) || current.topK))
      const next = saveSettings(config.storageDir, patch)
      return send(res, 200, { ok: true, enabled: next.enabled, settings: next })
    } catch (error) {
      return send(res, 400, { ok: false, error: String(error?.message || error) })
    }
  }

  const route = (definition) => {
    if (typeof ctx.effect === 'function') {
      ctx.effect(() => webServer.register(definition))
      return
    }
    const dispose = webServer.register(definition)
    if (typeof ctx.on === 'function') ctx.on('dispose', dispose)
  }
  route({ kind: 'exact', path: `${base}/state`, handler: state })
  route({ kind: 'exact', path: `${base}/kb`, handler: upload })
  route({ kind: 'exact', path: `${base}/update`, handler: update })
  route({ kind: 'exact', path: `${base}/confirm`, handler: confirm })
  route({ kind: 'exact', path: `${base}/rollback`, handler: rollback })
  route({ kind: 'exact', path: `${base}/reset`, handler: reset })
  route({ kind: 'exact', path: `${base}/settings`, handler: settings })
  try {
    store.appendJsonl(store.root + '/telemetry.jsonl', {
      at: new Date().toISOString(),
      event: 'ui-routes-registered',
      origin: typeof webServer.getOrigin === 'function' ? webServer.getOrigin() : null
    })
  } catch {}
}
