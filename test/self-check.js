import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { apply } from '../index.js'
import { validateManifest } from '../src/core/rules.js'

const manifest = validateManifest()
console.log('--- manifest self-check ---')
console.log(JSON.stringify(manifest, null, 2))
if (!manifest.ok) {
  console.error('manifest self-check failed')
  process.exit(1)
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dialectic-apply-'))
let registered = []
let sections = []
const handlers = new Map()
const ctx = {
  tools: {
    register(definition) {
      registered.push(definition)
      return () => {}
    }
  },
  systemPrompt: {
    section(section) {
      sections.push(section)
      return () => {}
    }
  },
  on(event, handler) {
    handlers.set(event, handler)
    return () => handlers.delete(event)
  },
  get() {
    return null
  },
  effect(callback) {
    const dispose = callback()
    return typeof dispose === 'function' ? dispose : () => {}
  }
}
apply(ctx, { storageDir: dir })

console.log('--- registration self-check ---')
console.log(JSON.stringify({
  tools: registered.map(t => t.name),
  promptSections: sections.map(s => s.name),
  events: [...handlers.keys()]
}, null, 2))

if (registered.length !== 0) {
  console.error(`plugin must not register tools, got ${registered.length}`)
  process.exit(1)
}
if (sections.length !== 0) {
  console.error(`plugin must not register prompt sections, got ${sections.length}`)
  process.exit(1)
}
if (typeof handlers.get('agent/pre-step') !== 'function') {
  console.error('missing agent/pre-step handler')
  process.exit(1)
}
console.log('--- ok ---')
