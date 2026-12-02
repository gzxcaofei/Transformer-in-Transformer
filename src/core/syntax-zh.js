// Deterministic shallow parser for Chinese clauses.

import { emptyClause } from './clause.js'
import { ADJECTIVE, ATTRIBUTION, INSTRUCTION, LIGHT, PERSONS, TRANSPARENT } from './lexicon.js'
import { joinable, joinText, segmentUnits } from './terms.js'

const COPULA = new Set(['是', '就是', '便是', '即', '等于', '即是', '乃是', '不是', '并非', '作为'])
const HAVE = new Set(['有', '没有', '有没有'])
const predicateText = unit => (HAVE.has(unit.t) ? '有' : unit.t)
const ASK_MANNER = new Set(['如何', '怎样', '怎么', '怎么样', '为什么', '为何', '何以', '何故', '是否', '能否', '可否', '究竟', '到底'])
const AUX = new Set(['能', '能够', '可以', '可', '可能', '会', '将', '将要', '要', '应', '应该', '应当', '必须', '须', '必然', '不', '没有', '没', '未', '不能', '不会', '不再', '已经', '曾', '曾经', '正在', '仍', '仍然', '只能', '才', '就', '便', '都', '也', '又', '再', '还', '总是', '始终', '一直', '往往', '本质上', '实际上', '直接', '间接', '逐渐', '不断', '真正', '本来', '原本', '所', '试图', '想', '想要'])
const PREP_OBL = new Set(['在', '从', '由', '以', '用', '按', '按照', '根据', '依据', '依照', '基于', '通过', '经过', '经由', '凭借', '借助', '为', '为了', '给', '向', '朝', '往', '围绕', '随着', '沿着', '关于', '作为', '除了', '比', '于'])
const CONJ = new Set(['和', '与', '及', '以及', '或', '或者', '、', '跟', '同', '并', '还是'])
const LOCATIVE = new Set(['上', '下', '中', '里', '内', '外', '之中', '之内', '之间', '时', '后', '前', '之后', '之前', '方面', '来说', '而言', '看来'])
// 而过渡到, 并转向: a second predicate of the same subject.
const SERIAL = new Set(['而', '并', '并且', '且', '从而', '进而', '来', '去'])
const PASSIVE = new Set(['被', '受', '受到', '遭', '遭到'])

const isNominal = unit => unit.cls === 'noun'
const isSlotNoun = unit => unit.cls === 'noun' || unit.cls === 'person' || unit.cls === 'pronoun'

// --- noun phrases -----------------------------------------------------------

// Adjacent nominal units -> terms. Known concepts stay separate (the left one
// owns the right one: 人工智能|伦理); unknown neighbours form one compound.
function compoundRun(units) {
  const terms = []
  let i = 0
  while (i < units.length) {
    const unit = units[i]
    if (unit.concept || unit.cls !== 'noun' && unit.cls !== 'verb') {
      // A verb standing in a noun slot is a nominalised concept (什么是承认).
      terms.push({ t: unit.t, cls: unit.cls === 'verb' ? 'noun' : unit.cls, s: unit.s, e: unit.e, concept: unit.concept })
      i += 1
      continue
    }
    let j = i
    let t = unit.t
    while (j + 1 < units.length && !units[j + 1].concept && (units[j + 1].cls === 'noun' || units[j + 1].cls === 'verb')
      && joinable(units[j], units[j + 1]) && (t + units[j + 1].t).length <= (/[A-Za-z]/.test(t) ? 40 : 8)) {
      t = joinText(t, units[j + 1].t)
      j += 1
    }
    terms.push({ t, cls: 'noun', s: unit.s, e: units[j].e })
    i = j + 1
  }
  return terms
}

// Parse a slice as one noun phrase list. Returns effective heads; possession
// pairs are appended to `poss`. Transparent heads ("本质", "意义") resolve to
// their owner, and the aspect itself is not a topic.
function nounPhrase(list, poss) {
  // 它解释的(是…): a headless 的-phrase names no concept.
  const last = list.findLastIndex(unit => unit.cls !== 'function' || unit.t === '的')
  const headless = list[last]?.t === '的' && list[last - 1]?.cls === 'verb'
  const units = headless ? list.slice(0, last - 1) : list
  const groups = []
  let segments = []
  let run = []
  let glue = 'start'
  const closeRun = () => {
    if (run.length) segments.push({ terms: compoundRun(run), glue })
    run = []
  }
  const closeGroup = () => {
    closeRun()
    if (segments.length) groups.push(segments)
    segments = []
    glue = 'start'
  }
  const light = unit => unit && LIGHT.has(unit.t) && !unit.concept
  units.forEach((unit, i) => {
    // 具有的意义, 采取的策略: the light verb and its 的 carry nothing.
    if (unit.t === '的' && light(units[i - 1]) && units[i - 2]?.t !== '的') return
    if (unit.t === '的' || unit.t === '之') { closeRun(); glue = 'de'; return }
    if (CONJ.has(unit.t)) {
      closeRun()
      // "A 的 X 和 Y": X and Y share the owner A.
      segments.push({ conj: true })
      glue = 'conj'
      return
    }
    if (isSlotNoun(unit) || unit.cls === 'verb') {
      if (ADJECTIVE.has(unit.t)) return
      // 身体…什么: a pronoun never becomes the head of the noun before it.
      if (unit.cls === 'pronoun' && run.length) return
      // 具有意义: the object is the concept, the verb only carries it.
      const next = units[i + 1]
      if (light(unit) && units[i - 1]?.t !== '的' && next && (isSlotNoun(next) || next.cls === 'verb' || next.t === '的')) return
      run.push(unit)
    } else if (unit.cls === 'punct') {
      closeGroup()
    }
  })
  closeGroup()

  const heads = []
  for (const group of groups) {
    let owner = null
    let explicit = false
    let sharedOwner = null
    let current = null
    const push = term => {
      if (term && term.cls === 'noun') heads.push(term)
      else if (term && (term.cls === 'person' || term.cls === 'pronoun')) heads.push(term)
    }
    let pendingConj = false
    for (const segment of group) {
      if (segment.conj) {
        pendingConj = true
        if (current) push(current)
        // Only an explicit 的 distributes over the conjuncts.
        sharedOwner = explicit ? owner : null
        current = null
        owner = null
        explicit = false
        continue
      }
      const terms = segment.terms
      for (let k = 0; k + 1 < terms.length; k += 1) {
        if (terms[k].cls === 'noun') poss.push([terms[k].t, terms[k + 1].t, terms[k].concept ? 0.7 : 0.2])
      }
      const first = terms[0]
      const last = terms[terms.length - 1]
      if (segment.glue === 'de' && current) {
        if (current.cls === 'noun') poss.push([current.t, first.t, 1])
        owner = current
        explicit = true
        current = last
      } else {
        if (pendingConj && sharedOwner && segment.glue === 'conj') {
          if (sharedOwner.cls === 'noun' && first.t !== sharedOwner.t) poss.push([sharedOwner.t, first.t, 1])
          owner = sharedOwner
          explicit = true
        } else {
          owner = terms.length > 1 ? terms[terms.length - 2] : null
        }
        current = last
        pendingConj = false
      }
      if (terms.length > 1) owner = terms[terms.length - 2]
      // "时间的本质": the head is only an aspect of its owner.
      if (owner && TRANSPARENT.has(current.t) && owner.cls === 'noun') {
        const aspect = current.t
        current = { ...owner, aspect }
        owner = null
      }
    }
    push(current)
  }
  return heads
}

// --- clauses -----------------------------------------------------------------

// Predicates the lexicon does not know, found by their place in the clause.
const VERB_FIRST = new Set(['如何', '怎样', '怎么', '能否', '可否'])
const ASPECT = new Set(['了', '着', '过'])
function inferVerbs(units) {
  const out = [...units]
  const unknown = unit => unit?.cls === 'noun' && !unit.concept && !ADJECTIVE.has(unit.t) && !TRANSPARENT.has(unit.t) && unit.t.length <= 4 && /^[㐀-鿿]+$/.test(unit.t)
  const slotBefore = i => out.slice(0, i).some(isSlotNoun)
  const verb = i => { out[i] = { ...out[i], cls: 'verb' } }
  out.forEach((unit, i) => {
    // 信任是…: a verb in front of the copula is its subject.
    if (unit.cls === 'verb' && !slotBefore(i) && /^(是|不是|就是)$/.test(out[i + 1]?.t || '') && out.slice(0, i).every(item => item.cls === 'function')) {
      out[i] = { ...unit, cls: 'noun' }
    }
    // 意识所经验的对象: what follows 所 is a verb.
    if (unit.t === '所' && out[i + 1]?.cls === 'noun' && out[i + 2]?.t === '的') verb(i + 1)
    // 市场能否自我调节: reflexive, not a concept.
    if (unit.t === '自我' && out[i + 1]?.cls === 'verb' && out.slice(0, i).some(item => ASK_MANNER.has(item.t) || AUX.has(item.t))) {
      out[i] = { ...unit, cls: 'function' }
    }
    if (!unknown(unit)) return
    if (ASPECT.has(out[i + 1]?.t) && slotBefore(i)) verb(i)
    // 扮演什么角色
    else if (/^(什么|何种|哪些|怎样的)$/.test(out[i + 1]?.t || '') && !/^(时候|地方|样子|人)$/.test(out[i + 2]?.t || '') && slotBefore(i)) verb(i)
  })
  // 是否违反…, 会衰落, 必然带来…
  const marks = out.map((unit, i) => (ASK_MANNER.has(unit.t) || AUX.has(unit.t) ? i : -1)).filter(i => i >= 0)
  for (const mark of marks.reverse()) {
    let k = mark + 1
    while (out[k] && out[k].cls === 'function' && !PREP_OBL.has(out[k].t) && !PASSIVE.has(out[k].t) && !COPULA.has(out[k].t)) k += 1
    if (!unknown(out[k]) || out[k + 1]?.t === '的') continue
    const next = out[k + 1]
    const opens = VERB_FIRST.has(out[mark].t) && next && (isSlotNoun(next) || next.cls === 'verb')
    if (slotBefore(mark) ? out.slice(k + 1).some(unit => unit.cls === 'verb') && !next?.concept : !opens) continue
    verb(k)
    break
  }
  // 应该被允许
  const passive = out.findIndex(unit => PASSIVE.has(unit.t))
  if (passive >= 0 && !out.slice(passive + 1).some(unit => unit.cls === 'verb')) {
    const last = out.findLastIndex(unit => unknown(unit))
    if (last > passive) verb(last)
  }
  return out
}

// What stands in front of the predicate group: the subject, without the
// modal and the verb that only introduce the group (艺术是否需要被理解).
function subjectPart(units) {
  const cut = units.findIndex((unit, i) => (ASK_MANNER.has(unit.t) || AUX.has(unit.t) || unit.cls === 'verb' && units[i - 1]?.t !== '的') && units.slice(0, i).some(isSlotNoun))
  return cut > 0 ? units.slice(0, cut) : units
}

function pickPredicate(units) {
  const verbs = units.map((unit, i) => (unit.cls === 'verb' ? i : -1)).filter(i => i >= 0)
  const usable = i => {
    const prev = units[i - 1]
    const next = units[i + 1]
    if (prev && (prev.t === '的' || prev.t === '之')) return false
    if (next && next.t === '的' && i + 1 < units.length - 1) return false
    // 社会存在决定社会意识: the first of two verbs is a noun.
    if (next && next.cls === 'verb' && units.slice(i + 2).some(isSlotNoun)) return false
    return true
  }
  const marker = units.findIndex(unit => ASK_MANNER.has(unit.t) || AUX.has(unit.t))
  if (marker >= 0) {
    // 如何提高学习效率: the verb right behind the marker is the predicate.
    const direct = units.findIndex((unit, i) => i > marker && unit.cls !== 'function')
    if (units[direct]?.cls === 'verb' && units[direct + 1] && units[direct + 1].t !== '的') return direct
    const after = verbs.find(i => i > marker && usable(i) && units.slice(marker + 1, i).every(u => u.cls !== 'noun' || PREP_OBL.has(units[marker + 1]?.t)))
    if (after !== undefined) return after
    const later = verbs.find(i => i > marker && usable(i))
    if (later !== undefined) return later
  }
  // A verb between two noun slots, else a verb that closes the clause. A verb
  // that ends the clause may itself be the object (偏见进入决策).
  const between = verbs.find(i => usable(i) && units.slice(0, i).some(isSlotNoun) && (units.slice(i + 1).some(isSlotNoun) || units[i + 1]?.cls === 'verb' && i + 1 === units.length - 1))
  if (between !== undefined) return between
  const first = verbs.find(i => usable(i) && i === units.findIndex(u => u.cls !== 'function' && u.cls !== 'punct'))
  if (first !== undefined && units.slice(first + 1).some(isSlotNoun)) return first
  const have = units.findIndex((unit, i) => HAVE.has(unit.t) && units.slice(0, i).some(isSlotNoun) && units.slice(i + 1).some(isNominal))
  if (have >= 0 && !units.some(unit => unit.t === '什么')) return have
  const closing = verbs.filter(usable).pop()
  if (closing !== undefined && units.slice(0, closing).some(isSlotNoun)) return closing
  return -1
}

function copulaIndex(units) {
  return units.findIndex((unit, i) => COPULA.has(unit.t) && i > 0 && unit.t !== '等于'
    && (unit.t !== '作为' || units.slice(0, i).some(isSlotNoun) && !units.slice(i + 1).some(next => next.cls === 'verb')))
}

// Cut adverbial prepositional phrases out of a span; their nouns become obl.
function extractOblique(units, poss) {
  const rest = []
  const oblique = []
  let i = 0
  while (i < units.length) {
    const unit = units[i]
    if (PREP_OBL.has(unit.t) && i + 1 < units.length && unit.cls !== 'verb') {
      let j = i + 1
      const phrase = []
      while (j < units.length && (isSlotNoun(units[j]) || units[j].t === '的' || CONJ.has(units[j].t) || (units[j].cls === 'verb' && units[j + 1]?.t === '的'))) {
        phrase.push(units[j])
        j += 1
      }
      if (phrase.some(isSlotNoun)) {
        oblique.push(...nounPhrase(phrase, poss))
        while (j < units.length && LOCATIVE.has(units[j].t)) j += 1
        i = j
        continue
      }
    }
    rest.push(unit)
    i += 1
  }
  return { rest, oblique }
}

// "支配劳动的资本" / "资本支配的劳动": the relative clause is its own clause
// and collapses into its head noun.
function collapseRelatives(units, clauses, text) {
  // 意识所经验的对象 = 意识经验的对象
  const out = units.filter((unit, i) => !(unit.t === '所' && units[i + 1]?.cls === 'verb'))
  for (let i = 0; i < out.length; i += 1) {
    const unit = out[i]
    if (unit.cls !== 'verb') continue
    const next = out[i + 1]
    // 它们具有的意义, 黑格尔提出的概念: no concept stands in the relative clause.
    if (next?.t === '的' && out[i + 2] && isNominal(out[i + 2]) && (out[i - 1]?.cls === 'pronoun' || out[i - 1]?.cls === 'person')) {
      out.splice(i - 1, 3)
      i = Math.max(-1, i - 2)
      continue
    }
    if (next?.t === '的' && out[i + 2] && isNominal(out[i + 2]) && i > 0 && isNominal(out[i - 1]) && !ADJECTIVE.has(out[i - 1].t)) {
      // 概念具有的意义: an aspect of its bearer.
      if (TRANSPARENT.has(out[i + 2].t)) {
        out.splice(i, 3)
        i -= 1
        continue
      }
      const clause = emptyClause(text)
      clause.kind = 'action'
      clause.pred = unit.t
      clause.subj = [out[i - 1].t]
      clause.obj = [out[i + 2].t]
      clause.relative = true
      clauses.push(clause)
      out.splice(i - 1, 3)
      i = Math.max(-1, i - 2)
      continue
    }
    if (next && isNominal(next) && out[i + 2]?.t === '的' && out[i + 3] && isNominal(out[i + 3]) && (i === 0 || !isSlotNoun(out[i - 1]))
      && !(i > 0 && (AUX.has(out[i - 1].t) || ASK_MANNER.has(out[i - 1].t)))
      && i + 3 < out.length && out.slice(0, i).every(u => !isSlotNoun(u)) && out.slice(i + 4).some(u => u.cls === 'verb' || COPULA.has(u.t))) {
      const clause = emptyClause(text)
      clause.kind = 'action'
      clause.pred = unit.t
      clause.subj = [out[i + 3].t]
      clause.obj = [next.t]
      clause.relative = true
      clauses.push(clause)
      out.splice(i, 3)
      i -= 1
    }
  }
  return out
}

// 本源地规定, 实际上是: the word before 地 / 上 is an adverb, not a noun.
const ADVERB_STEM = new Set(['实际', '本质', '事实', '原则', '理论', '客观', '主观', '根本', '总体', '整体', '大体', '基本', '逻辑', '历史'])
function dropAdverbials(units) {
  const dropped = new Set()
  units.forEach((unit, i) => {
    const mark = units[i + 1]
    if (!mark || mark.s !== unit.e) return
    const predicated = units.slice(i + 2).some(next => next.cls === 'verb' || COPULA.has(next.t))
    if (mark.t === '地' && predicated) { dropped.add(i); dropped.add(i + 1) }
    if (mark.t === '上' && predicated && ADVERB_STEM.has(unit.t)) { dropped.add(i); dropped.add(i + 1) }
  })
  return units.filter((unit, i) => !dropped.has(i))
}

export function parseZhClause(text, vocabulary, previousSubject) {
  const all = dropAdverbials(segmentUnits(text, vocabulary, 'zh'))
  const opening = all.find(unit => unit.cls !== 'function' && unit.cls !== 'punct' && unit.cls !== 'pronoun')
  const instruction = Boolean(opening && INSTRUCTION.has(opening.t))
  const raw = stripSource(all).filter(unit => unit.cls !== 'meta')
  // A 塑造 B 还是 B 塑造 A: two predications, not one object.
  const predicated = list => list.some(u => u.cls === 'verb' || u.t === '在')
  const either = raw.findIndex((unit, i) => unit.t === '还是' && predicated(raw.slice(0, i)) && predicated(raw.slice(i + 1)))
  if (either > 0) {
    const left = parseZhUnits(raw.slice(0, either), text, previousSubject)
    const right = parseZhUnits(raw.slice(either + 1), text, left[left.length - 1]?.subj)
    return [...left, ...right].map(clause => ({ ...clause, alternative: true, sure: true }))
  }
  // 并简介其背景: an order about the answer, not a statement.
  return parseZhUnits(raw, text, previousSubject).map(clause => (instruction ? { ...clause, instruction } : clause))
}

const VIEWING = new Set(['看待', '讨论', '探讨', '考察'])

// Strip the source of a statement: 在 A 看来 / 按照 A 的解读 / A 认为 / A 如何理解.
// What a person says about X is a clause about X.
function stripSource(units) {
  let rest = units
  if (/^(在|按照|按|根据|依据|依照|照)$/.test(rest[0]?.t || '')) {
    const end = rest.findIndex((unit, i) => i > 0 && i <= 6 && /^(看来|来看|而言|来说|说法|理解|解读|看法|观点|叙述|论述|意思|要求)$/.test(unit.t))
    if (end > 0 && rest.slice(1, end).every(unit => unit.cls !== 'verb' || ATTRIBUTION.has(unit.t))) rest = rest.slice(end + 1)
  }
  const verb = rest.findIndex((unit, i) => unit.cls === 'verb' && ATTRIBUTION.has(unit.t) && rest[i - 1]?.t !== '的' && rest[i + 1]?.t !== '的')
  if (verb > 0 && verb <= 5) {
    const source = rest.slice(0, verb).filter(isSlotNoun)
    const after = rest.slice(verb + 1)
    // A person, a name in Latin letters, nobody ("如何理解 X"), or a discipline
    // that looks at X.
    const named = unit => unit.cls === 'person' || unit.cls === 'pronoun' || (!unit.concept && /^([a-z]+|[A-Z][a-z]+)$/.test(unit.t))
    const views = VIEWING.has(rest[verb].t)
    if (source.length === 0 || source.some(named) || views) rest = after.filter((unit, i) => !(i === 0 && /^(了|为|到|过)$/.test(unit.t)))
  }
  return rest
}

// 存在先于本质: a concept in front of the predicate is a noun even when the
// word can also be a verb.
function nominaliseConcepts(units) {
  const out = [...units]
  out.forEach((unit, i) => {
    if (unit.cls !== 'verb') return
    const noun = () => { out[i] = { ...unit, cls: 'noun' } }
    if (unit.concept && out[i + 1]?.cls === 'verb' && out.slice(i + 2).some(isSlotNoun)) noun()
    // 承认与真理, 解释和理解: joined as equals, unless both govern one object
    // (规范和约束算法).
    else if (CONJ.has(out[i + 1]?.t) && out[i + 2] && !(out[i + 2].cls === 'verb' && out[i + 3] && isSlotNoun(out[i + 3]))) {
      if (isSlotNoun(out[i + 2]) || out[i + 2].cls === 'verb') noun()
    } else if (CONJ.has(out[i - 1]?.t) && out[i - 2]?.cls === 'noun' && !(out[i + 1] && isSlotNoun(out[i + 1]))) noun()
  })
  return out
}

// X 是(分别, 被)V…的: an emphatic frame, not a predication by 是.
function unframe(units) {
  const end = units.findLastIndex(unit => unit.cls !== 'punct' && unit.t !== '吗' && unit.t !== '呢')
  const copula = units.findIndex((unit, i) => unit.t === '是' && i > 0)
  if (units[end]?.t !== '的' || copula < 0 || !units.slice(copula + 1, end).some(unit => unit.cls === 'verb')) return units
  return units.filter((_, i) => i !== copula && i !== end)
}

function parseZhUnits(raw, text, previousSubject) {
  const clauses = []
  const units = collapseRelatives(nominaliseConcepts(inferVerbs(unframe(raw))), clauses, text)
  const clause = emptyClause(text)
  const concepts = units.filter(isSlotNoun)
  if (concepts.length === 0 && !units.some(unit => unit.cls === 'verb')) return clauses

  // 从 A 向 B 的转化
  const passage = matchPassage(units)
  // A 对 B 的规范 / A 对 B 进行规范
  const towards = matchTowards(units)
  const passive = units.findIndex(unit => PASSIVE.has(unit.t))
  const dispose = units.findIndex((unit, i) => (unit.t === '把' || unit.t === '将') && units[i + 1] && isSlotNoun(units[i + 1]) && units.slice(i + 1).some(u => u.cls === 'verb'))
  const relation = matchRelation(units)

  if (relation) {
    clause.kind = 'relation'
    clause.sure = true
    clause.pred = relation.pred
    clause.coord = heads(nounPhrase(relation.units, clause.poss)).filter(term => !PERSONS.has(term))
    clause.subj = clause.coord.slice()
  } else if (passage) {
    clause.kind = 'action'
    clause.sure = true
    clause.pred = passage.pred
    const source = heads(nounPhrase(passage.from, clause.poss))
    const mover = heads(nounPhrase(extractOblique(passage.before, clause.poss).rest, clause.poss))
    // 意识从 A 发展到 B: the mover is the subject and A its ground.
    clause.subj = mover.length ? mover : source
    clause.obl = mover.length ? source : []
    clause.obj = heads(nounPhrase(passage.to, clause.poss))
  } else if (towards) {
    clause.kind = 'action'
    clause.sure = true
    clause.pred = towards.pred
    clause.subj = heads(nounPhrase(towards.subject, clause.poss))
    clause.obj = heads(nounPhrase(towards.object, clause.poss))
    if (towards.rest.length) clause.obl = heads(nounPhrase(towards.rest, clause.poss))
  } else if (passive > 0 && units.slice(passive + 1).some(u => u.cls === 'verb')) {
    const verb = passive + 1 + units.slice(passive + 1).findIndex(u => u.cls === 'verb')
    const before = extractOblique(subjectPart(units.slice(0, passive)), clause.poss)
    clause.kind = 'action'
    clause.passive = true
    clause.pred = units[verb].t
    // The surface subject is the patient; the agent sits after 被.
    clause.surface = heads(nounPhrase(before.rest, clause.poss))
    clause.subj = heads(nounPhrase(units.slice(passive + 1, verb), clause.poss))
    clause.obj = clause.surface.slice()
    clause.obl = heads(before.oblique)
  } else if (dispose >= 0) {
    const verb = dispose + 1 + units.slice(dispose + 1).findIndex(u => u.cls === 'verb')
    const before = extractOblique(subjectPart(units.slice(0, dispose)), clause.poss)
    clause.kind = 'action'
    clause.pred = units[verb].t
    clause.subj = heads(nounPhrase(before.rest, clause.poss))
    clause.obj = heads(nounPhrase(units.slice(dispose + 1, verb), clause.poss))
    clause.obl = [...heads(before.oblique), ...heads(nounPhrase(units.slice(verb + 1), clause.poss))]
  } else {
    const copula = copulaIndex(units)
    const predicate = pickPredicate(units)
    const asksWhat = units.some(unit => unit.t === '什么' || unit.t === '何' || unit.t === '哪些')
    const useCopula = copula >= 0 && (predicate < 0 || copula < predicate && !units.slice(copula + 1, predicate).some(u => ASK_MANNER.has(u.t)) && !startsAsk(units, copula))
    if (copula === 0 || (useCopula && copula > 0)) {
      const before = extractOblique(units.slice(0, copula), clause.poss)
      const after = units.slice(copula + 1)
      clause.kind = asksWhat ? 'ask' : 'copula'
      clause.pred = units[copula].t
      const subject = nounPhrase(before.rest, clause.poss)
      clause.subj = heads(subject)
      clause.aspect = subject.find(item => item.aspect)?.aspect || ''
      clause.obl = heads(before.oblique)
      const complement = heads(nounPhrase(after, clause.poss))
      // 什么是 X: the asked term is the topic.
      if (clause.subj.length === 0 && asksWhat) clause.subj = complement
      else clause.obj = complement
    } else if (predicate >= 0) {
      const before = extractOblique(units.slice(0, predicate), clause.poss)
      let end = units.length
      let serial = -1
      for (let k = predicate + 1; k < units.length; k += 1) {
        if (COPULA.has(units[k].t) && units.slice(predicate + 1, k).some(isSlotNoun)) { end = k; break }
        if (units[k].cls === 'verb' && SERIAL.has(units[k - 1].t) && k - 1 > predicate && units.slice(k + 1).some(isSlotNoun)) { end = k - 1; serial = k; break }
      }
      const after = extractOblique(units.slice(predicate + 1, end), clause.poss)
      clause.kind = 'action'
      clause.pred = predicateText(units[predicate])
      clause.subj = heads(nounPhrase(before.rest, clause.poss))
      clause.obj = heads(nounPhrase(after.rest, clause.poss))
      clause.obl = [...heads(before.oblique), ...heads(after.oblique)]
      // X 如何 / 是否 / 能否 V Y states its slots outright.
      const marker = units.findIndex(unit => ASK_MANNER.has(unit.t))
      clause.sure = marker > 0 && marker < predicate && clause.subj.length > 0 && clause.obj.length > 0
        && units.slice(marker + 1, predicate).every(unit => unit.cls === 'function')
      if (clause.subj.length === 0 && previousSubject?.length && before.rest.every(u => u.cls === 'function')) {
        clause.subj = previousSubject.slice()
        clause.implied = true
      }
      if (serial > 0) {
        clauses.push(clause)
        return [...clauses, ...parseZhUnits(units.slice(serial), text, clause.subj)]
      }
    } else {
      // X 在 Y 之内 / 之外: a location is said of X.
      const place = units.findIndex((unit, i) => unit.t === '在' && units.slice(i + 1).some(isSlotNoun) && (units.slice(0, i).some(isSlotNoun) || previousSubject?.length))
      const list = nounPhrase(place >= 0 ? units.slice(0, place) : units, clause.poss)
      clause.subj = heads(list)
      clause.aspect = list.find(item => item.aspect)?.aspect || ''
      if (place >= 0 && clause.subj.length === 0) {
        clause.subj = previousSubject.slice()
        clause.implied = true
      }
      if (place >= 0) {
        clause.kind = 'action'
        clause.pred = '在'
        clause.obl = heads(nounPhrase(units.slice(place + 1), clause.poss)).filter(term => !clause.subj.includes(term))
      } else if (asksWhat) clause.kind = 'ask'
      else {
        // 算法能否公正: what follows the modal is said of what precedes it.
        const mark = units.findIndex((unit, i) => (ASK_MANNER.has(unit.t) || AUX.has(unit.t)) && units.slice(0, i).some(isSlotNoun))
        const said = mark > 0 ? heads(nounPhrase(units.slice(mark + 1), [])) : []
        if (said.length) {
          clause.kind = 'copula'
          clause.pred = units[mark].t
          clause.poss = []
          clause.subj = heads(nounPhrase(units.slice(0, mark), clause.poss))
          clause.obj = said
        }
      }
    }
  }
  clauses.push(clause)
  return clauses
}

function startsAsk(units, copula) {
  // 是如何 / 是怎样: the copula only frames the real predicate.
  return units.slice(copula + 1, copula + 3).some(unit => ASK_MANNER.has(unit.t))
}

// Slot fillers without pronouns: 什么, 它, 这 name no concept.
function heads(list) {
  return [...new Set(list.filter(item => item.cls !== 'pronoun').map(item => item.t))]
}

function matchPassage(units) {
  const from = units.findIndex(unit => unit.t === '从' || unit.t === '由')
  if (from < 0) return null
  const to = units.findIndex((unit, i) => i > from + 1 && (unit.t === '到' || unit.t === '向' || unit.t === '至' || /^(发展到|过渡到|上升到|转化为|发展为|转变为|变为|走向)$/.test(unit.t)))
  if (to < 0) return null
  const source = units.slice(from + 1, to).filter(u => isSlotNoun(u) || u.t === '的' || CONJ.has(u.t))
  let j = to + 1
  while (j < units.length && (isSlotNoun(units[j]) || CONJ.has(units[j].t))) j += 1
  const target = units.slice(to + 1, j)
  if (!source.some(isSlotNoun) || !target.some(isSlotNoun)) return null
  const verb = units.slice(j).find(u => u.cls === 'verb') || (units[to].cls === 'verb' ? units[to] : null) || units.slice(from, to).find(u => u.cls === 'verb')
  return { before: units.slice(0, from).filter(u => !COPULA.has(u.t)), from: source, to: target, pred: verb ? verb.t : '→' }
}

const EFFECT = new Set(['影响', '作用', '意义', '好处', '坏处', '威胁', '帮助', '贡献', '冲击', '启示', '价值', '约束', '限制'])
function matchTowards(units) {
  const at = units.findIndex(unit => unit.t === '对' || unit.t === '对于')
  if (at < 0) return null
  let j = at + 1
  while (j < units.length && (isSlotNoun(units[j]) || CONJ.has(units[j].t) || (units[j].t === '的' && isSlotNoun(units[j + 1] || {})))) j += 1
  const object = units.slice(at + 1, j)
  if (!object.some(isSlotNoun)) return null
  const before = units.slice(0, at)
  // 气候变化对农业有什么影响
  const effect = units.findIndex((unit, i) => i > j && EFFECT.has(unit.t))
  if (effect > 0 && units.slice(j, effect).some(unit => /^(有|没有|有没有|产生|造成|具有|起|起到)$/.test(unit.t)) && before.some(isSlotNoun)) {
    return { subject: before, object, pred: units[effect].t, rest: [] }
  }
  const verbAt = units.findIndex((unit, i) => i >= j && unit.cls === 'verb')
  if (verbAt < 0) return null
  const between = units.slice(j, verbAt)
  if (between.some(isSlotNoun)) return null
  if (!before.some(isSlotNoun)) {
    // 对算法的规范 (no agent)
    return { subject: [], object, pred: units[verbAt].t, rest: units.slice(verbAt + 1).filter(isSlotNoun) }
  }
  return { subject: before, object, pred: units[verbAt].t, rest: [] }
}

// A 和 B 的关系 / 区别; A 与 B 有什么区别; A 还是 B
function matchRelation(units) {
  const conj = units.findIndex((unit, i) => i > 0 && CONJ.has(unit.t))
  if (conj < 0) return null
  const tail = units.findIndex((unit, i) => i > conj && /^(关系|区别|差异|差别|联系|异同|不同|对立|统一|矛盾)$/.test(unit.t))
  if (tail < 0) return null
  if (units.slice(0, tail).some(unit => unit.cls === 'verb')) return null
  return { units: units.slice(0, tail).filter(unit => unit.t !== '是' && unit.t !== '有' && unit.t !== '什么' && unit.t !== '之间'), pred: units[tail].t }
}

