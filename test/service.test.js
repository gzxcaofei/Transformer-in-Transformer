import assert from 'node:assert/strict'
import test from 'node:test'
import { isEmptyTable } from '../src/core/table.js'
import { ask, at, DIALOGUE, makeService, values } from './helpers.js'

test('nothing is stored before the ruling', async () => {
  const { service, store } = makeService()
  const draft = await service.draft({ question: '伦理如何规范算法？', sessionId: 's1' })
  assert.equal(draft.decision.needPopup, true)
  assert.equal(store.turns().length, 0)
  assert.equal(isEmptyTable(store.loadTable()), true)
  await service.commit(draft, { decision: 'accept' })
  assert.equal(store.turns().length, 1)
  assert.equal(at(store.loadTable(), 'memory|check|X'), '算法')
})

test('keeping the own wording leaves the table untouched and is remembered', async () => {
  const { service, store } = makeService()
  await ask(service, '伦理如何规范算法？')
  const before = values(store.loadTable())
  const { draft } = await ask(service, '数据如何影响算法的公正？', { ruling: 'reject' })
  assert.equal(draft.decision.needPopup, true)
  assert.deepEqual(values(store.loadTable()), before)
  assert.equal(store.turns().length, 1)
  // Same pair again: the human already ruled, so it is silent and not inverted.
  const again = await service.draft({ question: '数据如何影响算法的公正？', sessionId: 's1' })
  assert.equal(again.decision.needPopup, false)
  assert.equal(again.reading.claimed, again.reading.truth)
})

test('an accepted pair is recalled by structure and is not asked twice', async () => {
  const { service } = makeService()
  await ask(service, '伦理如何规范算法？')
  const { draft: other } = await ask(service, '伦理的基础是什么？')
  assert.equal(other.decision.needPopup, false)
  assert.equal(at(other.table, 'question|check|X'), '伦理')
  assert.equal(at(other.table, 'memory|check|X'), '算法')
  assert.equal(at(other.table, 'memory|check|M'), 'attribute-of')
  await ask(service, '什么是承认？')
  const repeat = await service.draft({ question: '伦理能否约束算法？', sessionId: 's1' })
  assert.equal(repeat.reading.truth, '算法')
  assert.equal(repeat.decision.needPopup, false)
})

test('rolling a conversation back restores the 27 values bit for bit', async () => {
  const { service, store } = makeService()
  for (const question of DIALOGUE.slice(0, 3)) await ask(service, question, { sessionId: 'a' })
  const before = store.loadTable()
  for (const question of ['资本如何支配劳动？', '劳动的价值来自哪里？']) await ask(service, question, { sessionId: 'b' })
  assert.notDeepEqual(values(store.loadTable()), values(before))
  const result = await service.rollback({ sessions: ['b'] })
  assert.equal(result.action.label.turns, 2)
  const after = store.loadTable()
  assert.deepEqual(values(after), values(before))
  assert.equal(after.version, before.version)
  assert.equal(after.turnId, before.turnId)
})

test('after a rollback the next question computes as if the conversation never happened', async () => {
  const left = makeService()
  const right = makeService()
  for (const question of DIALOGUE.slice(0, 3)) {
    await ask(left.service, question, { sessionId: 'a' })
    await ask(right.service, question, { sessionId: 'a' })
  }
  for (const question of ['算法如何支配劳动？', '劳动与算法的关系是什么？']) await ask(left.service, question, { sessionId: 'b' })
  await left.service.rollback({ sessions: ['b'] })
  const a = await ask(left.service, '谁应当为算法的责任负责？', { sessionId: 'a' })
  const b = await ask(right.service, '谁应当为算法的责任负责？', { sessionId: 'a' })
  assert.deepEqual(values(a.table), values(b.table))
})

test('a conversation in the middle can be taken out as well', async () => {
  const left = makeService()
  const right = makeService()
  await ask(left.service, '伦理如何规范算法？', { sessionId: 'a' })
  await ask(left.service, '算法如何支配劳动？', { sessionId: 'b' })
  await ask(left.service, '算法的责任是什么？', { sessionId: 'a' })
  await left.service.rollback({ sessions: ['b'] })
  await ask(right.service, '伦理如何规范算法？', { sessionId: 'a' })
  await ask(right.service, '算法的责任是什么？', { sessionId: 'a' })
  assert.deepEqual(values(left.store.loadTable()), values(right.store.loadTable()))
})

test('going back to a version, and to the empty table', async () => {
  const { service, store } = makeService()
  const snapshots = []
  for (const question of DIALOGUE.slice(0, 4)) {
    await ask(service, question)
    snapshots.push(values(store.loadTable()))
  }
  await service.rollback({ version: 2 })
  assert.deepEqual(values(store.loadTable()), snapshots[1])
  await service.rollback({ version: 0 })
  assert.equal(isEmptyTable(store.loadTable()), true)
  await assert.rejects(service.rollback({ version: 0 }), { code: 'NOTHING_TO_ROLL_BACK' })
})

test('a text influences the table only while it is enabled', async () => {
  const { service, store } = makeService()
  await ask(service, '伦理如何规范算法？')
  const without = values(store.loadTable())
  const { file } = await service.addCorpus('责任.md', '# 标题\n伦理通过责任约束算法。责任使算法的决策可以追溯。伦理与算法以责任为中介。')
  const result = await service.update({ files: [file.id] })
  assert.equal(result.ok, true)
  assert.notDeepEqual(values(store.loadTable()), without)
  assert.match(at(store.loadTable(), 'memory|answer|E'), /责任/)
  await service.rollback({ files: [file.id] })
  assert.deepEqual(values(store.loadTable()), without)
  assert.equal(store.corpus()[0].enabled, false)
})

test('update reads the chosen sessions in order, once, with one confirmation', async () => {
  const { service, store } = makeService()
  const session = { id: 'x', questions: DIALOGUE.slice(0, 3).map((text, i) => ({ id: `m${i}`, text, reply: '' })) }
  const first = await service.update({ sessions: [session] })
  assert.ok(first.confirm)
  assert.equal(store.turns().length, 0, 'nothing is written while the human decides')
  const done = await service.confirm(first.confirm.id, true)
  assert.equal(done.action.kind, 'update')
  assert.equal(store.turns().length, 3)
  assert.deepEqual(store.turns().map(turn => turn.messageId), ['m0', 'm1', 'm2'])
  const table = values(store.loadTable())
  // Again: replaced, not added.
  const again = await service.update({ sessions: [session] })
  if (again.confirm) await service.confirm(again.confirm.id, true)
  assert.equal(store.turns().length, 3)
  assert.deepEqual(values(store.loadTable()), table)
})

test('what was accepted in the dialogue is not asked again by an update', async () => {
  const { service, store } = makeService()
  await ask(service, '伦理如何规范算法？', { sessionId: 'x' })
  const before = values(store.loadTable())
  const result = await service.update({ sessions: [{ id: 'x', questions: [{ id: 'm', text: '伦理如何规范算法？', reply: '' }] }] })
  assert.equal(result.confirm, undefined)
  assert.equal(store.turns().length, 1)
  assert.equal(store.turns()[0].decision, 'accept')
  assert.equal(at(store.loadTable(), 'memory|check|X'), '算法')
  assert.deepEqual(values(store.loadTable()), before)
})

test('one confirmation names every inversion it covers', async () => {
  const { service } = makeService()
  const session = { id: 'x', questions: ['伦理如何规范算法？', '资本如何支配劳动？'].map(text => ({ id: text, text, reply: '' })) }
  const { confirm } = await service.update({ sessions: [session] })
  assert.equal(confirm.evidence.claimed, '资本')
  assert.deepEqual(confirm.evidence.also, ['伦理 → 算法'])
})

test('update equals having asked the questions live', async () => {
  const live = makeService()
  for (const question of DIALOGUE.slice(0, 3)) await ask(live.service, question, { sessionId: 'x' })
  const replay = makeService()
  const result = await replay.service.update({ sessions: [{ id: 'x', questions: DIALOGUE.slice(0, 3).map(text => ({ id: null, text, reply: '' })) }] })
  await replay.service.confirm(result.confirm.id, true)
  assert.deepEqual(values(replay.store.loadTable()).slice(0, 9), values(live.store.loadTable()).slice(0, 9))
})

test('refusing an update writes nothing; stale and unknown confirmations are refused', async () => {
  const { service, store } = makeService()
  const session = { id: 'x', questions: [{ id: 'm', text: '伦理如何规范算法？', reply: '' }] }
  const { confirm } = await service.update({ sessions: [session] })
  const kept = await service.confirm(confirm.id, false)
  assert.equal(kept.action.kind, 'keep')
  assert.equal(store.turns().length, 0)
  await assert.rejects(service.confirm(confirm.id, true), { code: 'EXPIRED' })

  const second = await service.update({ sessions: [session] })
  await ask(service, '资本如何支配劳动？', { sessionId: 'y' })
  await assert.rejects(service.confirm(second.confirm.id, true), { code: 'STALE' })
})

test('update without content is refused with a reason', async () => {
  const { service } = makeService()
  await assert.rejects(service.update({}), { code: 'NO_SELECTION' })
  await assert.rejects(service.update({ sessions: [{ id: 'x', questions: [] }] }), { code: 'NO_QUESTION' })
  // No gate, but a text with no concept at all still cannot make a table.
  await assert.rejects(service.update({ sessions: [{ id: 'x', questions: [{ text: '帮我打包上传文件', reply: '' }] }] }), { code: 'NO_CONCEPT' })
})

test('an accepted structure is part of the table that is written', async () => {
  const { service, store } = makeService()
  await ask(service, '伦理如何规范算法？')
  await ask(service, '算法的偏见来自哪里？')
  const draft = await service.draft({ question: '数据如何影响算法的公正？', sessionId: 's1' })
  assert.equal(draft.decision.needPopup, true)
  assert.equal(at(draft.table, 'memory|answer|M'), 'mediated')
  const table = await service.commit(draft, { decision: 'accept' })
  assert.equal(at(table, 'memory|answer|M'), 'proved')
  assert.deepEqual(values(store.loadTable()), values(table))
})

test('an uploaded text can open the table when no dialogue exists', async () => {
  const { service, store } = makeService()
  const a = await service.addCorpus('a.txt', '伦理要求算法透明。算法的偏见来自数据。算法的责任来自算法设计。')
  await service.addCorpus('b.txt', '资本支配劳动。')
  const result = await service.update({ files: [a.file.id] })
  assert.ok(result.confirm)
  await service.confirm(result.confirm.id, true)
  assert.equal(store.turns()[0].source, 'corpus')
  assert.equal(at(store.loadTable(), 'question|answer|X'), '算法')
})

test('initialise clears table, memory and history and keeps the texts', async () => {
  const { service, store } = makeService()
  await service.addCorpus('a.txt', '算法的偏见来自数据。')
  await ask(service, '伦理如何规范算法？')
  await ask(service, '数据如何影响算法的公正？', { ruling: 'reject' })
  await service.reset()
  assert.equal(isEmptyTable(store.loadTable()), true)
  assert.equal(store.turns().length, 0)
  assert.equal(store.rulings().length, 0)
  assert.equal(store.corpus().length, 1)
  const draft = await service.draft({ question: '伦理如何规范算法？', sessionId: 's1' })
  assert.equal(draft.table.version, 1)
  assert.equal(draft.decision.reason, 'inversion')
})

test('two sessions writing at once never overwrite each other', async () => {
  const { service, store } = makeService()
  await ask(service, '伦理如何规范算法？', { sessionId: 'a' })
  const drafts = await Promise.all([
    service.draft({ question: '算法的责任是什么？', sessionId: 'a' }),
    service.draft({ question: '劳动的价值是什么？', sessionId: 'b' }),
    service.draft({ question: '什么是承认？', sessionId: 'c' })
  ])
  await Promise.all(drafts.map(draft => service.commit(draft, { decision: 'auto' })))
  assert.equal(store.turns().length, 4)
  assert.deepEqual(store.turns().map(turn => turn.n), [1, 2, 3, 4])
  assert.equal(store.loadTable().version, 4)
  assert.equal(store.loadTable().turnId, store.turns()[3].id)
})

test('a question that only continues keeps the topic of its session', async () => {
  const { service } = makeService()
  await ask(service, '伦理如何规范算法？', { sessionId: 'a' })
  const draft = await service.draft({ question: '为什么？', sessionId: 'a' })
  assert.equal(draft.ok, true)
  assert.equal(at(draft.table, 'memory|check|X'), '算法')
  assert.equal(draft.decision.needPopup, false)
  const elsewhere = await service.draft({ question: '为什么？', sessionId: 'new' })
  assert.equal(elsewhere.ok, false)
})

test('the reply of the model is evidence of lower weight, never a topic of its own', async () => {
  const { service } = makeService()
  await ask(service, '伦理如何规范算法？', { sessionId: 'a' })
  const { draft } = await ask(service, '算法的责任是什么？', {
    sessionId: 'a',
    reply: '算法的责任以数据为前提。责任把算法与制度连接起来。宇宙学常数与此无关。'
  })
  assert.ok(draft.reply.length > 0)
  assert.equal(draft.reading.truth, '算法')
  assert.ok(draft.topic.focus.includes('数据') || draft.topic.focus.includes('制度'))
  assert.ok(!draft.topic.candidates.includes('宇宙学'))
})
