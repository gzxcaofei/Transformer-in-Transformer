import assert from 'node:assert/strict'
import test from 'node:test'
import { decodeLog, lastProgress, tailLines } from '../src/host/srl-log.js'

test('the log is read as UTF-8 and falls back to GBK when the bytes do not fit', () => {
  const utf8 = Buffer.from('@@p 15 install 下载依赖\n', 'utf8')
  assert.equal(decodeLog(utf8), '@@p 15 install 下载依赖\n')
  // 中文 in GBK: the code page PowerShell wrote before PYTHONIOENCODING was set.
  assert.equal(decodeLog(Buffer.from([0xd6, 0xd0, 0xce, 0xc4])), '中文')
  assert.equal(decodeLog(Buffer.alloc(0)), '')
})

test('the last progress marker wins, empty logs have none', () => {
  const text = '@@p 3 check checking Python\nnoise\n@@p 54 install downloading stanza\n'
  assert.deepEqual(lastProgress(text), { percent: 54, phase: 'install', message: 'downloading stanza' })
  assert.equal(lastProgress(''), null)
})

test('the tail drops progress noise and blanks, and keeps the last real lines', () => {
  const text = ['@@p 15 install start', '', 'Collecting ltp', 'WARNING: invalid Requires-Python', 'INSTALL exit 1', '@@p 0 failed INSTALL'].join('\n')
  assert.equal(tailLines(text, 3), 'Collecting ltp\nWARNING: invalid Requires-Python\nINSTALL exit 1')
  assert.equal(tailLines(''), '')
  assert.ok(tailLines('x'.repeat(4000), 12).length <= 2000)
})
