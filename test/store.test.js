import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { emptyTable, isEmptyTable } from '../src/core/table.js'
import { makeStore } from '../src/store/store.js'
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from '../src/store/settings.js'
import { tempDir } from './helpers.js'

const turn = (id, sessionId = 's') => ({ id, sessionId, n: 1, at: new Date().toISOString(), question: id, clauses: [], contexts: [], reply: [], reading: null, table: { version: 1, cells: emptyTable().cells.map(() => ['', 0]) } })

test('a fresh store answers with the empty table', () => {
  const store = makeStore(path.join(tempDir(), 'new'))
  assert.equal(isEmptyTable(store.loadTable()), true)
  assert.deepEqual(store.turns(), [])
  assert.deepEqual(store.corpus(), [])
})

test('revoked turns stay in the journal and leave every reader', () => {
  const store = makeStore(tempDir())
  store.appendTurn(turn('a'))
  store.appendTurn(turn('b'))
  store.revoke(['a'])
  assert.deepEqual(store.turns().map(item => item.id), ['b'])
  assert.deepEqual(store.allTurns().map(item => [item.id, item.revoked]), [['a', true], ['b', false]])
})

test('a torn last line does not hide the journal', () => {
  const dir = tempDir()
  const store = makeStore(dir)
  store.appendTurn(turn('a'))
  fs.appendFileSync(path.join(dir, 'journal.jsonl'), '{"e":"turn","id":"b"')
  const reopened = makeStore(dir)
  assert.deepEqual(reopened.turns().map(item => item.id), ['a'])
  reopened.appendTurn(turn('c'))
  assert.deepEqual(reopened.turns().map(item => item.id), ['a', 'c'])
  assert.deepEqual(makeStore(dir).turns().map(item => item.id), ['a', 'c'])
})

test('a damaged table is kept aside, not overwritten', () => {
  const dir = tempDir()
  const store = makeStore(dir)
  store.ensure()
  fs.writeFileSync(path.join(dir, 'table.json'), '{"cells": [')
  assert.equal(isEmptyTable(store.loadTable()), true)
  assert.ok(fs.readdirSync(dir).some(name => name.startsWith('table.json.damaged-')))
})

test('another process writing the journal is noticed', () => {
  const dir = tempDir()
  const a = makeStore(dir)
  const b = makeStore(dir)
  a.appendTurn(turn('a'))
  assert.equal(b.turns().length, 1)
  a.appendTurn(turn('c'))
  assert.equal(b.turns().length, 2)
})

test('texts are stored once, by content', () => {
  const store = makeStore(tempDir())
  const first = store.addCorpus('a.md', '算法的偏见来自数据。')
  store.setCorpusEnabled([first.id], false)
  const second = store.addCorpus('b.md', '﻿算法的偏见来自数据。\r\n')
  assert.equal(second.duplicate, true)
  assert.equal(store.corpus().length, 1)
  assert.equal(store.corpus()[0].enabled, true)
  assert.equal(store.corpusSentences().length, 1)
  assert.throws(() => store.addCorpus('c.md', ' \n '), /EMPTY_TEXT/)
})

test('the run log is bounded', () => {
  const dir = tempDir()
  const store = makeStore(dir)
  for (let i = 0; i < 400; i += 1) store.log({ event: 'x', filler: 'y'.repeat(1000), i })
  assert.ok(fs.statSync(path.join(dir, 'log.jsonl')).size < 300 * 1024)
  assert.equal(store.readLog().at(-1).i, 399)
})

test('0.6 data moves aside and its uploaded texts are kept', () => {
  const dir = tempDir()
  fs.mkdirSync(path.join(dir, 'tables'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'matrix.json'), '{}')
  fs.writeFileSync(path.join(dir, 'memory.jsonl'), '{}\n')
  const old = { source: 'old.txt', chunks: ['伦理是精神的实体。'] }
  const active = { source: 'kb.txt', chunks: ['算法的偏见来自数据。', '责任是中介。'] }
  fs.writeFileSync(path.join(dir, 'kb-history.jsonl'), `${JSON.stringify({ version: 1, kb: old })}\n${JSON.stringify({ version: 2, kb: active })}\n`)
  fs.writeFileSync(path.join(dir, 'kb.json'), JSON.stringify(active))
  const store = makeStore(dir)
  assert.ok(store.migrate() > 0)
  assert.ok(fs.existsSync(path.join(dir, 'legacy-0.6', 'matrix.json')))
  assert.equal(fs.existsSync(path.join(dir, 'matrix.json')), false)
  assert.deepEqual(store.corpus().map(item => [item.name, item.enabled]), [['old.txt', false], ['kb.txt', true]])
  assert.equal(store.migrate(), 0)
})

test('settings are sanitised', () => {
  const dir = tempDir()
  assert.deepEqual(loadSettings(dir), JSON.parse(JSON.stringify(DEFAULT_SETTINGS)))
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ enabled: 'yes', topK: 3, lexical: 'x', inversion: { subjectShareMin: 7 }, unattended: 'maybe' }))
  assert.deepEqual(loadSettings(dir), JSON.parse(JSON.stringify(DEFAULT_SETTINGS)))
  assert.equal(saveSettings(dir, { inversion: { subjectShareMin: 0.8 } }).inversion.relationConfidenceMin, 0.7)
  assert.equal(loadSettings(dir).inversion.subjectShareMin, 0.8)
})
