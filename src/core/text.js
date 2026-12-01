// Deterministic lexical utilities for the M1 kernel.
// No external model, no network, no prompt: tokenization + TF-IDF only.

const STOP = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'has', 'are', 'was', 'were',
  'but', 'not', 'you', 'your', 'its', 'it', 'is', 'of', 'to', 'in', 'on', 'as', 'at', 'by',
  'or', 'an', 'a', 'be', 'we', 'they', 'he', 'she', 'his', 'her', 'their', 'our', 'which',
  'what', 'why', 'how', 'when', 'where', 'who', 'will', 'would', 'can', 'could', 'should',
  'may', 'might', 'do', 'does', 'did', 'been', 'being', 'than', 'then', 'there', 'here',
  '的', '了', '和', '与', '在', '是', '有', '我', '你', '他', '她', '它', '们', '这', '那',
  '一个', '一种', '以及', '因为', '所以', '但是', '如果', '就', '都', '也', '而', '之',
  '其', '所', '为', '以', '于', '与', '及', '或', '被', '把', '对', '从', '到', '中', '上',
  '下', '里', '外', '这个', '那个', '什么', '怎么', '为什么', '如何', '可以', '能够', '应该'
])

export function splitSentences(text) {
  return String(text || '')
    .split(/(?<=[。！？!?；;])\s*|\n+/)
    .map(s => s.trim())
    .filter(Boolean)
}

export function tokenize(text) {
  const s = String(text || '').toLowerCase();
  const latin = s.match(/[a-zäöüß][a-zäöüß'-]{2,}/g) || [];
  const cjk = s.match(/[\u4e00-\u9fff]/g) || [];
  const bigrams = [];
  for (let i = 0; i < cjk.length - 1; i += 1) bigrams.push(cjk[i] + cjk[i + 1]);
  return [...latin, ...bigrams].filter(t => t.length >= 2 && !STOP.has(t));
}

export function termFrequency(tokens) {
  const map = new Map();
  for (const t of tokens) map.set(t, (map.get(t) || 0) + 1);
  return map;
}

export function uniqueTerms(texts) {
  const map = new Map();
  for (const text of texts) {
    for (const t of tokenize(text)) map.set(t, (map.get(t) || 0) + 1);
  }
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([term, freq]) => ({ term, freq }));
}

export function chunkText(text, maxChars = 900) {
  const paragraphs = String(text || '').split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
  const chunks = [];
  let buf = '';
  for (const p of paragraphs) {
    if ((buf + '\n\n' + p).length > maxChars && buf) {
      chunks.push(buf);
      buf = p;
    } else {
      buf = buf ? buf + '\n\n' + p : p;
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

export function containsTerm(text, term) {
  return String(text || '').toLowerCase().includes(String(term || '').toLowerCase());
}
