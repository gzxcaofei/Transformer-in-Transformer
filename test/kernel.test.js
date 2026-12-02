import assert from 'node:assert/strict'
import test from 'node:test'
import { gateQuestion } from '../src/core/gate.js'
import { evaluate } from '../src/core/pipeline.js'
import { validateManifest } from '../src/core/rules.js'
import { chunkText, splitSentences } from '../src/core/text.js'

const read = (question, options = {}) => evaluate({ question, sessionId: 's', ...options })
const topic = (question, options) => {
  const { claimed, truth, relation, detected } = read(question, options).reading
  return { claimed, truth, relation, detected }
}

test('frozen mediation manifest stays consistent', () => {
  assert.equal(validateManifest().ok, true)
})

const CASES = [
  // question, claimed, true, inversion
  ['伦理如何规范算法？', '伦理', '算法', true],
  ['机器学习如何改变医疗诊断？', '机器学习', '医疗诊断', true],
  ['资本如何支配劳动？', '资本', '劳动', true],
  ['概念本源地规定人类经验的可能性和特性。这句话是什么意思？', '概念', '经验', true],
  ['伦理对算法的规范何以可能？', '伦理', '算法', true],
  ['How does ethics regulate algorithms?', 'ethics', 'algorithms', true],
  ['Wie bestimmt der Begriff die Erfahrung?', 'Begriff', 'Erfahrung', true],
  ['Wie reguliert die Ethik die Algorithmen?', 'Ethik', 'Algorithmen', true],
  ['Wie kann die Ethik die Algorithmen regulieren?', 'Ethik', 'Algorithmen', true],
  ['Inwiefern bestimmt das gesellschaftliche Sein das Bewusstsein?', 'Sein', 'Bewusstsein', true],
  ['In what sense does the concept determine experience?', 'concept', 'experience', true],
  ['Algorithms should foster trust.', 'algorithms', 'trust', true],
  ['黑格尔出于何种考量、为什么把概念理解为“判断功能”', '概念', '概念', false],
  ['按照pippin的解读，所有不同的意识形态是分别预设了什么不同东西而过渡到下一个意识形态的', '意识形态', '意识形态', false],
  ['大语言模型有没有意识？', '大语言模型', '大语言模型', false],
  // predicates outside the lexicon are found by position
  ['量子纠缠是否违反相对论？', '量子纠缠', '相对论', true],
  ['疫苗为什么能预防疾病？', '疫苗', '疾病', true],
  ['权力如何腐蚀人？', '权力', '人', true],
  ['如何提高学习效率？', '学习效率', '学习效率', false],
  ['为什么罗马帝国会衰落？', '罗马帝国', '罗马帝国', false],
  ['幸福可以被量化吗？', '幸福', '幸福', false],
  ['艺术是否需要被理解？', '艺术', '艺术', false],
  ['市场能否自我调节？', '市场', '市场', false],
  ['宗教在现代社会中扮演什么角色？', '宗教', '宗教', false],
  ['气候变化对农业有什么影响？', '气候变化', '农业', true],
  // 自由|和|平等, not 自由|和平|等
  ['自由和平等是否冲突？', '自由', '自由', false],
  ['抑郁症的成因是什么？', '抑郁症', '抑郁症', false],
  // the bearer already stands in the subject slot
  ['算法如何被伦理规范？', '算法', '算法', false],
  ['为什么算法需要伦理？', '算法', '算法', false],
  ['什么是承认？', '承认', '承认', false],
  ['时间的本质是什么？', '时间', '时间', false],
  ['What is the nature of time?', 'time', 'time', false],
  ['Is consciousness determined by matter?', 'consciousness', 'consciousness', false],
  // equals, and a subject phrase that names its bearer
  ['自由意志与决定论的关系是什么？', '自由意志', '自由意志', false],
  ['语言塑造思维还是思维塑造语言？', '语言', '语言', false],
  ['Does language shape thought or does thought shape language?', 'language', 'language', false],
  ['Is ethics external or internal to algorithms?', 'ethics', 'ethics', false],
  ['What role does the body play in perception?', 'body', 'body', false],
  ['What are the limits of reason?', 'reason', 'reason', false],
  ['Woher kommt die Voreingenommenheit der Algorithmen?', 'Voreingenommenheit', 'Algorithmen', false],
  ['Wie werden Algorithmen durch die Ethik reguliert?', 'Algorithmen', 'Algorithmen', false]
]
for (const [question, claimed, truth, detected] of CASES) {
  test(`topic: ${question}`, () => {
    const result = topic(question)
    assert.equal(result.claimed, claimed)
    assert.equal(result.truth, truth)
    assert.equal(result.detected, detected)
  })
}

test('the author\'s example text: ethics claims the subject slot, the algorithm organises the text', () => {
  const text = '人工智能伦理的核心是伦理原则。伦理要求算法透明、数据公正。我们在讨论人工智能时，必须围绕算法决策过程，算法的偏见来自数据，算法的责任也来自算法设计。伦理如何规范人工智能？'
  assert.deepEqual(topic(text), { claimed: '伦理', truth: '算法', relation: 'attribute-of', detected: true })
})

test('an owner named in the subject phrase is acknowledged, not displaced', () => {
  const result = topic('算法的偏见来自哪里？')
  assert.equal(result.truth, '算法')
  assert.equal(result.detected, false)
})

test('a source is no topic', () => {
  assert.equal(topic('皮平如何理解黑格尔的自我意识？').claimed, '自我意识')
  assert.equal(topic('在康德看来，知性如何规定感性？').claimed, '知性')
  assert.equal(read('黑格尔如何批判康德？').ok, false)
})

test('an unrelated corpus never becomes the topic', () => {
  const corpus = splitSentences('伦理是精神的实体。精神在伦理中达到自身。Der Geist ist die Wahrheit des Bewusstseins. 哲学把伦理理解为客观精神的环节。伦理现实是教化的开端。')
    .map((text, i) => ({ ref: `料§${i + 1}`, text }))
  const result = topic('伦理如何规范算法？', { corpus })
  assert.deepEqual([result.claimed, result.truth, result.detected], ['伦理', '算法', true])
})

test('a corpus about the question sharpens it and is cited', () => {
  const corpus = splitSentences('伦理通过责任约束算法。算法的决策来自数据。责任使算法可以追溯。伦理与算法以责任为中介。')
    .map((text, i) => ({ ref: `料§${i + 1}`, text }))
  const result = read('伦理如何规范算法？', { corpus })
  const cell = id => result.table.cells.find(item => item.id === id).value
  assert.equal(result.reading.truth, '算法')
  assert.match(cell('memory|answer|E'), /「[^」]*责任[^」]*」料§/)
  assert.match(cell('presentation|check|M'), /料§/)
  assert.equal(result.topic.middles.includes('责任'), true)
})

test('thresholds are the only switch of the verdict', () => {
  const strict = read('伦理如何规范算法？', { thresholds: { subjectShareMin: 0.6, relationConfidenceMin: 0.99 } })
  assert.equal(strict.reading.detected, false)
})

test('same input, same table', () => {
  const a = read('伦理如何规范算法？')
  const b = read('伦理如何规范算法？')
  assert.deepEqual(a.table, b.table)
})

test('long text without blank lines is still cut into bounded, whole-sentence chunks', () => {
  const text = Array.from({ length: 120 }, (_, i) => `第${i}句说明算法与数据的关系。`).join('')
  const chunks = chunkText(text, 300)
  assert.ok(chunks.length > 3)
  for (const chunk of chunks) assert.ok(chunk.length <= 320 && chunk.endsWith('。'))
  assert.equal(chunks.join('').replace(/\n/g, ''), text)
})

test('a pasted article stays fast and keeps its organising concept', () => {
  const body = Array.from({ length: 400 }, (_, i) => `算法的第${i}种偏见来自数据，制度${i % 7}要求算法的责任可以追溯。`).join('')
  const { question } = gateQuestion(`${body}\n伦理如何规范算法？`)
  assert.ok(question.length <= 8001)
  const started = Date.now()
  const result = topic(question)
  assert.ok(Date.now() - started < 1500)
  assert.equal(result.truth, '算法')
})
