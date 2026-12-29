import { test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { compile } from '@vue/compiler-dom'
import { extended, expected, original } from './examples.ts'
import type { Field, Records, Value } from './codec.ts'

const { window } = new JSDOM('<div id="app"></div>')
for (const name of ['window', 'document', 'HTMLElement', 'SVGElement', 'Element', 'Node'] as const) {
  Object.defineProperty(globalThis, name, { value: window[name], configurable: true })
}
const { createTemplate, parseTemplate, renderSnapshot, templateBindings, serializeSnapshot } =
  await import('./codec.ts')
const { createApp } = await import('vue')
const host = document.querySelector('#app')!

test('the two exact assertions from #42, including the final LF and property order', () => {
  const data = structuredClone(original)
  const saved = JSON.stringify(data)
  const template = createTemplate(data)
  assert.equal(template, expected)
  const markup = renderSnapshot(data, host)
  assert.equal(JSON.stringify(parseTemplate(template)), saved)
  assert.equal(JSON.stringify(parseTemplate(template, markup)), saved)
  assert.equal(JSON.stringify(data), saved)
})

test('the snapshot is self-contained and reflects DOM edits, even after the preview is replaced', () => {
  const input = structuredClone(original)
  renderSnapshot(input, host)
  host.querySelector('h2')!.textContent = '31'
  host.querySelector('p')!.textContent = 'Lin & Kai'
  host.querySelector('p')!.style.fontWeight = ''
  const markup = serializeSnapshot(host)
  renderSnapshot(extended, host)
  assert.ok(!markup.includes('byoungd'))
  const recovered = parseTemplate(expected, markup)
  assert.equal((recovered.age as Field).value, 31)
  assert.equal((recovered.name as Field).value, 'Lin & Kai')
  assert.equal((recovered.name as Field).style.bold, false)
  assert.equal((input.age as Field).value, 18)
  assert.equal((input.name as Field).style.bold, true)
})

test('Vue compilation agrees with the snapshot for shape, text and styles', () => {
  for (const data of [original, extended]) {
    const text = createTemplate(data)
    const template = text.slice('<template>'.length, text.indexOf('</template>')).trim()
    // Only compile output produced from the fixed, validated examples.
    assert.ok(compile(template).code.length > 0)
    const runtime = document.createElement('div')
    const app = createApp({ template, setup: () => templateBindings(data) })
    app.mount(runtime)
    const snapshot = renderSnapshot(data, host)
    assert.equal(JSON.stringify(parseTemplate(text, snapshot)), JSON.stringify(data))
    function flat(root: Element) {
      return [...root.querySelectorAll('*')].map(x =>
        [x.tagName, x.textContent, x.getAttribute('style') ?? ''])
    }
    assert.deepEqual(flat(host), flat(runtime))
    app.unmount()
  }
})

const field = (value: Value): Field => ({ value, style: { italic: true }, tag: 'span' })
test('identical templates can represent different value types; no hidden copy of text', () => {
  const a = { age: field(18) }, b = { age: field('18') }
  const template = createTemplate(a)
  const x = renderSnapshot(a,host), y = renderSnapshot(b,host)
  assert.equal(template, createTemplate(b))
  assert.notEqual(x,y)
  assert.deepEqual(parseTemplate(template, x), a)
  assert.deepEqual(parseTemplate(template, y), b)
  const alias = document.createElement('div')
  document.body.append(alias)
  renderSnapshot(b, alias)
  assert.throws(() => parseTemplate(template), /唯一/)
  alias.remove()
})

test('escapes names and text and treats braces as plain text', () => {
  const key = 'title" <tag> &\n{{ 2 + 3 }}'
  const value = '<img alt="文本"><b>Hi & bye</b>{{ 5 + 5 }}\r\n★'
  const data = { [key]: field(value), ['__proto__']: field('词条'), empty: [] }
  const template = createTemplate(data)
  const html = renderSnapshot(data, host)
  assert.equal(host.querySelectorAll('img,b').length, 0)
  assert.ok(!template.includes('title') && !template.includes(value))
  assert.equal(host.querySelector('span')!.textContent, value)
  assert.deepEqual(parseTemplate(template,html), data)
})

test('rejects altered shapes, missing metadata, extra attributes and invalid types', () => {
  const html = renderSnapshot(original,host)
  assert.throws(() => parseTemplate(expected, html.replace('data-field=', 'data-something=')))
  assert.throws(() => parseTemplate(expected, html.replace('>18<','>018<')))
  assert.throws(() => parseTemplate(expected, html.replace('<h2 ','<h2 title="extra" ')))
  assert.throws(() => parseTemplate(expected, html.replace('>18<','><b>18</b><')))
  assert.throws(() => parseTemplate(expected.replaceAll('h2','p'), html))
  assert.throws(() => parseTemplate(expected, html + html))
  assert.throws(() => createTemplate({x: [{id: 1,...field('a')}, {id: 1,...field('b')}]}))
  assert.throws(() => createTemplate({x: [field('a')]}))
  assert.throws(() => createTemplate({x: field(Infinity)}))
  assert.throws(() => createTemplate({x: {...field(0),tag:'iframe'}}))
  assert.throws(() => createTemplate({x: {...field(0),style:{bold:1}}} as unknown as Records))
  assert.throws(() => createTemplate({x: field('a\0b')}))
})

test('supports same-named fields across groups and a portable snapshot without a document root', () => {
  const data = {
    title: field('heading'),
    details: { age: field('019'), name: field('A'), tag: field('x') },
    summary: { age: field(19), name: field('B') },
    flags: [{ ...field(true), id: 0 }, { ...field(false), id: '0' }],
    items: [],
  }
  const target = document.createElement('section')
  const markup = renderSnapshot(data, target)
  assert.equal(target.isConnected, false)
  const result = parseTemplate(createTemplate(data), markup)
  assert.deepEqual(result, data)
  assert.equal(JSON.stringify(result), JSON.stringify(data))
})

test('empty lists keep their keys even when layout contains no leaf to infer them from', () => {
  const a: Records = { tags: [], meta: { marks: [], notes: {} } }
  const b: Records = { notes: [], meta: { labels: [], tags: {} } }
  const text = createTemplate(a)
  assert.equal(text, createTemplate(b))
  const first = renderSnapshot(a, host)
  const second = renderSnapshot(b, host)
  assert.deepEqual(parseTemplate(text, first), a)
  assert.deepEqual(parseTemplate(text, second), b)
  assert.throws(() => parseTemplate(text, first.replace('data-record=', 'data-unknown=')))
})

test('120 deterministic variants with nested records, mixed tags, typed ids and empty lists', () => {
  const values: Value[] = [false,true,'false','',null,18,'18','⛵️ ','  x  ','<>&"','文本\r换行',-2.4e-7]
  for(let i=0;i<120;i++){
    const data: Records = {group: { [i+' & x']: field(values[i%12]) }, empty: {}, list:
      Array.from({length:i%8},(_,j) => ({
        id: j%2 ? j : String(j), tag: ['p','span','strong'][j%3],
        value: values[(i+j)%12], style: { inline: i%2===0, italic: i%3===0, bold: j%2===0 }
      })) }
    const snap = renderSnapshot(data,host)
    assert.equal(JSON.stringify(parseTemplate(createTemplate(data),snap)),JSON.stringify(data))
  }
})
