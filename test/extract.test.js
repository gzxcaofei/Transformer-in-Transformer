import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { extractCorpus } from '../src/host/extract.js'

const fixture = name => readFileSync(new URL(`./fixtures/${name}`, import.meta.url))

test('DOCX text is read locally from word/document.xml', async () => {
  const text = await extractCorpus('sample.docx', fixture('sample.docx'))
  assert.match(text, /算法通过责任约束伦理/)
  assert.match(text, /DOCX 提取测试/)
})

test('text encodings and BOMs are normalized', async () => {
  assert.equal(await extractCorpus('a.txt', Buffer.from('\ufeff甲\r\n乙', 'utf8')), '甲\n乙')
  assert.equal(await extractCorpus('a.md', Buffer.from([0xff, 0xfe, 0x41, 0x00])), 'A')
})

test('unknown or empty input fails with a stable code', async () => {
  await assert.rejects(() => extractCorpus('a.exe', Buffer.from('x')), error => error.code === 'UNSUPPORTED_FILE')
  await assert.rejects(() => extractCorpus('a.txt', Buffer.from('   ')), error => error.code === 'EMPTY_TEXT')
  await assert.rejects(() => extractCorpus('a.docx', Buffer.from('not a zip')), error => error.code === 'DOCX_BROKEN')
})
