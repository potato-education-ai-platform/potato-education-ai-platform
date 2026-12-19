<script setup lang="ts">
import { computed } from 'vue'
import { toRects, P, type Shape } from './pixel'

// 课程 / 专题封面：p2 像素风重制
// 构图统一：奶油底 + 点阵 + 学科像素主体 + 星芒点缀，粗描边、块状色。
type Subject = 'math' | 'chinese' | 'english' | 'science' | 'coding' | 'history' | 'geo' | 'art' | 'default'

const props = withDefaults(
  defineProps<{ subject?: Subject; label?: string; ratio?: '16x9' | '4x3' | 'square' | 'list' | 'thumb' }>(),
  { subject: 'default', label: '', ratio: '16x9' }
)
defineOptions({ name: 'common-art-CoverArt' })

const BG: Record<string, string> = {
  math: '#EEF2FF', chinese: '#FFF4DC', english: '#EAF4FB', science: '#EAF8EF',
  coding: '#1B2450', history: '#FFF4DC', geo: '#EAF4FB', art: '#FFF7E6', default: '#FFF3DE'
}
const DOT: Record<string, string> = {
  coding: '#43508F'
}

/** 学科主体：像素块（不含描边，由 toRects 统一加粗描边） */
function emblem(k: Subject): Shape[] {
  const s: Shape[] = []
  if (k === 'math') {
    s.push({ x: 6, y: 15, w: 4, h: 2, c: P.blue })
    s.push({ x: 10, y: 13, w: 4, h: 4, c: P.blueLt })
    s.push({ x: 14, y: 11, w: 4, h: 6, c: P.blue })
    s.push({ x: 18, y: 9, w: 4, h: 8, c: P.blueLt })
    s.push({ x: 22, y: 7, w: 4, h: 10, c: P.blue })
    s.push({ x: 26, y: 5, w: 4, h: 12, c: P.blueDk })
    s.push({ x: 26, y: 4, w: 4, h: 1, c: P.amber })
    s.push({ x: 30, y: 13, w: 3, h: 1, c: P.amber })
    s.push({ x: 31, y: 14, w: 1, h: 1, c: P.amber })
  } else if (k === 'chinese') {
    s.push({ x: 12, y: 4, w: 16, h: 14, c: P.cream })
    s.push({ x: 12, y: 4, w: 16, h: 1, c: P.sand })
    s.push({ x: 12, y: 17, w: 16, h: 1, c: P.sand })
    s.push({ x: 15, y: 6, w: 2, h: 10, c: P.blueDk })
    s.push({ x: 19, y: 6, w: 2, h: 10, c: P.blueDk })
    s.push({ x: 23, y: 6, w: 2, h: 7, c: P.blueDk })
    s.push({ x: 14, y: 8, w: 2, h: 1, c: P.blueDk })
    s.push({ x: 23, y: 15, w: 4, h: 4, c: P.red })
    s.push({ x: 24, y: 16, w: 2, h: 1, c: P.cream })
  } else if (k === 'english') {
    s.push({ x: 9, y: 5, w: 21, h: 10, c: P.blue })
    s.push({ x: 11, y: 15, w: 3, h: 2, c: P.blue })
    s.push({ x: 15, y: 7, w: 2, h: 1, c: P.white })
    s.push({ x: 14, y: 8, w: 4, h: 1, c: P.white })
    s.push({ x: 15, y: 9, w: 2, h: 1, c: P.white })
    s.push({ x: 14, y: 10, w: 4, h: 1, c: P.white })
    s.push({ x: 21, y: 8, w: 6, h: 1, c: P.sky })
    s.push({ x: 21, y: 10, w: 4, h: 1, c: P.sky })
  } else if (k === 'science') {
    s.push({ x: 18, y: 3, w: 4, h: 3, c: P.cream })
    s.push({ x: 16, y: 6, w: 8, h: 2, c: P.cream })
    s.push({ x: 14, y: 8, w: 12, h: 3, c: P.cream })
    s.push({ x: 13, y: 11, w: 14, h: 6, c: P.cream })
    s.push({ x: 14, y: 13, w: 12, h: 4, c: P.green })
    s.push({ x: 17, y: 11, w: 2, h: 1, c: P.greenLt })
    s.push({ x: 21, y: 10, w: 1, h: 1, c: P.greenLt })
    s.push({ x: 24, y: 12, w: 1, h: 1, c: P.greenLt })
    s.push({ x: 30, y: 6, w: 3, h: 3, c: P.amberLt })
  } else if (k === 'coding') {
    s.push({ x: 8, y: 4, w: 24, h: 14, c: '#0E1636' })
    s.push({ x: 8, y: 4, w: 24, h: 3, c: '#25306B' })
    s.push({ x: 10, y: 5, w: 1, h: 1, c: P.red })
    s.push({ x: 12, y: 5, w: 1, h: 1, c: P.amber })
    s.push({ x: 14, y: 5, w: 1, h: 1, c: P.green })
    s.push({ x: 13, y: 9, w: 2, h: 1, c: P.amber })
    s.push({ x: 12, y: 10, w: 1, h: 1, c: P.amber })
    s.push({ x: 13, y: 11, w: 2, h: 1, c: P.amber })
    s.push({ x: 17, y: 10, w: 5, h: 1, c: P.blueLt })
    s.push({ x: 25, y: 9, w: 2, h: 1, c: P.amber })
    s.push({ x: 27, y: 10, w: 1, h: 1, c: P.amber })
    s.push({ x: 25, y: 11, w: 2, h: 1, c: P.amber })
    s.push({ x: 16, y: 13, w: 8, h: 1, c: '#3A4A8C' })
  } else if (k === 'history') {
    s.push({ x: 13, y: 4, w: 14, h: 2, c: P.blue })
    s.push({ x: 15, y: 6, w: 10, h: 1, c: P.blueLt })
    s.push({ x: 14, y: 7, w: 2, h: 8, c: P.cream })
    s.push({ x: 18, y: 7, w: 2, h: 8, c: P.cream })
    s.push({ x: 22, y: 7, w: 2, h: 8, c: P.cream })
    s.push({ x: 26, y: 7, w: 1, h: 8, c: P.cream })
    s.push({ x: 12, y: 15, w: 16, h: 2, c: P.amber })
    s.push({ x: 11, y: 17, w: 18, h: 1, c: P.amberLt })
  } else if (k === 'geo') {
    const rows: Array<[number, number, number]> = [[6, 16, 8], [7, 14, 12], [8, 13, 14], [9, 13, 14], [10, 13, 14], [11, 13, 14], [12, 14, 12], [13, 16, 8]]
    rows.forEach(function (r) { s.push({ x: r[1], y: r[0], w: r[2], h: 1, c: P.sky }) })
    s.push({ x: 19, y: 6, w: 2, h: 8, c: P.blueLt })
    s.push({ x: 13, y: 9, w: 14, h: 1, c: P.blueLt })
    s.push({ x: 27, y: 4, w: 4, h: 3, c: P.amber })
    s.push({ x: 28, y: 7, w: 2, h: 1, c: P.amber })
    s.push({ x: 28, y: 4, w: 1, h: 1, c: P.white })
  } else if (k === 'art') {
    s.push({ x: 13, y: 8, w: 14, h: 6, c: P.cream })
    s.push({ x: 14, y: 7, w: 12, h: 1, c: P.cream })
    s.push({ x: 14, y: 14, w: 12, h: 1, c: P.cream })
    s.push({ x: 16, y: 9, w: 2, h: 2, c: P.blue })
    s.push({ x: 20, y: 8, w: 2, h: 2, c: P.amber })
    s.push({ x: 24, y: 9, w: 2, h: 2, c: P.green })
    s.push({ x: 20, y: 12, w: 2, h: 2, c: P.red })
    s.push({ x: 28, y: 6, w: 1, h: 9, c: P.blueDk })
    s.push({ x: 29, y: 15, w: 2, h: 2, c: P.amber })
  } else {
    // 默认：像素土豆
    const body: Array<[number, number, number]> = [[10, 16, 8], [11, 14, 12], [12, 13, 14], [13, 13, 14], [14, 13, 14], [15, 14, 12], [16, 16, 8]]
    body.forEach(function (r) { s.push({ x: r[1], y: r[0], w: r[2], h: 1, c: P.orange }) })
    s.push({ x: 15, y: 13, w: 10, h: 2, c: P.cream })
    s.push({ x: 18, y: 12, w: 2, h: 2, c: P.outline })
    s.push({ x: 18, y: 12, w: 1, h: 1, c: P.white })
    s.push({ x: 23, y: 12, w: 2, h: 2, c: P.outline })
    s.push({ x: 23, y: 12, w: 1, h: 1, c: P.white })
    s.push({ x: 20, y: 15, w: 2, h: 1, c: P.outline })
    s.push({ x: 20, y: 8, w: 1, h: 3, c: P.greenDk })
    s.push({ x: 18, y: 7, w: 2, h: 1, c: P.green })
    s.push({ x: 21, y: 6, w: 3, h: 1, c: P.green })
    s.push({ x: 22, y: 7, w: 2, h: 1, c: P.greenLt })
  }
  return s
}

const bgColor = computed(function () { return BG[props.subject] || BG.default })
const dotColor = computed(function () { return DOT[props.subject] || '#C7CFE8' })
const dots = computed(function () {
  const out: Rect2[] = []
  for (let y = 2; y < 21; y += 3) {
    for (let x = 2; x < 39; x += 3) {
      out.push({ x: x, y: y, w: 0.7, h: 0.7, c: dotColor.value, k: 'd' + x + '-' + y })
    }
  }
  return out
})
type Rect2 = { x: number; y: number; w: number; h: number; c: string; k: string }
const rects = computed(function () { return toRects(emblem(props.subject)) })
</script>

<template>
  <div class="art cover" :class="'ratio-' + ratio" :data-subject="subject">
    <svg viewBox="0 0 40 22" preserveAspectRatio="xMidYMid slice" shape-rendering="crispEdges" aria-hidden="true">
      <rect x="0" y="0" width="40" height="22" :fill="bgColor" />
      <rect v-for="d in dots" :key="d.k" :x="d.x" :y="d.y" :width="d.w" :height="d.h" :fill="d.c" opacity=".55" />
      <!-- 星芒 -->
      <g :fill="subject === 'coding' ? '#F5C86B' : '#F5A524'" opacity=".9">
        <rect x="34.5" y="3" width="0.8" height="2.2" />
        <rect x="33.8" y="3.7" width="2.2" height="0.8" />
        <rect x="4.5" y="17" width="0.7" height="1.7" opacity=".7" />
        <rect x="3.9" y="17.5" width="1.7" height="0.7" opacity=".7" />
      </g>
      <rect
        v-for="r in rects"
        :key="r.k"
        :x="r.x"
        :y="r.y"
        :width="r.w"
        :height="r.h"
        :fill="r.c"
      />
    </svg>
    <span v-if="label" class="art-label">{{ label }}</span>
  </div>
</template>

<style scoped>
.cover { width: 100%; }
.cover svg { width: 100%; height: 100%; display: block; }
.ratio-16x9 { aspect-ratio: 16 / 9; }
.ratio-4x3 { aspect-ratio: 4 / 3; }
.ratio-square { aspect-ratio: 1; }
.ratio-list { width: 96px; height: 72px; }
.ratio-thumb { width: 72px; height: 48px; }
</style>
