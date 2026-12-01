// Built-in HTTP SRL providers. The workflow never changes; only the provider
// behind the SRL stage changes.

import { registerSrlProvider } from './srl.js'

export function registerHttpSrlProvider({
  name = 'nltp',
  endpoint = 'http://127.0.0.1:8002/analyze'
} = {}) {
  return registerSrlProvider(name, {
    name,
    analyze: async (payload) => {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(20000)
      })
      if (!res.ok) throw new Error(`SRL service HTTP ${res.status}`)
      return res.json()
    }
  })
}

// Default multilingual SRL router: N-LTP for Chinese, Stanza for German/English.
export function registerNltpStanzaHttpProvider({
  name = 'nltp-stanza',
  nltpEndpoint = 'http://127.0.0.1:8002/analyze',
  stanzaEndpoint = 'http://127.0.0.1:8002/analyze'
} = {}) {
  return registerSrlProvider(name, {
    name,
    analyze: async (payload) => {
      const chinese = /[\u4e00-\u9fff]/.test(payload.text || '')
      const endpoint = chinese ? nltpEndpoint : stanzaEndpoint
      const engine = chinese ? 'nltp' : 'stanza'
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...payload, engine }),
        signal: AbortSignal.timeout(20000)
      })
      if (!res.ok) throw new Error(`${engine} SRL service HTTP ${res.status}`)
      return { engine, ...(await res.json()) }
    }
  })
}
