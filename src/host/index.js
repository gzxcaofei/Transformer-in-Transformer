import os from 'node:os'
import path from 'node:path'
import { makeStore } from '../store/store.js'
import { loadSettings } from '../store/settings.js'
import { registerNltpStanzaHttpProvider } from '../semantic/srl.js'
import { createConfirm } from './confirm.js'
import { createPreStepHandler } from './pre-step.js'
import { createRoutes } from './routes.js'
import { createService } from './service.js'
import { createSrlService } from './srl-service.js'

export function apply(ctx, config) {
  const options = config || {}
  const storageDir = path.resolve(options.storageDir || path.join(os.homedir(), '.dsh-dialectic'))
  const store = makeStore(storageDir)
  store.ensure()
  const moved = store.migrate()
  if (moved) store.log({ event: 'migrated', files: moved })
  // Texts are used for one update and never kept; drop anything older builds stored.
  const dropped = store.clearCorpus()
  if (dropped) store.log({ event: 'corpus-cleared', files: dropped })

  const endpoint = options.srlEndpoint || process.env.DIALECTIC_SRL_URL || 'http://127.0.0.1:8002'
  const dispose = registerNltpStanzaHttpProvider({ endpoint })
  if (typeof ctx.effect === 'function') ctx.effect(() => dispose, 'transformer-in-transformer: syntax provider')

  const srl = createSrlService({
    storageDir,
    endpoint,
    venv: options.srlVenv || process.env.DIALECTIC_VENV,
    log: event => store.log(event)
  })
  if (typeof ctx.effect === 'function') ctx.effect(() => srl.dispose, 'transformer-in-transformer: syntax service')

  const settings = loadSettings(storageDir)
  if (settings.srl) void srl.start()

  const service = createService({ store, storageDir })
  // The ruling dialog lives on the host's question channel. Resolve it the way
  // the routes resolve the connection: ctx.get() throws without inject.
  let questions = null
  if (typeof ctx.inject === 'function') {
    try { ctx.inject(['userQuestions'], uiCtx => {
      questions = uiCtx?.userQuestions ?? null
      store.log({ event: questions ? 'questions-ready' : 'questions-missing' })
    }) } catch (error) {
      store.log({ event: 'questions-unavailable', reason: String(error?.message || error) })
    }
  }
  const confirm = createConfirm(ctx, () => questions)
  // Outermost listener: the table closes the input after every other context.
  ctx.on('agent/pre-step', createPreStepHandler({ ctx, service, confirm }), true)

  // A deleted conversation leaves the memory with it. Disposal also happens
  // when a session is merely unloaded or the app shuts down, so only reclaim
  // after the session is really gone from storage.
  if (typeof ctx.on === 'function') {
    ctx.on('session/disposed', session => {
      const id = typeof session === 'string'
        ? session
        : session?.id ?? session?.session?.id ?? session?.header?.id
      if (!id) return
      const timer = setTimeout(() => { void reclaim(id) }, 3000)
      if (typeof timer?.unref === 'function') timer.unref()
    })
  }

  async function reclaim(id) {
    try {
      const query = ctx.get?.('sessionQuery')
      if (!query) return
      // Two independent probes; a session that is only unloaded still answers both.
      let gone = false
      if (typeof query.inspectSession === 'function') {
        let alive = false
        try { await query.inspectSession(id, () => { alive = true }) } catch {}
        if (alive) return
        gone = true
      }
      if (typeof query.listSessions === 'function') {
        const rows = await query.listSessions().catch(() => null)
        if (Array.isArray(rows)) {
          if (rows.some(record => record?.header?.id === id)) return
          gone = true
        }
      }
      // No readable index at all: refuse to guess, or every unload would wipe memory.
      if (!gone) return
      // Nothing written by this session: nothing to reclaim.
      if (!store.turns().some(turn => turn.sessionId === id)) return
      const result = await service.rollback({ sessions: [id], files: [] })
      store.log({ event: 'session-reclaimed', id, version: result?.action?.version })
    } catch (error) {
      store.log({ event: 'session-reclaim-failed', id, error: String(error?.message || error) })
    }
  }

  // The panel routes are exact paths on the host web server, auth required --
  // the shape 0.6 shipped and this host serves. The connection registry is
  // kept only for hosts that predate webServer.
  const readBody = req => new Promise((resolve, reject) => {
    const chunks = []
    req.on('data', chunk => chunks.push(chunk))
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
  const reply = (res, status, headers, body) => {
    try {
      res.statusCode = status
      for (const [name, value] of Object.entries(headers)) res.setHeader(name, value)
      res.end(body)
    } catch {}
  }
  let webMounted = false
  const mountWeb = scope => {
    const server = scope?.webServer
    if (!server || typeof server.register !== 'function' || webMounted) return false
    let routes = []
    try { routes = createRoutes(scope, { service, storageDir, srl }) } catch (error) {
      store.log({ event: 'routes-failed', transport: 'webServer', error: String(error?.message || error) })
      return false
    }
    const handlerFor = route => async (req, res) => {
      try {
        const url = new URL(req.url || route.path, 'http://localhost')
        const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await readBody(req)
        const headers = new Headers()
        for (const [name, value] of Object.entries(req.headers || {})) {
          if (value === undefined || value === null) continue
          headers.set(name, Array.isArray(value) ? value.join(', ') : String(value))
        }
        const request = new Request(url, { method: req.method, headers, ...(body === undefined ? {} : { body }) })
        const response = await route.fetch(request)
        const text = await response.text()
        const out = { 'content-type': response.headers.get('content-type') || 'application/json' }
        const cache = response.headers.get('cache-control')
        if (cache) out['cache-control'] = cache
        reply(res, response.status, out, text)
      } catch (error) {
        store.log({ event: 'route-error', handler: 'webServer', error: String(error?.stack || error) })
        reply(res, 500, { 'content-type': 'application/json' }, JSON.stringify({ ok: false, code: 'INTERNAL' }))
      }
    }
    let added = 0
    const disposers = []
    for (const route of routes) {
      try {
        // Register directly: an effect owned by an injected scope can be disposed
        // as soon as the callback returns, leaving the table empty.
        disposers.push(server.register({ kind: 'exact', path: route.path, auth: 'required', handler: handlerFor(route) }))
        added += 1
      } catch (error) {
        store.log({ event: 'route-failed', path: route.path, error: String(error?.message || error) })
      }
    }
    if (typeof ctx.on === 'function') {
      ctx.on('dispose', () => { for (const dispose of disposers) { try { dispose() } catch {} } })
    }
    webMounted = added > 0
    if (webMounted) store.log({ event: 'routes-mounted', transport: 'webServer', count: added })
    return webMounted
  }
  if (typeof ctx.inject === 'function') {
    try { ctx.inject(['webServer'], uiCtx => { mountWeb(uiCtx) }) } catch (error) {
      store.log({ event: 'routes-unavailable', transport: 'webServer', reason: String(error?.message || error) })
    }
  }
  if (typeof ctx.on === 'function') ctx.on('internal/service', (name, value) => { if (name === 'webServer') mountWeb(value) })

  const mounted = new Set()
  const mount = scope => {
    // The web server already serves the same routes; do not double-register.
    if (webMounted) return true
    let connection = null
    try {
      connection = scope?.connection ?? (typeof scope?.get === 'function' ? scope.get('connection') : null)
    } catch (error) {
      // ctx.get() without inject throws by design; the carrier is not here yet.
      store.log({ event: 'routes-unavailable', reason: String(error?.message || error) })
      return false
    }
    if (!connection?.fetch?.register) return false
    let added = 0
    for (const route of createRoutes(scope, { service, storageDir, srl })) {
      const key = `${route.methods?.[0] || 'GET'} ${route.path}`
      if (mounted.has(key)) continue
      try {
        const register = () => connection.fetch.register(route)
        if (typeof scope.effect === 'function') scope.effect(register, `transformer-in-transformer: ${route.path}`)
        else register()
        mounted.add(key)
        added += 1
      } catch (error) {
        // One route the host refuses must not hide the others from the panel.
        store.log({ event: 'route-failed', path: route.path, error: String(error?.message || error) })
      }
    }
    if (added) store.log({ event: 'routes-mounted', count: mounted.size })
    return true
  }
  if (typeof ctx.inject === 'function') ctx.inject(['connection'], uiCtx => { mount(uiCtx) })
  else store.log({ event: 'routes-unavailable', reason: 'ctx.inject is missing' })
  // Cordis announces late services; a plain ctx.connection access throws without
  // inject, so the connection service arrives through the callback or this event only.
  if (typeof ctx.on === 'function') ctx.on('internal/service', (name, value) => { if (name === 'connection') mount(value) })
}
