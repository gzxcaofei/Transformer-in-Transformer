// The only writer of the table. Pre-step and the settings panel both go through
// these operations, and every operation runs in one queue, so two sessions or a
// session and the panel can never overwrite each other.

import { statementOf } from '../core/gate.js'
import { evaluate, evidenceOf } from '../core/pipeline.js'
import { CORE_IDS, emptyTable, isEmptyTable, rowsOf, tableFromRows, valueAt } from '../core/table.js'
import { languageOf } from '../core/text.js'
import { providerSyntax } from '../semantic/srl.js'
import { loadSettings } from '../store/settings.js'

const CORPUS_QUESTION_SENTENCES = 40
const SESSION_QUESTIONS = 60

export class TableError extends Error {
  constructor(code) {
    super(code)
    this.code = code
  }
}

export function createService({ store, storageDir }) {
  let queue = Promise.resolve()
  const exclusive = task => {
    const run = queue.then(task, task)
    queue = run.then(() => undefined, () => undefined)
    return run
  }
  const settings = () => loadSettings(storageDir)
  const drafts = new Map()

  // Syntax is asked for outside the queue: a slow provider must not hold the
  // other sessions.
  async function syntaxFor(question, signal) {
    const active = settings()
    if (!active.srl) return null
    return providerSyntax(active.srl, statementOf(question), languageOf(question), {
      signal,
      onError: error => store.log({ event: 'srl-unavailable', provider: active.srl, error: String(error?.message || error) })
    })
  }

  const acceptance = ({ claimed, truth }) => ({ claimed, truth, decision: 'accept', at: new Date().toISOString() })
  const displaced = reading => Boolean(reading) && reading.claimed !== reading.truth
  const acceptedIn = turns => turns
    .filter(turn => turn.decision === 'accept' && displaced(turn.reading))
    .map(turn => ({ ...acceptance(turn.reading), at: turn.at }))

  function compute({ question, syntax, sessionId, reply, previousMessageId }, accepted = []) {
    const turns = store.turns()
    const lastHere = [...turns].reverse().find(turn => turn.sessionId === sessionId)
    return evaluate({
      question,
      syntax,
      turns,
      // "为什么？" after an unrelated message does not continue the old topic.
      follows: !previousMessageId || !lastHere?.messageId || lastHere.messageId === previousMessageId,
      rulings: [...store.rulings(), ...accepted],
      corpus: store.corpusSentences(),
      sessionId,
      reply,
      previous: store.loadTable(),
      thresholds: settings().inversion,
      version: turns.length + 1
    })
  }

  const snapshot = turn => ({ ...tableFromRows(turn.table.cells, turn.table.version), turnId: turn.id })
  const snapshotBefore = turns => (turns.length ? snapshot(turns[turns.length - 1]) : emptyTable())
  const show = (table, turnId) => store.saveTable({ version: table.version, turnId, updatedAt: new Date().toISOString(), cells: table.cells })

  function write(result, meta) {
    const turns = store.turns()
    const id = store.newId()
    const version = turns.length + 1
    const table = { ...result.table, version, turnId: id }
    store.appendTurn({
      id,
      at: new Date().toISOString(),
      n: version,
      sessionId: meta.sessionId ?? null,
      messageId: meta.messageId ?? null,
      source: meta.source,
      question: result.question,
      engine: result.engine,
      clauses: result.clauses,
      contexts: result.contexts,
      reply: result.reply,
      reading: result.reading,
      decision: meta.decision,
      score: result.decision.change.score,
      differentiation: result.differentiation,
      table: { version, cells: rowsOf(table) }
    })
    show(table, id)
    return table
  }

  // The view after turns or corpus changed. Same tail turn and nothing else
  // touched: its stored snapshot, bit for bit. Otherwise it is computed again.
  function rebuild({ recompute }) {
    const turns = store.turns()
    if (turns.length === 0) {
      store.saveTable(emptyTable())
      return
    }
    const last = turns[turns.length - 1]
    const before = turns.slice(0, -1)
    const result = recompute && evaluate({
      question: last.question,
      parsed: last,
      turns: before,
      rulings: [...acceptedIn([last]), ...store.rulings()],
      corpus: store.corpusSentences(),
      sessionId: last.sessionId,
      previous: snapshotBefore(before),
      thresholds: settings().inversion,
      version: turns.length
    })
    if (result?.ok) {
      store.appendTable(last.id, { version: turns.length, cells: rowsOf(result.table) })
      show(result.table, last.id)
    } else {
      show({ ...snapshot(last), version: turns.length }, last.id)
    }
  }

  function done(kind, label, extra = {}) {
    const action = { at: new Date().toISOString(), kind, label, version: store.loadTable().version }
    store.saveLastAction(action)
    return { ok: true, action, ...extra }
  }

  return {
    store,
    settings,

    /** Pre-step, phase 1: compute, write nothing. */
    async draft({ question, sessionId, reply, previousMessageId, signal }) {
      const input = { question, syntax: await syntaxFor(question, signal), sessionId, reply, previousMessageId }
      return exclusive(() => ({ ...compute(input), input }))
    },

    /** Pre-step, phase 2: write the reading on the state as it is now. */
    commit(draft, { decision, messageId, source = 'question' }) {
      return exclusive(() => {
        // Read again: another session may have written while the human was
        // deciding, and what was accepted is part of the structure now.
        const accepted = decision === 'accept' && displaced(draft.reading) ? [acceptance(draft.reading)] : []
        const result = compute(draft.input, accepted)
        if (!result.ok) return null
        return write(result, { sessionId: draft.input.sessionId, messageId, source, decision })
      })
    },

    /** The human keeps the own wording: remember the ruling, leave the table. */
    reject(draft) {
      return exclusive(() => {
        if (!displaced(draft.reading)) return
        store.appendRuling({
          id: store.newId(),
          at: new Date().toISOString(),
          sessionId: draft.input.sessionId ?? null,
          claimed: draft.reading.claimed,
          truth: draft.reading.truth,
          decision: 'reject',
          question: draft.question
        })
      })
    },

    evidence: evidenceOf,

    /**
     * 更新: enable the chosen texts, read the chosen sessions again from their
     * first question to the last, and write one table. Nothing is stored until
     * a needed confirmation is given; `confirm` carries the draft id back.
     */
    async update({ sessions = [], files = [], texts = [] }) {
      if (sessions.length === 0 && files.length === 0 && texts.length === 0) throw new TableError('NO_SELECTION')
      const prepared = []
      // A file is one question of its own; choosing sessions beside it is ignored.
      for (const session of texts.length > 0 ? [] : sessions) {
        // Every question counts: no gate decides what is worth a table.
        const questions = session.questions.slice(-SESSION_QUESTIONS)
        for (const [i, item] of questions.entries()) {
          prepared.push({ sessionId: session.id, messageId: item.id ?? null, question: item.text, follows: i > 0, reply: item.reply || '', syntax: await syntaxFor(item.text) })
        }
      }
      return exclusive(() => {
        const current = store.turns()
        const currentTable = store.loadTable()
        const replaced = current.filter(turn => sessions.some(session => session.id === turn.sessionId))
        const kept = current.filter(turn => !replaced.includes(turn))
        const enabled = store.corpus().filter(item => item.enabled).map(item => item.id)
        // Uploaded texts are read once for this update and never written down.
        const transient = texts.flatMap(item => store.textSentences(item?.text))
        const corpus = store.corpusSentences([...new Set([...enabled, ...files])])
        let items = prepared
        if (texts.length > 0) {
          // 读取文件并更新: the text itself is the question, computed once.
          const text = transient.slice(0, CORPUS_QUESTION_SENTENCES).map(row => row.text).join('\n')
          if (!text) throw new TableError('EMPTY_TEXT')
          items = [{ sessionId: null, messageId: null, question: text, reply: '', syntax: null, source: 'corpus' }]
        } else if (items.length === 0 && sessions.length > 0) throw new TableError('NO_QUESTION')
        if (items.length === 0 && current.length === 0 && files.length > 0) {
          const text = store.corpusSentences(files).slice(0, CORPUS_QUESTION_SENTENCES).map(row => row.text).join('\n')
          items = text ? [{ sessionId: null, messageId: null, question: text, reply: '', syntax: null, source: 'corpus' }] : []
        }
        // Files only: the last turn is read again with them.
        const retable = items.length === 0 ? current[current.length - 1] : null
        // What the human already accepted in the turns read again stays accepted.
        const standing = [...acceptedIn(retable ? [retable] : replaced), ...store.rulings()]

        const compose = accepted => {
          const base = { rulings: [...standing, ...accepted], corpus, thresholds: settings().inversion }
          const plan = []
          let turns = retable ? current.slice(0, -1) : kept
          for (const item of retable ? [{ ...retable, parsed: retable }] : items) {
            const version = turns.length + 1
            const result = evaluate({ ...base, question: item.question, syntax: item.syntax, parsed: item.parsed, turns, sessionId: item.sessionId, follows: item.follows, reply: item.reply, previous: snapshotBefore(turns), version })
            if (!result.ok) continue
            const decision = result.topic.ruling === 'accept' ? 'accept' : 'auto'
            turns = [...turns, { ...result, n: version, sessionId: item.sessionId, decision, table: { version, cells: rowsOf(result.table) } }]
            plan.push({ item, result, decision })
          }
          if (plan.length === 0) throw new TableError('NO_CONCEPT')
          return plan
        }

        const plan = compose([])
        const tail = plan[plan.length - 1]
        const inverted = plan.filter(step => step.result.topic.detected && !step.result.topic.ruling)
        const initial = isEmptyTable(currentTable)
        const moved = coreOf(currentTable).join() !== coreOf(tail.result.table).join()
        const label = { sessions: sessions.length, files: files.length + texts.length, turns: retable ? 0 : plan.length }
        const apply = accept => {
          const final = accept && inverted.length ? compose(inverted.map(step => acceptance(step.result.reading))) : plan
          store.setCorpusEnabled(files, true)
          if (retable) {
            const { table } = final[0].result
            store.appendTable(retable.id, { version: table.version, cells: rowsOf(table) })
            show(table, retable.id)
          } else {
            store.revoke(replaced.map(turn => turn.id))
            for (const step of final) {
              write(step.result, { sessionId: step.item.sessionId, messageId: step.item.messageId, source: step.item.source || 'update', decision: step.decision })
            }
          }
          return done('update', label)
        }
        // One confirmation for the one table that results.
        if (!initial && !(moved && inverted.length > 0)) return apply(false)
        const id = store.newId()
        const shown = inverted.length ? inverted[inverted.length - 1].result : tail.result
        const also = [...new Set(inverted.slice(0, -1).map(step => `${step.result.topic.claimed} → ${step.result.topic.truth}`))]
        drafts.clear()
        drafts.set(id, { revision: store.revision(), apply, label })
        return { ok: true, confirm: { id, evidence: { ...evidenceOf(shown), also } } }
      })
    },

    /** Answer to an update that asked for confirmation. */
    confirm(id, accept) {
      return exclusive(() => {
        const draft = drafts.get(id)
        drafts.delete(id)
        if (!draft) throw new TableError('EXPIRED')
        if (!accept) return done('keep', draft.label)
        if (draft.revision !== store.revision()) throw new TableError('STALE')
        return draft.apply(true)
      })
    },

    /**
     * 回退: take the chosen sessions and texts out, or go back to a version.
     * The 27 values become what they were without them.
     */
    rollback({ sessions = [], files = [], version = null }) {
      return exclusive(() => {
        const turns = store.turns()
        const ids = new Set()
        for (const turn of turns) if (sessions.includes(turn.sessionId)) ids.add(turn.id)
        if (version !== null) turns.slice(Math.max(0, version)).forEach(turn => ids.add(turn.id))
        const disabled = files.length ? store.setCorpusEnabled(files, false) : 0
        if (ids.size === 0 && disabled === 0) throw new TableError('NOTHING_TO_ROLL_BACK')
        const removed = turns.filter(turn => ids.has(turn.id))
        const remaining = turns.filter(turn => !ids.has(turn.id))
        const rulings = store.rulings().filter(item => sessions.includes(item.sessionId) || (version !== null && removed.some(turn => turn.at <= item.at)))
        store.revoke([...ids, ...rulings.map(item => item.id)])
        // Everything removed lies after the last remaining turn: its snapshot is
        // exactly the earlier state.
        const tailOnly = removed.every(turn => turns.indexOf(turn) >= remaining.length)
        rebuild({ recompute: !tailOnly || disabled > 0 })
        return done('rollback', { turns: ids.size, files: disabled })
      })
    },

    addCorpus: (name, text) => exclusive(() => {
      const entry = store.addCorpus(name, text)
      return { ...done('upload', { name: entry.name }), file: entry }
    }),

    reset: () => exclusive(() => {
      drafts.clear()
      store.reset()
      return done('reset', {})
    }),

    table: () => store.loadTable()
  }
}

const coreOf = table => Object.values(CORE_IDS).map(id => valueAt(table, id))
