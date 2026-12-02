import assert from 'node:assert/strict'
import test from 'node:test'
import { evaluate } from '../src/core/pipeline.js'
import { changeBetween, checkTable, decide, differentiation, emptyTable, formatTable, CELL_IDS } from '../src/core/table.js'
import { ask, at, DIALOGUE, makeService } from './helpers.js'

test('27 cells, all filled, weights in [0, 1]', () => {
  const { table } = evaluate({ question: '伦理如何规范算法？', sessionId: 's' })
  assert.equal(table.cells.length, 27)
  assert.deepEqual(table.cells.map(item => item.id), CELL_IDS)
  assert.deepEqual(checkTable(table), { ok: true, missing: [], empty: [] })
  for (const item of table.cells) assert.ok(item.weight >= 0 && item.weight <= 1)
})

test('without memory P is Q: the first table starts from identity', () => {
  const { table } = evaluate({ question: '伦理如何规范算法？', sessionId: 's' })
  assert.equal(table.rho, 0)
  assert.equal(at(table, 'presentation|answer|E'), at(table, 'question|answer|E'))
  assert.equal(at(table, 'presentation|answer|M'), at(table, 'question|answer|M'))
  assert.equal(at(table, 'presentation|derive|X'), at(table, 'question|derive|X'))
})

test('with the dialogue every field leaves identity', async () => {
  const { service } = makeService()
  const seen = new Map(CELL_IDS.map(id => [id, new Set()]))
  const index = [differentiation(emptyTable()).index]
  const rho = []
  for (const question of DIALOGUE) {
    const { draft, table } = await ask(service, question)
    for (const item of table.cells) seen.get(item.id).add(`${item.value} ${item.weight}`)
    index.push(draft.differentiation.index)
    rho.push(draft.table.rho)
  }
  assert.equal(index[0], 0, 'the empty table is pure identity')
  assert.ok(index[1] < index[2] && index[2] < index[3], `early growth: ${index}`)
  const late = index.slice(-3).reduce((a, b) => a + b) / 3
  assert.ok(late > index[1] + 0.1, `the dialogue differentiates: ${index}`)
  assert.ok(rho.every((value, i) => i === 0 || value >= rho[i - 1] - 0.15) && rho.at(-1) > rho[0] + 0.3, `memory gains weight: ${rho}`)
  const frozen = [...seen].filter(([, set]) => set.size < 2).map(([id]) => id)
  assert.deepEqual(frozen, [], 'no field stands still through the dialogue')
})

test('the injected form is data only, in the language of the question', () => {
  for (const [question, lang, row] of [
    ['伦理如何规范算法？', 'zh', /^[QMP]\|(检验|回答|推导)\|[XEM]\|[㐀-鿿]+=.+ [01]\.\d\d$/],
    ['How does ethics regulate algorithms?', 'en', /^[QMP]\|(check|answer|derive)\|[XEM]\|[a-z ]+=.+ [01]\.\d\d$/]
  ]) {
    const result = evaluate({ question, sessionId: 's' })
    assert.equal(result.lang, lang)
    const text = formatTable({ ...result.table, version: 3 }, lang)
    const lines = text.split('\n')
    assert.equal(lines.length, 29)
    assert.equal(lines[0], '<table27 v="3">')
    assert.equal(lines.pop(), '</table27>')
    for (const line of lines.slice(1)) assert.match(line, row)
    assert.equal(new Set(lines.slice(1).map(line => line.split('|').slice(0, 3).join('|'))).size, 27)
    assert.doesNotMatch(text, /请|你|应当|必须|不要|please|you must|answer the/i)
    if (lang === 'zh') assert.doesNotMatch(lines.slice(1).join('\n').replace(/L1=|L2=|L3'=/g, ''), /[a-z]{3,}/, 'no label is left in another language')
    else assert.doesNotMatch(text, /[㐀-鿿]/)
  }
})

test('change score: one core field reaches 0.6, evidence and version weigh nothing', () => {
  const { table } = evaluate({ question: '伦理如何规范算法？', sessionId: 's' })
  const edit = (id, value) => ({ ...table, cells: table.cells.map(item => (item.id === id ? { ...item, value } : item)) })
  assert.equal(changeBetween(table, edit('memory|answer|E', 'x')).score, 0)
  assert.equal(changeBetween(table, edit('memory|derive|M', '9')).score, 0)
  assert.equal(changeBetween(table, edit('memory|check|X', '数据')).score, 0.6)
  assert.ok(changeBetween(table, edit('question|answer|M', 'x')).score < 0.1)
})

test('one decision: initial, inversion with a changed core, otherwise silent', () => {
  const inverted = evaluate({ question: '伦理如何规范算法？', sessionId: 's' })
  assert.equal(inverted.decision.needPopup, true)
  assert.equal(inverted.decision.reason, 'inversion')
  assert.equal(inverted.decision.change.score, 1)

  const plain = evaluate({ question: '什么是承认？', sessionId: 's' })
  assert.equal(plain.decision.needPopup, true)
  assert.equal(plain.decision.reason, 'initial')

  const same = decide({ previous: inverted.table, next: inverted.table, topic: inverted.topic })
  assert.equal(same.needPopup, false, 'inversion without a core change is silent')

  const quiet = decide({ previous: inverted.table, next: plain.table, topic: plain.topic })
  assert.equal(quiet.needPopup, false, 'a core change without inversion is silent')

  const ruled = decide({ previous: plain.table, next: inverted.table, topic: { ...inverted.topic, ruling: 'accept' } })
  assert.equal(ruled.needPopup, false, 'a pair the human ruled on is silent')
})
