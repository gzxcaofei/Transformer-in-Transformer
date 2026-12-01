import { isMetaQuestion, cleanQuestion } from '../src/core/meta.js'

const cases = [
  ['按照我之前的要求讨论，这个插件的ui和功能还是要改。', true],
  ['Settings → Plugins → 辩证检验，显示 Unexpected token JSON 错误', true],
  ['请用一段中文回答：概念本源地规定人类经验的可能性和特性，不要谈插件、工具或实现。', false],
  ['按照黑格尔的看法，概念为什么先于经验？', false]
]
for (const [text, expected] of cases) {
  const actual = isMetaQuestion(text)
  console.log(JSON.stringify({ text, expected, actual }))
  if (actual !== expected) throw new Error(`meta gate mismatch: ${text}`)
}
const cleaned = cleanQuestion('请用一段中文回答：概念本源地规定人类经验的可能性和特性，这句话是什么意思？')
console.log('cleaned', cleaned)
if (!cleaned.startsWith('概念本源地规定')) throw new Error('instruction prefix was not removed')
