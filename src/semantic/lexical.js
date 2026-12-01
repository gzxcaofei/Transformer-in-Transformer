// Lexical-similarity provider contract.
//
// The fixed workflow calls these three methods; a user can replace the
// implementation without changing the workflow.
//
//   {
//     name: string,
//     search: async (query, chunks, topK) => [{ text, score }],
//     vectorize: (texts) => number[][],
//     cosine: (a, b) => number
//   }

import { buildDocVectors, cosineMap, searchChunks } from '../core/cosine.js'

const providers = new Map()

export function registerLexicalProvider(name, provider) {
  if (!name || typeof name !== 'string') throw new Error('provider name is required')
  if (!provider || typeof provider.vectorize !== 'function' || typeof provider.cosine !== 'function') {
    throw new Error('provider.vectorize and provider.cosine are required')
  }
  providers.set(name, {
    name,
    search: provider.search || ((query, chunks, topK) => searchChunks(query, chunks, topK)),
    vectorize: provider.vectorize,
    cosine: provider.cosine
  })
  return () => providers.delete(name)
}

export function getLexicalProvider(name) {
  return providers.get(name)
}

export function listLexicalProviders() {
  return [...providers.keys()]
}

export const DEFAULT_LEXICAL = {
  name: 'tfidf',
  search: (query, chunks, topK) => searchChunks(query, chunks, topK),
  vectorize: (texts) => buildDocVectors(texts).vectors,
  cosine: (a, b) => cosineMap(a, b)
}

registerLexicalProvider('tfidf', DEFAULT_LEXICAL)
