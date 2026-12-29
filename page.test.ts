import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { JSDOM } from 'jsdom'
import { original, expected, extended } from './examples.ts'

const {window} = new JSDOM(fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8'))
for (const key of ['window', 'document', 'HTMLElement', 'SVGElement', 'Element', 'Node'] as const)
  Object.defineProperty(globalThis, key, { value: window[key], configurable: true })

const modal = window.document.querySelector('dialog')!
modal.showModal = () => modal.setAttribute('open','')
modal.close = () => modal.removeAttribute('open')
await import('./main.ts')

const el = (id: string) => window.document.getElementById(id)!
const click = (id: string) => el(id).click()
const edit = (text: string) => {
  const field = el('value') as HTMLTextAreaElement
  field.value = text
  field.dispatchEvent(new window.Event('input', { bubbles: true }))
}
const tab = (name: string) => window.document.querySelector<HTMLElement>('[data-tab="'+name+'"]')!.click()
const read = () => el('code').textContent ?? ''
const packet = el('packet') as HTMLTextAreaElement

test('change a number, compare the original input and reset it without stale DOM text', () => {
  click('original')
  assert.deepEqual(JSON.parse(read()), original)
  tab('vue')
  assert.equal(read(), expected)
  edit('41')
  assert.equal(JSON.parse(read()).age.value,41)
  assert.equal(el('preview').querySelector('h2')!.textContent,'41')
  assert.equal(el('code').querySelectorAll('.changed').length,1)
  tab('source')
  assert.equal(JSON.parse(read()).age.value,18)
  click('reset')
  assert.deepEqual(JSON.parse(read()), original)
  assert.equal(el('preview').querySelector('h2')!.textContent,'18')
})

test('portable snapshot survives a sample change and no original data object is sent', () => {
  click('original')
  edit('67')
  click('transfer')
  const saved = packet.value
  assert.deepEqual(Object.keys(JSON.parse(saved)),['template','html'])
  click('close')
  click('nested')
  assert.deepEqual(JSON.parse(read()),extended)
  click('transfer')
  packet.value=saved
  click('import')
  assert.equal(JSON.parse(read()).age.value,67)
  assert.equal(modal.open,false)
})

test('type errors and unrelated snapshots never replace good data', () => {
  click('original')
  edit('a')
  assert.equal((el('transfer') as HTMLButtonElement).disabled,true)
  assert.equal(read(),'')
  edit('22')
  assert.equal((el('transfer') as HTMLButtonElement).disabled,false)
  click('transfer')
  packet.value=JSON.stringify({template:expected,html:'<b>Hi</b>'})
  click('import')
  assert.ok(el('notice').textContent)
  assert.equal(modal.open,true)
  assert.equal(JSON.parse(read()).age.value,22)
  click('close')
})
