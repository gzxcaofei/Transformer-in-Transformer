import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { makeStore } from '../src/store/store.js'
import { runPipeline } from '../src/core/pipeline.js'
import { registerSrlProvider, listSrlProviders } from '../src/semantic/srl.js'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dialectic-srl-'))
const store = makeStore(dir)
store.saveKb({
  source: 'mock',
  model: 'lexical-v1',
  chunks: [
    '概念本源地规定人类经验的可能性和特性。概念不是从经验中抽取出来的类。',
    '经验之所以可能，是因为概念已经先行规定了它。规定是概念与经验之间的中介。'
  ]
})

registerSrlProvider('mock-srl', {
  name: 'mock-srl',
  analyze: async ({ candidates, cosine }) => ({
    engine: 'mock',
    refined: candidates.map(c => ({
      term: c.term,
      type: c.type,
      similarity: cosine[c.term] || 0,
      action: c.term === '概念' ? 'boost' : 'keep'
    })),
    updates: [{ cell_id: 'memory|check|X', value: '算法' }]
  })
})
console.log('providers', listSrlProviders())

const question = '概念本源地规定人类经验的可能性和特性。这句话是什么意思'
const lexical = await runPipeline({ question, kb: store.loadKb(), topK: 6, memory: [] })
console.log('lexical', lexical.srl.mode, lexical.srl.candidates.length, lexical.srl.candidates)
const srl = await runPipeline({
  question,
  kb: store.loadKb(),
  topK: 6,
  memory: [],
  srlProvider: 'mock-srl'
})
console.log('srl', srl.srl.mode, srl.srl.candidates.length, srl.srl.refined)
console.log('matrix srl actions', srl.matrixFull.cells.filter(c => c.srlAction).map(c => [c.cell_id, c.srlAction, c.role]))
console.log('matrix srl update', srl.matrixFull.cells.find(c => c.cell_id === 'memory|check|X'))
