import { detectInversion } from '../src/core/inversion.js'

const table = {
  question: '概念规定经验',
  cells: {
    check: {
      X: { term: '概念' },
      E: { term: '规定' },
      M: { term: '经验' }
    }
  },
  topTerms: [
    { term: '概念', score: 0.4 },
    { term: '经验', score: 0.3 },
    { term: '规定', score: 0.2 }
  ]
}
const topicRole = {
  true_topic: '经验',
  claimed_topic: '概念',
  relation: 'attribute-of',
  true_slot: 'middle'
}
const settings = { inversion: { subjectShareMin: 0.6, relationConfidenceMin: 0.7 } }

const structural = detectInversion({ question: table.question, table, topicRole, settings })
console.log('structural', structural)
if (!structural.isInversionDetected) throw new Error('structural fallback should detect')

const srlSubject = {
  sentences: [{
    text: '概念规定经验',
    tokens: [
      { id: 1, text: '概念', deprel: 'nsubj', head: 2 },
      { id: 2, text: '规定', deprel: 'root', head: 0 },
      { id: 3, text: '经验', deprel: 'obj', head: 2 }
    ]
  }]
}
const withSrl = detectInversion({ question: table.question, table, topicRole, srl: srlSubject, settings })
console.log('srl-subject', withSrl)
if (!withSrl.isInversionDetected) throw new Error('SRL subject evidence should detect')
if (withSrl.mode !== 'dependency') throw new Error('expected dependency mode')

const srlObject = {
  sentences: [{
    text: '经验规定概念',
    tokens: [
      { id: 1, text: '经验', deprel: 'nsubj', head: 2 },
      { id: 2, text: '规定', deprel: 'root', head: 0 },
      { id: 3, text: '概念', deprel: 'obj', head: 2 }
    ]
  }]
}
const noInversion = detectInversion({ question: '经验规定概念', table, topicRole, srl: srlObject, settings })
console.log('srl-object', noInversion)
if (noInversion.isInversionDetected) throw new Error('SRL object evidence must block structural fallback')

const srlA2Subject = {
  sentences: [{
    text: '概念规定经验',
    tokens: [
      { id: 1, text: '概念', deprel: 'SBV', head: 2 },
      { id: 2, text: '规定', deprel: 'HED', head: 0 },
      { id: 3, text: '经验', deprel: 'VOB', head: 2 }
    ],
    srl: [{ predicate: 1, arguments: [{ type: 'A2', beg: 0, end: 0 }, { type: 'A1', beg: 2, end: 2 }] }]
  }]
}
const a2 = detectInversion({ question: '概念规定经验', table, topicRole, srl: srlA2Subject, settings })
console.log('srl-a2-subject', a2)
if (!a2.isInversionDetected) throw new Error('A2 + SBV must still count as subject evidence')
