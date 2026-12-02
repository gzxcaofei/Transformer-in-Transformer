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
  // Outermost listener: the table closes the input after every other context.
  ctx.on('agent/pre-step', createPreStepHandler({ ctx, service, confirm: createConfirm(ctx) }), true)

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

  // The panel routes follow the connection service: they appear when it mounts
  // and go when it goes. Without a browser carrier the kernel still runs.
  const mounted = new Set()
  const mount = scope => {
    try {
      const connection = scope?.connection ?? (typeof scope?.get === 'function' ? scope.get('connection') : null)
      if (!connection?.fetch?.register) return false
      let added = 0
      for (const route of createRoutes(scope, { service, storageDir, srl })) {
        const key = `${route.methods?.[0] || 'GET'} ${route.path}`
        if (mounted.has(key)) continue
        mounted.add(key)
        added += 1
        if (typeof scope.effect === 'function') scope.effect(() => connection.fetch.register(route), `transformer-in-transformer: ${route.path}`)
        else connection.fetch.register(route)
      }
      if (added) store.log({ event: 'routes-mounted', count: mounted.size })
      return true
    } catch (error) {
      store.log({ event: 'routes-failed', error: String(error?.message || error) })
      return false
    }
  }
  if (typeof ctx.inject === 'function') ctx.inject(['connection'], uiCtx => { mount(uiCtx) })
  else store.log({ event: 'routes-unavailable', reason: 'ctx.inject is missing' })
  // Cordis announces late services; catch the connection service whenever it appears.
  if (typeof ctx.on === 'function') ctx.on('internal/service', (name, value) => { if (name === 'connection') mount(value) })
  // Already composed (plugins can be loaded after the carrier).
  mount(ctx)
}
