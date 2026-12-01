import { makeStore } from '../src/store/store.js'
import { searchChunks } from '../src/core/cosine.js'
import { buildTable } from '../src/core/table.js'

const store = makeStore('C:/Users/work/Documents/AI workspace/.dsh-dialectic')
const kb = store.loadKb()
console.log('chunks', kb.chunks.length, 'first type', typeof kb.chunks[0])

try {
  const hits = searchChunks('彻底的怀疑论', kb.chunks, 6)
  console.log('hits', hits.length)
} catch (error) {
  console.error('search error:', error.stack)
}

try {
  const table = buildTable('彻底的怀疑论者同样是有前提的，这个前提是什么？', kb.chunks.slice(0, 6), [])
  console.log('table ok', table.ok, table.reason || '')
  console.log(JSON.stringify(table.cells, null, 2))
} catch (error) {
  console.error('table error:', error.stack)
}
