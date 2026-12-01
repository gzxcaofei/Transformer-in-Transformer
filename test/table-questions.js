import fs from 'node:fs'
import { runPipeline } from '../src/core/pipeline.js'
import { makeStore } from '../src/store/store.js'

const store = makeStore('C:/Users/work/Documents/AI workspace/.dsh-dialectic')
const kb = store.loadKb()
const questions = [
  '这篇文章中，指出了彻底的怀疑论者同样是有前提的，这个前提是什么?回答其原话，并简介其前后推理和背景',
  '根据pdf回答，为什么一个主体会怀疑，他看待事物的方式是事物是其所是的方式',
  '概念本源地规定人类经验的可能性和特性。这句话是什么意思',
  '黑格尔的逻辑学和逻辑科学的区别'
]
for (const q of questions) {
  const r = await runPipeline({ question: q, kb, topK: 6, memory: store.readMemory() })
  console.log('---')
  console.log(q)
  if (!r.ok) {
    console.log('ERROR', r.error)
    continue
  }
  for (const row of ['check', 'answer', 'derive']) {
    const c = r.cells[row]
    console.log(row, 'X=', c.X.term, '| E=', c.E.term, '| M=', c.M.term, '| Erel=', c.E.related.join(','))
  }
  console.log('inversion', r.inversion)
}
