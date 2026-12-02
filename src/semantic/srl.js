// Syntax providers. The workflow is fixed; only the engine behind the syntax
// stage can be replaced.
//
//   analyze({ text, lang, signal }) -> {
//     engine,
//     sentences: [{ text, tokens: [{ id, text, upos, deprel, head }], srl?: [{ predicate, arguments: [{ type, beg, end }] }] }]
//   }
//
// A provider that is missing, slow or broken never blocks a question: the
// built-in parser answers instead, and the provider rests before it is tried
// again.

const providers = new Map()
const resting = new Map()
const REST_MS = 60_000
const BUDGET_MS = 4_000

export function registerSrlProvider(name, provider) {
  if (!name || typeof name !== 'string') throw new Error('provider name is required')
  if (!provider || typeof provider.analyze !== 'function') throw new Error('provider.analyze is required')
  providers.set(name, { name, analyze: provider.analyze, warm: provider.warm })
  for (const key of [...resting.keys()]) if (key.startsWith(`${name}:`)) resting.delete(key)
  return () => {
    if (providers.get(name)?.analyze === provider.analyze) providers.delete(name)
  }
}

export function listSrlProviders() {
  return [...providers.keys()]
}

// An engine rests per language: a Stanza model that is still loading must not
// take N-LTP away from Chinese questions.
const restKey = (name, lang) => `${name}:${lang || ''}`
const isResting = (name, lang) => (resting.get(restKey(name, lang)) || 0) > Date.now()

export function providerState(name, lang) {
  if (!name || !providers.has(name)) return 'absent'
  return isResting(name, lang) ? 'resting' : 'ready'
}

/** Provider syntax or null; never throws. */
export async function providerSyntax(name, text, lang, { signal, budget = BUDGET_MS, onError } = {}) {
  const provider = providers.get(name)
  if (!provider || isResting(name, lang)) return null
  const timer = AbortSignal.timeout(budget)
  const combined = signal ? AbortSignal.any([signal, timer]) : timer
  try {
    const result = await provider.analyze({ text, lang, signal: combined })
    return Array.isArray(result?.sentences) && result.sentences.length ? result : null
  } catch (error) {
    if (!signal?.aborted) {
      resting.set(restKey(name, lang), Date.now() + REST_MS)
      onError?.(error)
      // Loading a model can exceed the budget once; let it finish unattended.
      if (timer.aborted) provider.warm?.(lang)
    }
    return null
  }
}

export function warmProvider(name, lang = 'zh') {
  try { providers.get(name)?.warm?.(lang) } catch {}
}

// --- built-in HTTP router: Chinese -> N-LTP, German / English -> Stanza -------

export function registerNltpStanzaHttpProvider({ name = 'nltp-stanza', endpoint = 'http://127.0.0.1:8002' } = {}) {
  const base = String(endpoint).replace(/\/(analyze)?$/, '')
  return registerSrlProvider(name, {
    async analyze({ text, lang, signal }) {
      const response = await fetch(`${base}/analyze`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text, engine: lang === 'zh' ? 'nltp' : 'stanza', lang }),
        signal
      })
      if (!response.ok) throw new Error(`SRL service HTTP ${response.status}`)
      return response.json()
    },
    warm(lang = 'zh') {
      fetch(`${base}/warm`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ lang }),
        signal: AbortSignal.timeout(180_000)
      })
        .then(response => { if (response.ok) resting.delete(restKey(name, lang)) })
        .catch(() => {})
    }
  })
}
