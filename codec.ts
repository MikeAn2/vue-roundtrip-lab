import { h, render, type VNode } from 'vue'
import { parseFragment, type DefaultTreeAdapterMap } from 'parse5'

export type Value = string | number | boolean | null
export type Style = Partial<Record<'bold' | 'italic' | 'inline', boolean>>
export type Field = { id?: string | number, tag: string, value: Value, style: Style }
export interface Records { [key: string]: Field | Field[] | Records }

const tags = new Set('p span h1 h2 h3 h4 h5 h6 strong em code small b i label'.split(' '))
const flags = ['bold', 'italic', 'inline'] as const
const limit = 1_000_000

function check(ok: unknown, reason: string): asserts ok {
  if (!ok) throw new Error(reason)
}
function object(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v)
    && [Object.prototype, null].includes(Object.getPrototypeOf(v))
}
function names(val: unknown): val is string[] {
  return Array.isArray(val) && val.every(x => typeof x === 'string') && new Set(val).size === val.length
}
function scalar(v: unknown): v is Value {
  return v === null || typeof v === 'boolean' || Number.isFinite(v)
    || (typeof v === 'string' && !v.includes('\0'))
}
function asField(v: unknown, row: boolean): Field {
  check(object(v) && typeof v.tag === 'string' && tags.has(v.tag), '标签不在允许列表内')
  check(Object.keys(v).every(k => ['id', 'tag', 'value', 'style'].includes(k)), '字段含有未定义的属性')
  check(Object.hasOwn(v, 'value') && scalar(v.value), '需要字符串、有限数值、布尔值或 null')
  check(object(v.style) && Object.entries(v.style).every(([k, x]) =>
    flags.some(key => key === k) && typeof x === 'boolean'), '样式仅接受 bold、italic、inline 布尔值')
  if (row || Object.hasOwn(v, 'id')) {
    check(typeof v.id === 'string' || Number.isFinite(v.id), '列表项必须提供字符串或数字 id')
  }
  return v as Field
}

export function styleHelper(style: Style) {
  return {
    fontWeight: style.bold ? 'bold' : undefined,
    fontStyle: style.italic ? 'italic' : undefined,
    display: style.inline ? 'inline' : undefined,
  }
}

// Strings from input never become executable Vue expressions. For non-trivial
// paths expose a position in fields[] instead of interpolating a property name.
type Part =
  | { key: string, ref: string, kind: 'field', item: Field }
  | { key: string, ref: string, kind: 'list', items: Field[] }
  | { key: string, kind: 'group', children: Part[] }

function plan(data: Records) {
  const fields: unknown[] = []
  const bindings: Record<string, unknown> = { fields, styleHelper }
  let count = 0
  function visit(record: unknown, depth: number): Part[] {
    check(depth < 24 && object(record), '需要嵌套深度小于 24 的 JSON 对象')
    return Object.entries(record).map(([key, value]): Part => {
      count += Array.isArray(value) ? value.length + 1 : 1
      check(count <= 4096, '字段数量过多')
      if (object(value) && !('tag' in value && typeof value.tag === 'string')) {
        return { key, kind: 'group', children: visit(value, depth + 1) }
      }
      // The public example uses these bindings directly.
      const named = !depth && ['name', 'age', 'skills'].includes(key)
      const ref = named ? key : 'fields[' + fields.length + ']'
      if (named) bindings[key] = value
      else fields.push(value)
      if (!Array.isArray(value)) return { key, ref, kind: 'field', item: asField(value, false) }
      const items = value.map(v => asField(v, true))
      check(new Set(items.map(i => i.id)).size === items.length, '同一个列表中存在重复 id')
      return { key, ref, kind: 'list', items }
    })
  }
  return { parts: visit(data, 0), bindings }
}

export function templateBindings(data: Records) {
  return plan(data).bindings
}

export function createTemplate(data: Records) {
  const lines = ['<template>', '  <div>']
  function walk(parts: Part[], space: string) {
    for (const part of parts) {
      const list = part.kind === 'list'
      const alias = part.key === 'skills' ? 'skill' : 'item'
      const loop = list ? ' v-for="' + alias + ' in ' + part.ref + '" :key="' + alias + '.id"' : ''
      lines.push(space + '<div' + loop + '>')
      if (part.kind === 'group') walk(part.children, space + '  ')
      else {
        const expr = list ? alias : part.ref
        const tag = list ? (part.items[0]?.tag ?? 'span') : part.item.tag
        const mixed = list && part.items.some(x => x.tag !== tag)
        const start = mixed ? 'component :is="' + alias + '.tag"' : tag
        lines.push(space + '  <' + start + ' :style="styleHelper(' + expr + '.style)">{{ '
          + expr + '.value }}</' + (mixed ? 'component' : tag) + '>')
      }
      lines.push(space + '</div>')
    }
  }
  walk(plan(data).parts, '    ')
  return [...lines, '  </div>', '</template>', ''].join('\n')
}

// Carry only the information the normal HTML would lose. Values are read
// from the rendered text, tags from element names, enabled flags from CSS.
function leaf(row: Field) {
  const type = row.value === null ? 'null' : typeof row.value
  const meta = [Object.keys(row), type, Object.keys(row.style), row.id ?? null]
  return h('div', [h(row.tag, { 'data-field': JSON.stringify(meta), style: styleHelper(row.style) },
    row.value === null ? '' : String(row.value))])
}
function group(parts: Part[], top = false): VNode {
  const shape = parts.map(p => [p.key, p.kind === 'list' ? p.items.length : p.kind])
  const children = parts.flatMap(p => {
    if (p.kind === 'group') return [group(p.children)]
    return p.kind === 'list' ? p.items.map(leaf) : [leaf(p.item)]
  })
  return h('div', { 'data-record': JSON.stringify(shape), 'data-roundtrip': top ? '1' : undefined }, children)
}

export function renderSnapshot(data: Records, host: Element) {
  const tree = group(plan(data).parts, true)
  // The editor may have changed text after Vue's last render. Reset the
  // mounted tree before restoring the same input to avoid skipped DOM writes.
  render(null, host)
  render(tree, host)
  return serializeSnapshot(host)
}
export function serializeSnapshot(host: Element) {
  // An HTML parser normalizes literal CR characters to LF.
  return host.innerHTML.replace(/\r/g, '&#13;')
}

type El = DefaultTreeAdapterMap['element']
type Child = DefaultTreeAdapterMap['childNode']
function elements(nodes: Child[]): El[] {
  const out: El[] = []
  for (const n of nodes) {
    if ('value' in n && !n.value.trim()) continue
    check('tagName' in n, '结构节点必须是元素')
    out.push(n)
  }
  return out
}
function attributes(el: El, allowed: string[]) {
  check(el.namespaceURI === 'http://www.w3.org/1999/xhtml' && el.attrs.every(a => allowed.includes(a.name)),
    '快照含有未知属性或命名空间')
  return Object.fromEntries(el.attrs.map(a => [a.name, a.value]))
}
function cast(text: string, kind: string): Value {
  if (kind === 'string') return text
  if (kind === 'boolean' && (text === 'true' || text === 'false')) return text === 'true'
  if (kind === 'null' && text === '') return null
  if (kind === 'number' && Number.isFinite(Number(text)) && String(Number(text)) === text) return Number(text)
  throw new Error('文本与原字段类型不匹配')
}
function readLeaf(box: El, row: boolean): Field {
  check(box?.tagName === 'div' && box.attrs.length === 0, '缺少字段容器')
  const children = elements(box.childNodes)
  check(children.length === 1 && tags.has(children[0].tagName), '每个字段只能有一个允许的标签')
  const el = children[0]
  const a = attributes(el, ['data-field', 'style'])
  const desc: unknown = JSON.parse(a['data-field'])
  check(Array.isArray(desc) && desc.length === 4, '字段元数据错误')
  const [keys, kind, present, id] = desc
  check(names(keys) && names(present) && keys.includes('value') && keys.includes('tag') && keys.includes('style')
    && (keys.includes('id') || id === null), '字段描述有误')
  const rules: Record<string, string> = { 'font-weight:bold': 'bold', 'font-style:italic': 'italic', 'display:inline': 'inline' }
  const enabled = new Set<string>()
  for (const declaration of (a.style ?? '').split(';')) {
    const rule = declaration.replace(/\s/g, '')
    if (!rule) continue
    check(Object.hasOwn(rules, rule) && present.includes(rules[rule]), '未知样式或未声明的样式')
    enabled.add(rules[rule])
  }
  const style = Object.fromEntries(present.map(k => [k, enabled.has(k)]))
  const text = el.childNodes.map(c => {
    check('value' in c, '字段内容必须是纯文本')
    return c.value
  }).join('')
  const item: Record<string, unknown> = { id, style, value: cast(text, kind), tag: el.tagName }
  return asField(Object.fromEntries(keys.map(k => [k, item[k]])), row)
}
function readGroup(node: El, depth: number): Records {
  check(depth < 24 && node?.tagName === 'div', '快照缺少记录或嵌套过深')
  const a = attributes(node, depth ? ['data-record'] : ['data-record', 'data-roundtrip'])
  check(depth || a['data-roundtrip'] === '1', '未知快照版本')
  const shape: unknown = JSON.parse(a['data-record'])
  const children = elements(node.childNodes)
  check(Array.isArray(shape) && shape.length <= 4096, '记录格式有误')
  let pos = 0
  const pairs = shape.map((desc): [string, Field | Field[] | Records] => {
    check(Array.isArray(desc) && desc.length === 2 && typeof desc[0] === 'string', '键名错误')
    const [key, kind] = desc
    if (kind === 'field') return [key, readLeaf(children[pos++], false)]
    if (kind === 'group') return [key, readGroup(children[pos++], depth + 1)]
    check(Number.isSafeInteger(kind) && kind >= 0 && pos + kind <= children.length, '列表长度不匹配')
    return [key, Array.from({ length: kind }, () => readLeaf(children[pos++], true))]
  })
  check(pos === children.length && names(pairs.map(p => p[0])), '记录数量或键名不匹配')
  return Object.fromEntries(pairs)
}

// One-argument form uses the mounted snapshot. The two-argument form is
// portable across documents. Never compile or execute a pasted template.
export function parseTemplate(template: string, snapshot?: string): Records {
  if (snapshot === undefined) {
    check(typeof document !== 'undefined', '请提供渲染后的快照')
    const roots = document.querySelectorAll('[data-roundtrip="1"]')
    check(roots.length === 1, '请指定唯一的渲染快照')
    snapshot = roots[0].outerHTML.replace(/\r/g, '&#13;')
  }
  check(snapshot.length <= limit && template.length <= limit, '快照或模板超过大小限制')
  const html = snapshot
  const frag = parseFragment(html, { onParseError: e => {
    // HTML parsing decodes this reference correctly but also reports a
    // control-character warning. Accept only the CR emitted above.
    if (e.code === 'control-character-reference' && html.slice(e.startOffset - 5, e.startOffset) === '&#13;') return
    throw new Error('快照不是有效的 HTML')
  } })
  const roots = elements(frag.childNodes)
  check(roots.length === 1, '需要一份完整快照')
  const data = readGroup(roots[0], 0)
  check(createTemplate(data) === template, '模板与快照的结构不匹配')
  return data
}
