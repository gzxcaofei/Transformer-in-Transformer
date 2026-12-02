// Reading the syntax service's start log.
//
// start.ps1 / start.sh print progress markers ("@@p <percent> <phase> <text>"),
// relay pip output, and may be written in the console code page on Windows
// (GBK), so decoding falls back when the bytes do not fit UTF-8.

export const PROGRESS = /^@@p\s+(\d+)\s+(\S+)\s*(.*)$/

export function decodeLog(input) {
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input ?? '')
  if (!buffer.length) return ''
  const text = buffer.toString('utf8')
  if (!text.includes('\uFFFD')) return text
  try {
    return new TextDecoder('gbk').decode(buffer)
  } catch {
    return text
  }
}

export function lastProgress(text) {
  const lines = String(text ?? '').split(/\r?\n/)
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const match = PROGRESS.exec(lines[i].trim())
    if (match) {
      return {
        percent: Number(match[1]),
        phase: match[2],
        message: match[3].trim()
      }
    }
  }
  return null
}

// The panel shows this: progress markers and blank lines are noise, the last
// lines before the exit are the reason.
export function tailLines(text, limit = 12, maxChars = 2000) {
  const rows = String(text ?? '')
    .split(/\r?\n/)
    .map(line => line.trimEnd())
    .filter(line => line.trim() && !PROGRESS.test(line.trim()))
  const tail = rows.slice(-Math.max(1, limit)).join('\n')
  return tail.length > maxChars ? tail.slice(-maxChars) : tail
}
