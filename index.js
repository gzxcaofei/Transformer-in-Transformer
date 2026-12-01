import { apply } from './src/host/index.js'

export { apply }

export const name = 'dialectic-audit'

// The plugin is event-driven: no model tools, no system-prompt section.
// Only the optional Web UI needs a service.
export const inject = []

// Extension interface: replace the lexical similarity / SRL implementation.
export { registerLexicalProvider, listLexicalProviders } from './src/semantic/lexical.js'
export { registerSrlProvider, listSrlProviders } from './src/semantic/srl.js'

// Built-in SRL HTTP provider (N-LTP/Stanza router).
export {
  registerHttpSrlProvider,
  registerNltpStanzaHttpProvider
} from './src/semantic/http-providers.js'
