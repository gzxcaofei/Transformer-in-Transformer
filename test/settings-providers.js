import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { makeStore } from '../src/store/store.js'
import { loadSettings, saveSettings, DEFAULT_SETTINGS } from '../src/store/settings.js'
import { runPipeline } from '../src/core/pipeline.js'
import { registerLexicalProvider, listLexicalProviders } from '../src/semantic/lexical.js'
import { registerSrlProvider, listSrlProviders } from '../src/semantic/srl.js'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dialectic-settings-'))
const store = makeStore(dir)
store.saveKb({
  source: 'mock',
  model: 'lexical-v1',
  chunks: [
    '概念本源地规定人类经验的可能性和特性。概念不是从经验中抽取出来的类。',
    '经验之所以可能，是因为概念已经先行规定了它。规定是概念与经验之间的中介。'
  ]
})

function emb(text) {
  const v = new Array(8).fill(0)
  const chars = [...String(text)]
  for (let i = 0; i < chars.length; i += 1) v[i % 8] += (chars[i].codePointAt(0) % 11) + 1
  return v
}

registerLexicalProvider('mock-lex', {
  vectorize: texts => texts.map(emb),
  cosine: (a, b) => {
    let dot = 0
    let na = 0
    let nb = 0
    for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
      dot += a[i] * b[i]
      na += a[i] * a[i]
      nb += b[i] * b[i]
    }
    return na && nb ? dot / Math.sqrt(na * nb) : 0
  }
})
registerSrlProvider('mock-srl', {
  analyze: async payload => ({
    refined: payload.candidates.map(c => ({
      term: c.term,
      type: c.type,
      similarity: payload.cosine[c.term] || 0,
      action: 'keep'
    }))
  })
})

console.log('providers', { lexical: listLexicalProviders(), srl: listSrlProviders() })
console.log('set lexical', saveSettings(dir, { lexical: 'mock-lex' }))
console.log('set srl', saveSettings(dir, { srl: 'mock-srl' }))
const result = await runPipeline({
  question: '概念本源地规定人类经验的可能性和特性。这句话是什么意思',
  kb: store.loadKb(),
  memory: [],
  settings: loadSettings(dir),
  previousMatrix: null
})
console.log('srl mode', result.srl?.mode)
if (result.srl?.mode !== 'srl') throw new Error('expected srl mode')
console.log('reset', saveSettings(dir, { lexical: DEFAULT_SETTINGS.lexical, srl: DEFAULT_SETTINGS.srl }))
