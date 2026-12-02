// Which messages are questions for the table.
//
// The gate removes what is not argument (code, paths, links, attachments,
// earlier tables) and then compares two counts: operational tokens against
// conceptual structure. A request to run, install or fix something is not a
// predication and must not become a table.

import { META, OPERATION } from './lexicon.js'
import { TABLE_MARKER } from './table.js'
import { normalize } from './text.js'

const OPERATION_LIST = [...OPERATION].sort((a, b) => b.length - a.length)
const CONCEPTUAL = /为什么|为何|何以|如何|怎样|怎么|是否|能否|什么是|是什么|意味|关系|区别|本质|意义|概念|\b(how|why|what|whether|which|does|is|are|wie|warum|was|inwiefern)\b/gi
const IMPERATIVE = /^(请你?|麻烦你?|帮我|帮忙|给我|把|将|用|打开|运行|执行|安装|卸载|删除|修改|修复|生成|写|创建|新建|上传|下载|发|发给我|压缩|打包|保存|导出|重启|提交|推送|检查|测试|继续|开始|停止|please|run|fix|install|create|open|delete|commit|push|build|deploy|write|generate|add|remove|update|refactor|bitte)/i

/** Remove everything that is not the user's own argument. */
export function cleanQuestion(raw) {
  let text = normalize(raw)
  text = text.replace(/<table27\b[\s\S]*?<\/table27>/g, ' ')
  const marker = text.search(TABLE_MARKER)
  if (marker >= 0) text = text.slice(0, marker)
  text = text
    .replace(/<(system-reminder|attachment|context|file)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`\n]*`/g, ' ')
    .replace(/\bhttps?:\/\/\S+/gi, ' ')
    .replace(/(^|\s)@?"?(?:[A-Za-z]:\\|~?\/)[^\s"]+"?/g, ' ')
    .replace(/^\s*>.*$/gm, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim()
  // "请用一段话回答：X": the part before the colon instructs, X asks.
  const colon = text.search(/[：:]/)
  if (colon > 0 && colon < 60 && text.length > colon + 4) {
    const head = text.slice(0, colon)
    if (/(请|回答|简要|解释|说说|谈谈|分析|问题|用.{0,8}(话|段|句|字)|answer|question|explain)/i.test(head) && !/[。？?！!]/.test(head)) text = text.slice(colon + 1).trim()
  }
  return text
}

/** The statement without the words that only ask about the statement. */
export function statementOf(question) {
  const stripped = question
    .replace(/[，,。；;]?\s*(这|那|上面|以上)?(句|段|番)?话?(到底|究竟)?(是|有)什么(意思|含义|涵义)[？?]?\s*$/, '')
    .replace(/[，,。；;]\s*(这|那)?(样|个|句话|种说法)?(理解|说)?(对吗|对不对|正确吗|是这样吗|是否正确)[？?]?\s*$/, '')
    .trim()
  return stripped.length >= 4 ? stripped : question
}

function countOperations(text) {
  let rest = text.toLowerCase()
  let count = 0
  for (const word of OPERATION_LIST) {
    const low = word.toLowerCase()
    if (/^[a-z]/.test(low)) {
      const hits = rest.match(new RegExp(`\\b${low}\\b`, 'g'))
      if (hits) { count += hits.length; rest = rest.replace(new RegExp(`\\b${low}\\b`, 'g'), ' ') }
    } else {
      const parts = rest.split(low)
      if (parts.length > 1) { count += parts.length - 1; rest = parts.join(' ') }
    }
  }
  return count
}

// A pasted article is read from its opening and its end, where the asking is.
const HEAD = 6000
const TAIL = 2000
const clip = text => (text.length > HEAD + TAIL ? `${text.slice(0, HEAD)}\n${text.slice(-TAIL)}` : text)

/** -> { ok, reason, question } */
export function gateQuestion(raw) {
  const cleaned = cleanQuestion(raw)
  const question = clip(cleaned)
  if (question.length < 2) return { ok: false, reason: 'empty', question }
  // "不要谈插件、工具": a negated mention is not a request.
  const positive = question.replace(/(不要|不用|无需|别|don't|do not)[^，,。.；;]*/gi, ' ')
  const operations = countOperations(positive)
  const asks = (positive.match(CONCEPTUAL) || []).length + (/[？?]/.test(positive) ? 1 : 0)
  // Mostly code, paths or links: the words around them ask for work.
  const technical = normalize(raw).length - cleaned.length > cleaned.length * 2 ? 1 : 0
  const imperative = IMPERATIVE.test(positive.trim()) ? 1 : 0
  const operationScore = operations * 2 + technical * 2 + imperative
  const conceptScore = asks * 1.5 + Math.min(3, positive.length / 40)
  if (operations > 0 && operationScore > conceptScore) return { ok: false, reason: 'operation', question }
  if (imperative && asks === 0 && operations > 0) return { ok: false, reason: 'operation', question }
  const onlyMeta = [...META].some(word => question === word) || /^(好的?|可以|继续|是的?|对|不对|嗯+|谢谢|ok|yes|no|thanks?|继续工作|go on)[。.!！\s]*$/i.test(question)
  if (onlyMeta) return { ok: false, reason: 'meta', question }
  return { ok: true, reason: 'question', question }
}
