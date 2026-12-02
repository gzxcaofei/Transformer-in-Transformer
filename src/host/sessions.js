// Reading conversations for the settings panel: live sessions first, stored
// ones through sessionQuery. Read-only.

import { textOf } from './pre-step.js'

const LIST_LIMIT = 60
const CACHE_MS = 5_000

const service = (ctx, name) => {
  try {
    return typeof ctx.get === 'function' ? ctx.get(name) : undefined
  } catch {
    return undefined
  }
}

const isChild = header => header?.origin === 'subagent' || (header?.delegationDepth || 0) > 0

/** messages -> [{ id, text, reply }] : one row per user question. */
export function questionsOf(messages) {
  const out = []
  let reply = ''
  for (const message of messages || []) {
    if (message?.role === 'assistant') {
      reply += `${textOf(message)}\n`
    } else if (message?.role === 'user' && message.source?.kind === 'user') {
      const text = textOf(message)
      if (text) out.push({ id: message.id ?? null, text, reply: reply.trim().slice(0, 24_000) })
      reply = ''
    }
  }
  return out
}

function messagesFromEvents(events) {
  return (events || []).flatMap(event => {
    if (event?.type === 'user/message') return [event.data]
    if (event?.type === 'assistant/message') return [event.data?.message]
    return []
  }).filter(Boolean)
}

export async function readQuestions(ctx, id) {
  const live = service(ctx, 'sessions')?.get?.(id)
  if (live?.deriveMessages) return questionsOf(live.deriveMessages())
  const query = service(ctx, 'sessionQuery')
  if (!query) return []
  if (typeof query.inspectSession === 'function') {
    return query.inspectSession(id, session => questionsOf(session.deriveMessages()))
  }
  if (typeof query.readSurface === 'function') return questionsOf(messagesFromEvents((await query.readSurface(id))?.events))
  if (typeof query.readSession === 'function') return questionsOf(messagesFromEvents((await query.readSession(id))?.events))
  return []
}

export function createSessionList(ctx) {
  let cached = null
  let pending = null

  async function load() {
    const rows = new Map()
    for (const session of service(ctx, 'sessions')?.list?.() || []) {
      if (isChild(session?.header)) continue
      let title = ''
      let preview = ''
      let asked = []
      try {
        asked = questionsOf(session.deriveMessages())
      } catch {
        asked = []
      }
      // Every conversation that has a question is selectable — including the
      // ones whose question is technical or meta. Only a session with no user
      // message at all is left out; there is nothing to compute there.
      if (asked.length === 0) continue
      preview = asked[asked.length - 1].text.replace(/\s+/g, ' ').slice(0, 60)
      try { title = service(ctx, 'sessionTitle')?.get?.(session)?.title || '' } catch {}
      rows.set(session.id, { id: session.id, live: true, title: title || preview, createdAt: session.header?.createdAt || 0 })
    }
    const query = service(ctx, 'sessionQuery')
    if (query?.listSessions) {
      try {
        const stored = (await query.listSessions()).filter(record => record?.header?.id && !rows.has(record.header.id) && !isChild(record.header)).slice(0, LIST_LIMIT)
        const titles = new Map()
        if (typeof query.readTitleSnapshots === 'function' && stored.length) {
          const results = await query.readTitleSnapshots(stored.map(record => record.header.id))
          results.forEach((result, i) => {
            const value = result?.value ?? result
            const title = value?.title?.title ?? value?.title ?? ''
            if (typeof title === 'string') titles.set(stored[i].header.id, title)
          })
        }
        for (const record of stored) {
          const id = record.header.id
          let asked = []
          try {
            asked = await readQuestions(ctx, id)
          } catch {
            // A record in the index whose log is gone is not selectable.
            continue
          }
          if (asked.length === 0) continue
          const last = asked[asked.length - 1]
          const preview = last.text.replace(/\s+/g, ' ').slice(0, 60)
          const title = titles.get(id) || preview
          if (!title) continue
          rows.set(id, { id, live: false, title, createdAt: record.header.createdAt || 0 })
        }
      } catch {
        // A storage failure hides stored sessions; live ones stay selectable.
      }
    }
    return [...rows.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, LIST_LIMIT)
  }

  return {
    async list({ fresh = false } = {}) {
      if (!fresh && cached && Date.now() - cached.at < CACHE_MS) return cached.rows
      pending ??= load().then(rows => {
        cached = { at: Date.now(), rows }
        return rows
      }).finally(() => { pending = null })
      return pending
    }
  }
}
