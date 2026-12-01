import os from 'node:os'
import path from 'node:path'
import { makeStore } from '../store/store.js'
import { registerNltpStanzaHttpProvider } from '../semantic/http-providers.js'
import { createPreStepHandler } from './pre-step.js'
import { registerUiRoutes } from './ui-routes.js'

export function apply(ctx, config) {
  config = config || {}
  // 可移植默认：没有配置 storageDir 时落在 ~/.dsh-dialectic，而不是进程 cwd。
  const storageDir = config.storageDir || path.join(os.homedir(), '.dsh-dialectic')
  const cfg = { ...config, storageDir }
  const store = makeStore(storageDir)
  // Built-in replaceable SRL provider; selected in .dsh-dialectic/settings.json.
  registerNltpStanzaHttpProvider()
  const registerUi = (uiCtx) => registerUiRoutes(uiCtx, cfg, store)
  if (typeof ctx.inject === 'function') {
    // webServer may mount after this plugin; wait for the service instead of
    // checking ctx.get() once during apply (which leaves a 404 API).
    ctx.inject(['webServer'], registerUi)
  } else {
    const webServer = typeof ctx.get === 'function' ? ctx.get('webServer') : null
    if (webServer) registerUi(ctx)
  }
  if (typeof ctx.on === 'function') {
    ctx.on('agent/pre-step', createPreStepHandler({ ctx, config: cfg, store }))
  }
}
