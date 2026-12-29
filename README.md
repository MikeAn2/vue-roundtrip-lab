# Vue 模板双向转换

[在线运行](https://stackblitz.com/github/MikeAn2/vue-roundtrip-lab?file=codec.ts) · [题目与示例数据](https://github.com/BetaSu/fe-hunter/issues/42) · [转换实现](./codec.ts) · [往返测试](./codec.test.ts)

在「原题示例」里把年龄从 18 改成 41。右边的反向 JSON 会标出数字 41。切到「输入」，值仍然是 18。点「导入或导出快照」，复制内容，切换示例后再导入，读到的还是 41。

## 从模板到数据还需要什么

数字 `18` 和字符串 `"18"` 都可以渲染成同一个 `<h2>18</h2>`。模板只保存绑定表达式，HTML 文本本身也无法区分这两种类型。因此这里保留一份由 Vue 渲染的、附有结构标记的 HTML。

```ts
import { createTemplate, parseTemplate, renderSnapshot } from './codec.ts'
import { original as data, expected as templateString } from './examples.ts'

const host = document.createElement('div')
document.body.append(host)
const html = renderSnapshot(data, host)
console.assert(templateString === createTemplate(data))
console.assert(JSON.stringify(data) === JSON.stringify(parseTemplate(templateString)))

host.querySelector('h2')!.textContent = '41'
console.log(parseTemplate(templateString).age)       // 从当前页面读出 41
console.log(parseTemplate(templateString, html).age) // 从之前的快照读出 18
host.remove()
```

单参数形式要求页面上恰好有一份已挂载的快照。页面上有多个实例或需要跨页面传递时，显式传入第二个参数。调用 `serializeSnapshot(host)` 可在编辑之后重新获取 HTML。快照是明文，分享前请检查内容。

## 两个方向怎样对应

1. `createTemplate` 和 `renderSnapshot` 共用一份遍历逻辑。前者输出 Vue 单文件组件的模板部分，后者用 Vue 的 `h` 和 `render` 生成带标记的 DOM。用 `templateBindings(data)` 可以给生成的模板提供上下文。测试会独立编译生成的模板，核对两种渲染方式的元素、文字和样式。
2. `data-record` 记录键名、分组和列表长度，空列表也能保留。`data-field` 记录字段顺序、值类型、原有样式键和可选的 id。字段值从文本读回，标签取自元素名，样式开关从允许的 CSS 声明读回。快照里没有另存一份原始 JSON。
3. `parseTemplate` 用 parse5 在内存中解析 HTML，检查结构、类型和样式，再用还原出的数据重新生成模板并逐字核对。保留示例的缩进和末尾换行。导入不会执行模板或把传入的 HTML 插入页面。

## 范围

- 支持嵌套对象、字段和由字段组成的数组。列表元素的 `id` 是同一列表内唯一的数字或字符串。空列表、多种标签、`null`、布尔值、有限数值和字符串都有示例或测试。
- 原题的三个顶层名称直接用作绑定。其他键通过 `fields[i]` 访问，含引号或尖括号的键不会进入表达式。字段只接受 `codec.ts` 中列出的文本类标签，样式限于 `bold`、`italic` 和 `inline` 三个布尔开关。
- 只解析本项目生成的格式。编辑数值时须使用该数字的规范字符串形式。文本不支持空字符 U+0000。记录层数最多 24，字段和列表项计数最多 4096，待解析的模板和 HTML 各不超过 100 万个 UTF-16 码元。快照的结构校验不能证明来源可信。

## 本地运行

使用 Node.js 22.24.0 和 npm 10.9.9 验证。项目锁定了依赖版本。

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run build
npm run dev
```

测试包含题目两条严格等式、120 组确定性的嵌套数据、编辑后再读取、跨示例导入、还原和错误输入。
