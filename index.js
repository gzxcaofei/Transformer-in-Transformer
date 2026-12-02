import { apply } from './src/host/index.js'

export { apply }

export const name = 'transformer-in-transformer'

// Event-driven kernel: no model tool, no prompt section, no required service.
export const inject = []

// The workflow is fixed; only the syntax engine behind it can be replaced.
export { registerSrlProvider, listSrlProviders, registerNltpStanzaHttpProvider } from './src/semantic/srl.js'
