// Public example from BetaSu/fe-hunter #42. Keep the original order and final newline.
import type { Records } from './codec.ts'

export const original: Records = {
  name: {
    value: 'byoungd',
    style: {
      bold: true,
      italic: true,
      inline: false,
    },
    tag: 'p',
  },
  age: {
    value: 18,
    style: {
      bold: false,
      italic: true,
    },
    tag: 'h2',
  },
  skills: [
    {
      id: '0',
      value: 'Vue',
      style: {
        bold: true,
        italic: false,
      },
      tag: 'span',
    },
    {
      id: '1',
      value: 'React',
      style: {
        bold: true,
        italic: false,
      },
      tag: 'span',
    },
    {
      id: '2',
      value: 'Rust',
      style: {
        bold: false,
        italic: true,
      },
      tag: 'span',
    },
  ],
}

export const expected = `<template>
  <div>
    <div>
      <p :style="styleHelper(name.style)">{{ name.value }}</p>
    </div>
    <div>
      <h2 :style="styleHelper(age.style)">{{ age.value }}</h2>
    </div>
    <div v-for="skill in skills" :key="skill.id">
      <span :style="styleHelper(skill.style)">{{ skill.value }}</span>
    </div>
  </div>
</template>
`

export const extended: Records = {
  '档案 & <作者>': {
    name: { value: '张三 & "赵四" <友>', style: { bold: true }, tag: 'h3' },
    rank: { tag: 'strong', style: {}, value: '007' },
    subscribed: { tag: 'em', value: false, style: { italic: false } },
  },
  topics: [
    { tag: 'code', id: '007', style: { inline: true }, value: '{{ 7 + 1 }}' },
    { id: 7, value: 7, tag: 'span', style: { bold: true, italic: true } },
  ],
  '空列表': [],
  note: { value: null, style: {}, tag: 'p' },
}
