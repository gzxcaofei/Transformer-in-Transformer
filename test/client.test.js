import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const manifest = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const patch = fs.readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8')

// Theme tokens of DSH 0.2.x that the panel may use.
const TOKENS = new Set(`bg-layer-1 bg-layer-2 border-l2 border-l3 brand-primary button-primary-fill button-primary-hover interactive-bg-hover
label-primary label-primary-foreground label-secondary label-tertiary link settings-card-fill settings-card-stroke state-business-primary state-error-primary switch-thumb`.split(/\s+/))

function load() {
  let module
  const context = vm.createContext({ window: { __ModuleLoader__: { load: value => { module = value } } }, document: { documentElement: { lang: 'zh-CN' } }, console })
  vm.runInContext(source, context)
  const React = { createElement: (type, props, ...children) => ({ type, props, children }), useCallback: fn => fn, useEffect() {}, useMemo: fn => fn(), useRef: value => ({ current: value }), useState: value => [typeof value === 'function' ? value() : value, () => {}] }
  return { module, plugin: module.factory(name => { if (name !== 'react') throw new Error(`unexpected module ${name}`); return React }), React }
}

test('the browser module registers under the package name and has no side effect at load', () => {
  const { module, plugin } = load()
  assert.equal(module.id, manifest.name)
  assert.deepEqual([...plugin.inject], ['slots', 'locale'])
  assert.match(patch, new RegExp(`name: '${manifest.name}'`))
})

test('it fills the settings tab and the bundle page, through the slot registry only', () => {
  const { plugin } = load()
  const registered = []
  const dictionaries = []
  const ctx = {
    effect: fn => fn(),
    locale: { register: (ns, value) => { dictionaries.push([ns, value]); return () => {} }, bind: () => key => key },
    slots: { inject: (owner, callback) => callback(), register: (options, component) => { registered.push([options, component]); return () => {} } }
  }
  plugin.apply(ctx)
  assert.deepEqual(registered.map(([options]) => [options.name, options.id ?? options.key]), [
    ['settings.plugins.tab', 'transformer-in-transformer'],
    ['settings.plugin.item', 'transformer-in-transformer'],
    ['plugins.bundle.config', manifest.name]
  ])
  const bundle = registered.find(([options]) => options.name === 'plugins.bundle.config')
  assert.equal(bundle[1]({ view: 'summary' }), null)
  const [[, { zh, en }]] = dictionaries
  assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort(), 'both languages carry the same keys')
  for (const key of Object.keys(zh)) assert.deepEqual((zh[key].match(/\{\w+\}/g) || []).sort(), (en[key].match(/\{\w+\}/g) || []).sort(), key)
})

test('only theme tokens the host defines, no literal colours outside fallbacks', () => {
  const used = [...source.matchAll(/--dsw-alias-([a-z0-9-]+)/g)].map(match => match[1])
  assert.deepEqual([...new Set(used)].filter(name => !TOKENS.has(name)), [])
  const literals = source.match(/#[0-9a-f]{3,8}\b/gi) || []
  assert.deepEqual(literals, [])
})

test('every code the routes can answer has a text', () => {
  const routes = fs.readFileSync(new URL('../src/host/routes.js', import.meta.url), 'utf8')
  const service = fs.readFileSync(new URL('../src/host/service.js', import.meta.url), 'utf8')
  const codes = new Set([...`${routes}${service}`.matchAll(/(?:TableError|fail)\('([A-Z_]+)'/g)].map(match => match[1]))
  assert.ok(codes.size > 6)
  for (const code of codes) assert.match(source, new RegExp(`\\b${code}: '`), code)
})

test('requests try the origin root and fall back to the mounted path', () => {
  assert.match(source, /const API = 'api\/transformer-in-transformer\/'/)
  assert.match(source, /const API_ROOT = '\/api\/transformer-in-transformer\/'/)
  assert.doesNotMatch(source, /fetch\('\//)
  assert.match(source, /application\/json/)
  assert.doesNotMatch(source, /window\.confirm|window\.alert|innerHTML|document\.body/)
})

test('every packed runtime file is listed', () => {
  for (const name of ['index.js', 'client.js', 'src', 'semantic', 'cordis.patch.yml', 'locale', 'docs', 'icon.svg', 'README.md', 'LICENSE']) {
    assert.ok(manifest.files.includes(name), name)
    assert.ok(fs.existsSync(new URL(`../${name}`, import.meta.url)), name)
  }
  for (const target of Object.values(manifest.exports)) if (!target.includes('*')) assert.ok(fs.existsSync(new URL(`../${target}`, import.meta.url)), target)
  for (const lang of ['zh', 'en']) {
    const { meta } = JSON.parse(fs.readFileSync(new URL(`../locale/${lang}.json`, import.meta.url), 'utf8'))
    assert.ok(meta.title && meta.description)
    assert.ok(fs.existsSync(new URL(`../${meta.detail}`, import.meta.url)), meta.detail)
  }
})
