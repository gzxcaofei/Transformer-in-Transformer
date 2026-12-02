// Corpus extraction for the settings panel.
//
// Text, DOCX and legacy DOC only. Nothing leaves the machine.

import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'

const run = promisify(execFile)
const DOC_SCRIPT = fileURLToPath(new URL('../../semantic/extract-doc.ps1', import.meta.url))

export class ExtractError extends Error {
  constructor(code, message = code) {
    super(message)
    this.name = 'ExtractError'
    this.code = code
  }
}

const extension = name => path.extname(String(name || '')).toLowerCase()

function decodeText(bytes) {
  const buffer = Buffer.from(bytes)
  if (!buffer.length) return ''
  if (buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) return buffer.subarray(3).toString('utf8')
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return buffer.subarray(2).toString('utf16le')
  if (buffer[0] === 0xfe && buffer[1] === 0xff) {
    const copy = Buffer.from(buffer.subarray(2))
    if (copy.length % 2 === 0) copy.swap16()
    return copy.toString('utf16le')
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer)
  } catch {
    try { return new TextDecoder('gb18030').decode(buffer) } catch { return buffer.toString('latin1') }
  }
}

function centralEntry(buffer, wanted) {
  const eocd = (() => {
    for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 66_000); i -= 1) {
      if (buffer.readUInt32LE(i) === 0x06054b50) return i
    }
    return -1
  })()
  if (eocd < 0) throw new ExtractError('DOCX_BROKEN')
  const count = buffer.readUInt16LE(eocd + 10)
  let offset = buffer.readUInt32LE(eocd + 16)
  for (let i = 0; i < count; i += 1) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) throw new ExtractError('DOCX_BROKEN')
    const method = buffer.readUInt16LE(offset + 10)
    const compressed = buffer.readUInt32LE(offset + 20)
    const nameLength = buffer.readUInt16LE(offset + 28)
    const extraLength = buffer.readUInt16LE(offset + 30)
    const commentLength = buffer.readUInt16LE(offset + 32)
    const localOffset = buffer.readUInt32LE(offset + 42)
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLength)
    if (name === wanted) {
      const localName = buffer.readUInt16LE(localOffset + 26)
      const localExtra = buffer.readUInt16LE(localOffset + 28)
      const start = localOffset + 30 + localName + localExtra
      const data = buffer.subarray(start, start + compressed)
      if (method === 0) return data
      if (method === 8) return zlib.inflateRawSync(data)
      throw new ExtractError('DOCX_BROKEN')
    }
    offset += 46 + nameLength + extraLength + commentLength
  }
  return null
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
const decodeEntities = value => value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (all, body) => {
  if (body[0] === '#') {
    const code = body[1].toLowerCase() === 'x' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10)
    return Number.isFinite(code) ? String.fromCodePoint(code) : all
  }
  return ENTITIES[body.toLowerCase()] ?? all
})

function cleanText(value) {
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function extractDocx(bytes) {
  const buffer = Buffer.from(bytes)
  const xmlBuffer = centralEntry(buffer, 'word/document.xml')
  if (!xmlBuffer) throw new ExtractError('DOCX_EMPTY')
  const xml = xmlBuffer.toString('utf8')
  const text = xml
    .replace(/<w:tab\b[^>]*\/>/gi, '\t')
    .replace(/<w:br\b[^>]*\/>/gi, '\n')
    .replace(/<\/w:p>/gi, '\n')
    .replace(/<w:instrText\b[^>]*>[\s\S]*?<\/w:instrText>/gi, '')
    .replace(/<[^>]+>/g, '')
  const clean = cleanText(decodeEntities(text))
  if (!clean) throw new ExtractError('DOCX_EMPTY')
  return clean
}

async function extractDocWithWord(bytes) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'transformer-in-transformer-'))
  const input = path.join(dir, 'input.doc')
  const output = path.join(dir, 'output.txt')
  await fs.writeFile(input, bytes)
  if (process.platform !== 'win32') {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {})
    throw new ExtractError('EXTRACT_UNAVAILABLE')
  }
  const powershell = process.env.SystemRoot
    ? path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    : 'powershell.exe'
  try {
    await run(powershell, [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-File', DOC_SCRIPT, '-InputPath', input, '-OutputPath', output
    ], { timeout: 60_000, windowsHide: true, maxBuffer: 1024 * 1024 })
    const text = cleanText(await fs.readFile(output, 'utf8'))
    if (!text) throw new ExtractError('DOC_FAILED')
    return text
  } catch (error) {
    if (error instanceof ExtractError) throw error
    throw new ExtractError('DOC_FAILED')
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}

export async function extractCorpus(name, bytes) {
  const ext = extension(name)
  if (ext === '.txt' || ext === '.md' || ext === '.markdown') {
    const text = cleanText(decodeText(bytes))
    if (!text) throw new ExtractError('EMPTY_TEXT')
    return text
  }
  if (ext === '.docx') return extractDocx(bytes)
  if (ext === '.doc') return extractDocWithWord(bytes)
  throw new ExtractError('UNSUPPORTED_FILE')
}
