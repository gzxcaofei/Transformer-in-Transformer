// HTTP routes of the settings panel.
//
// They are registered on the host's web server (`ctx.webServer`, prefix
// mount) with `auth: "required"`, so the same Host/Origin fence and browser
// session that protect every other /api call apply here. Older hosts that only
// expose the connection service still get them through `connection.fetch`.

import { describeEvidence } from './confirm.js'
import { ExtractError, extractCorpus } from './extract.js'
import { createSessionList, readQuestions } from './sessions.js'
import { TableError } from './service.js'
import { saveSettings } from '../store/settings.js'
import { isEmptyTable } from '../core/table.js'

export const BASE = '/api/transformer-in-transformer'
const MAX_TEXT = 16 * 1024 * 1024
const MAX_FILE = 32 * 1024 * 1024
const MAX_BODY = Math.ceil(MAX_FILE * 4 / 3) + 1024 * 1024
const HISTORY_LIMIT = 80

const json = (value, status = 200) => Response.json(value, { status, headers: { 'cache-control': 'no-store' } })
const fail = (code, status) => json({ ok: false, code }, status)

const STATUS = {
  NO_SELECTION: 400, EMPTY_TEXT: 400, TOO_LARGE: 413, BAD_REQUEST: 400,
  NO_QUESTION: 422, NO_CONCEPT: 422, NOTHING_TO_ROLL_BACK: 409, EXPIRED: 409, STALE: 409,
  UNSUPPORTED_FILE: 415, EXTRACT_UNAVAILABLE: 422, EXTRACT_FAILED: 422,
  DOC_FAILED: 422, DOCX_EMPTY: 422, DOCX_BROKEN: 422
}

async function bodyOf(request) {
  const declared = Number(request.headers.get('content-length') || 0)
  if (declared > MAX_BODY) throw new TableError('TOO_LARGE')
  const text = await request.text()
  if (text.length > MAX_BODY) throw new TableError('TOO_LARGE')
  let value
  try {
    value = text ? JSON.parse(text) : {}
  } catch {
    throw new TableError('BAD_REQUEST')
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TableError('BAD_REQUEST')
  return value
}

const strings = value => (Array.isArray(value) ? [...new Set(value.filter(item => typeof item === 'string' && item))] : [])

export function createRoutes(ctx, { service, storageDir, srl = null }) {
  const { store } = service
  const sessions = createSessionList(ctx)

  const srlState = () => {
    const settings = service.settings()
    const status = srl?.status?.() || { state: 'stopped', endpoint: '', port: 8002, detail: '' }
    return { ...status, enabled: Boolean(settings.srl) }
  }

  async function state({ fresh }) {
    const settings = service.settings()
    const turns = store.turns()
    const perSession = new Map()
    for (const turn of turns) if (turn.sessionId) perSession.set(turn.sessionId, (perSession.get(turn.sessionId) || 0) + 1)
    const rows = await sessions.list({ fresh })
    if (fresh && rows.length === 0) store.log({ event: 'sessions-empty' })
    const table = store.loadTable()
    return {
      ok: true,
      version: table.version,
      empty: isEmptyTable(table),
      // Only sessions that still exist and contain a question are selectable.
      sessions: rows.map(row => ({ ...row, turns: perSession.get(row.id) || 0 })),
      srl: srlState(),
      files: store.corpus().map(({ id, name, at, sentences, enabled }) => ({ id, name, at, sentences, enabled })),
      versions: turns.slice(-HISTORY_LIMIT).map((turn, i, list) => {
        const version = turns.length - list.length + i + 1
        return { version, at: turn.at, question: turn.question.slice(0, 80), claimed: turn.reading?.claimed, truth: turn.reading?.truth, current: version === table.version }
      }).reverse(),
      action: store.lastAction()
    }
  }

  const locale = request => (/^zh/i.test(new URL(request.url).searchParams.get('lang') || 'zh') ? 'zh' : 'en')
  const withCard = (result, request) => (result.confirm
    ? { ...result, confirm: { id: result.confirm.id, card: describeEvidence(result.confirm.evidence, locale(request)) } }
    : result)

  const handlers = {
    'GET state': async request => json(await state({ fresh: new URL(request.url).searchParams.get('fresh') === '1' })),
    'POST srl': async request => {
      const body = await bodyOf(request)
      if (typeof body.enabled !== 'boolean') return fail('BAD_REQUEST', 400)
      if (!srl) return fail('SRL_UNAVAILABLE', 500)
      saveSettings(storageDir, { srl: body.enabled ? 'nltp-stanza' : null })
      if (body.enabled) void srl.start()
      else await srl.stop()
      return json({ ok: true, srl: srlState() })
    },
    // Polled by the panel while the service is installing or starting. The path
    // must differ from "POST srl": the host keys routes by their exact path.
    'GET srl-state': async () => json({ ok: true, srl: srlState() }),
    'POST update': async request => {
      const body = await bodyOf(request)
      const ids = strings(body.sessions)
      const loaded = []
      for (const id of ids) {
        let questions = []
        try {
          questions = await readQuestions(ctx, id)
        } catch (error) {
          store.log({ event: 'session-unreadable', id, error: String(error?.message || error) })
        }
        loaded.push({ id, questions })
      }
      // An uploaded file is parsed for this update only; nothing is kept.
      let text = null
      if (typeof body.text === 'string') text = body.text
      else if (typeof body.data === 'string') {
        const bytes = Buffer.from(body.data, 'base64')
        if (!bytes.length) return fail('EMPTY_TEXT', 400)
        if (bytes.length > MAX_FILE) return fail('TOO_LARGE', 413)
        try {
          text = await extractCorpus(String(body.name || 'text'), bytes)
        } catch (error) {
          if (error instanceof ExtractError) return fail(error.code, STATUS[error.code] || 422)
          throw error
        }
      }
      if (text !== null && text.length > MAX_TEXT) return fail('TOO_LARGE', 413)
      const texts = typeof text === 'string' && text.trim() ? [{ name: String(body.name || 'text'), text }] : []
      return json(withCard(await service.update({ sessions: loaded, files: strings(body.files), texts }), request))
    },
    'POST confirm': async request => {
      const body = await bodyOf(request)
      return json(await service.confirm(String(body.id || ''), body.accept === true))
    },
    'POST rollback': async request => {
      const body = await bodyOf(request)
      const version = Number.isInteger(body.version) && body.version >= 0 ? body.version : null
      return json(await service.rollback({ sessions: strings(body.sessions), files: strings(body.files), version }))
    },
    'POST reset': async request => {
      await bodyOf(request)
      return json(await service.reset())
    }
  }

  return Object.entries(handlers).map(([key, handler]) => {
    const [method, name] = key.split(' ')
    return {
      path: `${BASE}/${name}`,
      methods: [method],
      requestBody: 'buffered',
      fetch: async request => {
        try {
          return await handler(request)
        } catch (error) {
          if (error instanceof TableError || (error instanceof Error && STATUS[error.message])) {
            const code = error.code || error.message
            return fail(code, STATUS[code] || 400)
          }
          store.log({ event: 'route-error', route: name, error: String(error?.stack || error) })
          return fail('INTERNAL', 500)
        }
      }
    }
  })
}
