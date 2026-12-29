import { createTemplate, parseTemplate, renderSnapshot, serializeSnapshot, type Field, type Records } from './codec.ts'
import { original, expected, extended } from './examples.ts'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const preview = $('preview'), code = $('code')
const pick = $<HTMLSelectElement>('field'), value = $<HTMLTextAreaElement>('value')
const packet = $<HTMLTextAreaElement>('packet'), modal = $<HTMLDialogElement>('modal')
const tabs = document.querySelectorAll<HTMLButtonElement>('[data-tab]')
const message = (err: unknown) => err instanceof Error ? err.message : '无法读取输入'
const json = (v: unknown) => JSON.stringify(v, null, 2)
const press = (el: Element, on: boolean) => el.setAttribute('aria-pressed', String(on))
type Source = 'original' | 'nested' | 'custom'
type Tab = 'json' | 'vue' | 'html' | 'source'
let source: Source = 'original', tab: Tab = 'json'
let baseline: Records, template = '', result = '', html = '', valid = false
let inputs: { label: string, field: Field, el: HTMLElement }[] = []
let shown = ''

function choose() {
  const current = inputs[pick.selectedIndex]
  value.disabled = pick.disabled = !current
  if (!current) { value.value = ''; $('hint').textContent = $('type').textContent = ''; return }
  const { field, el } = current
  value.value = el.textContent ?? ''
  const kind = field.value === null ? 'null' : typeof field.value
  $('hint').textContent = kind === 'number' ? '例如 31' : kind === 'boolean' ? 'true 或 false' : ''
  value.disabled = kind === 'null'
  $('type').textContent = kind
}

function buildInputs() {
  const labels: [string,Field][] = []
  const visit = (o: Records, prefix='') => {
    for(const [key, v] of Object.entries(o)) {
      const label=prefix+key
      if (Array.isArray(v)) v.forEach((f,i)=>labels.push([label+'['+i+']',f]))
      else if (typeof v.tag === 'string') labels.push([label, v as Field])
      else visit(v as Records,label+'.')
    }
  }
  visit(baseline)
  const nodes = preview.querySelectorAll<HTMLElement>('[data-field]')
  inputs=labels.map(([label,field],i)=>({label,field,el:nodes[i]}))
  pick.replaceChildren(...inputs.map((item,i)=>{
    const option=document.createElement('option')
    option.textContent=item.label+' · <'+item.field.tag+'>'
    option.value=String(i)
    return option
  }))
  if (inputs.length) pick.selectedIndex=Math.max(0,inputs.findIndex(i=>i.label==='age'))
  choose()
}

function check(id: string, ok: boolean, detail: string) {
  const mark=$(id+'-check')
  mark.textContent=ok ? '✓' : '!'
  mark.classList.toggle('bad', !ok)
  $(id+'-result').textContent=detail
}

function refresh(restore=false) {
  const table = {
    json: [result, 'restored.json', '从当前渲染结果读取'],
    source: [json(baseline), 'input.json', '初始输入保留不变'],
    vue: [template, 'template.vue', '复制时包含原结尾换行'],
    html: [html, 'snapshot.html', 'Vue 渲染结果与结构信息'],
  }
  const [body, filename, caption]=table[tab]
  shown=body
  tabs.forEach(btn=>press(btn,btn.dataset.tab===tab))
  $('filename').textContent=filename
  $('caption').textContent=caption
  $('count').textContent=body.length.toLocaleString()+' 字符'
  $('copy').textContent='复制'
  code.replaceChildren()
  code.classList.toggle('wrap',tab==='html')
  const before=json(baseline).split('\n')
  let selected: HTMLElement | undefined
  const lines=body.split('\n')
  lines.forEach((line,i)=>{
    const row=document.createElement('span')
    row.dataset.line=String(i+1)
    if(tab==='json' && valid && line!==before[i]) {
      row.className='changed'
      selected ??= row
    }
    row.textContent=line + (i<lines.length-1?'\n':'')
    code.append(row)
  })
  if (restore) {code.scrollTop=0;code.scrollLeft=0}
  if(selected && (selected.offsetTop < code.scrollTop || selected.offsetTop > code.scrollTop+code.clientHeight-48))
    code.scrollTop=Math.max(0,selected.offsetTop-code.clientHeight/2)
}

function read() {
  html=serializeSnapshot(preview)
  try {
    const data=parseTemplate(template)
    result=json(data)
    valid=true
    const exact=(source!=='original'||template===expected) && createTemplate(data)===template
    check('template',exact,source==='original'?'模板与原题逐字一致':'模板结构一致')
    const same=result===json(baseline)
    check('data',true,same?'还原结果与输入逐项一致':'已从页面读回修改后的值')
    $('feedback').textContent=same?'可以直接修改上方的值。':'已更新。输入数据保持原值。'
  } catch (error) {
    valid=false
    result=''
    $('feedback').textContent=message(error)
    check('data',false,'请按字段类型修改，已暂停导出')
  }
  $('feedback').classList.toggle('error',!valid)
  $<HTMLButtonElement>('transfer').disabled=!valid
  $<HTMLButtonElement>('copy').disabled=!valid && tab==='json'
  refresh()
}
function display(data: Records, mode: Source) {
  template=createTemplate(data)
  renderSnapshot(data,preview)
  baseline=data
  source=mode
  preview.classList.toggle('profile',mode==='original')
  press($('original'),mode==='original')
  press($('nested'),mode==='nested')
  tab='json'
  code.scrollTop=0
  code.scrollLeft=0
  buildInputs()
  read()
}
async function copy(button: HTMLElement, text: string, fallback: HTMLElement) {
  try {
    await navigator.clipboard.writeText(text)
    button.textContent='已复制'
  } catch {
    if (fallback instanceof HTMLTextAreaElement) fallback.select()
    else {
      const range=document.createRange()
      range.selectNodeContents(fallback)
      const sel=window.getSelection()
      sel?.removeAllRanges()
      sel?.addRange(range)
    }
    button.textContent='已选中，请手动复制'
  }
}

$('original').onclick=()=>display(original,'original')
$('nested').onclick=()=>display(extended,'nested')
$('reset').onclick=()=>display(baseline,source)
pick.onchange=choose
value.oninput=()=>{
  const item=inputs[pick.selectedIndex]
  if (!item || value.disabled) return
  item.el.textContent=value.value
  tab='json'
  read()
}
tabs.forEach(btn=>btn.onclick=()=>{
  tab=btn.dataset.tab as Tab
  $<HTMLButtonElement>('copy').disabled=!valid && tab==='json'
  refresh(true)
})
$('copy').onclick=()=>copy($('copy'),shown,code)
$('transfer').onclick=()=>{
  packet.value=json({template,html})
  $('notice').textContent=''
  $('copy-packet').textContent='复制快照'
  modal.showModal()
}
$('close').onclick=()=>modal.close()
$('copy-packet').onclick=()=>copy($('copy-packet'),packet.value,packet)
$('import').onclick=()=>{
  try {
    const data=JSON.parse(packet.value)
    if(typeof data.template!=='string'||typeof data.html!=='string')throw Error('快照需要 template 和 html 字段')
    const restored=parseTemplate(data.template,data.html)
    display(restored,'custom')
    modal.close()
    $('feedback').textContent='已从快照导入。'
  } catch(error) { $('notice').textContent=message(error) }
}
display(original,'original')
