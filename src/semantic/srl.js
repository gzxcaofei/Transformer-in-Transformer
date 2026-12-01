// SRL / dependency provider contract.
//
// One tool receives the lexical-cosine candidates plus the table. It decides
// roles (X/E/M) using syntax/SRL; no separate embedding stage.
//
//   {
//     name,
//     analyze: async ({ text, candidates, cosine, table }) => {
//       refined: [{ term, type, action, role?, similarity? }],
//       roles?: ...
//     }
//   }
//
// Recommended implementations:
//   - Chinese: N-LTP (segmentation, POS, NER, dependency, SRL)
//   - German/English: Stanza (UPOS/dependency), spaCy as a lighter alternative

const providers = new Map()

export function registerSrlProvider(name, provider) {
  if (!name || typeof name !== 'string') throw new Error('provider name is required')
  if (!provider || typeof provider.analyze !== 'function') throw new Error('provider.analyze is required')
  providers.set(name, { name, analyze: provider.analyze })
  return () => providers.delete(name)
}

export function getSrlProvider(name) {
  return providers.get(name)
}

export function listSrlProviders() {
  return [...providers.keys()]
}

export async function refineWithSrl(providerName, question, candidates, table) {
  const provider = getSrlProvider(providerName)
  if (!provider) {
    return {
      mode: 'lexical-only',
      provider: providerName || null,
      refined: [],
      note: 'SRL provider not registered; lexical candidates are ready.'
    }
  }
  const cosine = Object.fromEntries((table.topTerms || []).map(item => [item.term, item.score]))
  const payload = {
    text: question,
    candidates,
    cosine,
    table: {
      X: table.cells?.check?.X?.term || null,
      E: table.cells?.check?.E?.term || null,
      M: table.cells?.check?.M?.term || null,
      terms: [...new Set(
        ['check', 'answer', 'derive'].flatMap(circle => (
          ['X', 'E', 'M'].flatMap(col => {
            const cell = table.cells?.[circle]?.[col]
            return cell ? [cell.term, ...(cell.related || [])] : []
          })
        ))
      )]
    }
  }
  try {
    const result = await provider.analyze(payload)
    return {
      mode: 'srl',
      provider: providerName,
      ...result,
      candidates,
      payload: undefined
    }
  } catch (error) {
    return {
      mode: 'lexical-only',
      provider: providerName,
      refined: [],
      error: String(error?.message || error)
    }
  }
}
