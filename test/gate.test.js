import assert from 'node:assert/strict'
import test from 'node:test'
import { cleanQuestion, gateQuestion } from '../src/core/gate.js'

const PASS = [
  '伦理如何规范算法？',
  '什么是承认？',
  '按照黑格尔的看法，概念为什么先于经验？',
  '请用一段中文回答：概念本源地规定人类经验的可能性和特性，不要谈插件、工具或实现。',
  '技术的本质是什么',
  'How does ethics regulate algorithms?',
  'Was ist das Verhältnis von Methode und System bei Hegel?',
  '黑格尔的逻辑学和逻辑科学的区别'
]
const SKIP = [
  '1.令牌存好了。2.仓库用 Transformer-in-Transformer、公开、owner 取令牌账号',
  '你把我们所有的对话记录，和我发给你的文件，和你自己生成的文档压缩成一个文件发给我，不需要用自然语言或md文档',
  '按照我之前的要求讨论，这个插件的ui和功能还是要改。',
  'Settings → Plugins → Transformer in Transformer，显示 Unexpected token JSON 错误',
  '帮我把这个文件夹打包上传到 GitHub',
  '修复登录按钮的报错',
  'Please fix the failing build and push the commit',
  '继续', '好的', 'ok', ''
]
for (const question of PASS) test(`asks: ${question}`, () => assert.equal(gateQuestion(question).ok, true))
for (const question of SKIP) test(`not a question: ${question || '(empty)'}`, () => assert.equal(gateQuestion(question).ok, false))

test('instructions, code, paths, links and earlier tables are removed', () => {
  assert.equal(cleanQuestion('请用一段话回答：概念为什么先于经验？'), '概念为什么先于经验？')
  assert.equal(cleanQuestion('概念为什么先于经验？\n[table27 v3]\nquestion|check|X|x="y" 1.00'), '概念为什么先于经验？')
  assert.equal(cleanQuestion('[table27 v3]\nquestion|check|X|x="y" 1.00'), '')
  assert.equal(cleanQuestion('概念为什么先于经验？\n<table27 v="3">\nQ|检验|X|主词=概念 1.00\n</table27>'), '概念为什么先于经验？')
  assert.equal(cleanQuestion('<table27 v="3">\nQ|检验|X|主词=概念 1.00\n</table27>\n概念为什么先于经验？'), '概念为什么先于经验？')
  assert.doesNotMatch(cleanQuestion('看 https://example.com/a?b=c 和 /Users/x/y.txt\n```js\nconst a = 1\n```\n什么是承认？'), /https|Users|const/)
  assert.equal(cleanQuestion('> 引用的话\n什么是承认？'), '什么是承认？')
})
