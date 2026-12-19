<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ axes: { label: string; value: number }[]; max?: number }>()

const CX = 100
const CY = 104
const R = 66
const levels = [0.25, 0.5, 0.75, 1]

function point(i: number, ratio: number) {
  const n = props.axes.length
  const a = (-90 + (360 / n) * i) * (Math.PI / 180)
  return { x: CX + Math.cos(a) * R * ratio, y: CY + Math.sin(a) * R * ratio }
}

const gridPolys = computed(function () {
  return levels.map(function (lv) {
    return props.axes.map(function (_, i) {
      const p = point(i, lv)
      return p.x.toFixed(1) + ',' + p.y.toFixed(1)
    }).join(' ')
  })
})

const dataPoly = computed(function () {
  const max = props.max || 100
  return props.axes.map(function (ax, i) {
    const p = point(i, Math.max(0, Math.min(1, ax.value / max)))
    return p.x.toFixed(1) + ',' + p.y.toFixed(1)
  }).join(' ')
})

const labels = computed(function () {
  return props.axes.map(function (ax, i) {
    const p = point(i, 1.24)
    const a = (-90 + (360 / props.axes.length) * i)
    const anchor = Math.abs(Math.cos(a * Math.PI / 180)) < 0.3 ? 'middle' : (Math.cos(a * Math.PI / 180) > 0 ? 'start' : 'end')
    return { x: p.x, y: p.y + 3, text: ax.label, anchor: anchor }
  })
})

const dots = computed(function () {
  const max = props.max || 100
  return props.axes.map(function (ax, i) { return point(i, Math.max(0, Math.min(1, ax.value / max))) })
})

defineOptions({ name: 'common-chart-RadarChart' })
</script>

<template>
  <svg class="radar" viewBox="0 0 200 200" fill="none" role="img" aria-label="能力雷达图">
    <polygon
      v-for="(p, i) in gridPolys"
      :key="i"
      :points="p"
      stroke="#E4E8F0"
      stroke-width="1"
      fill="none"
    />
    <line
      v-for="(ax, i) in axes"
      :key="'l' + i"
      :x1="CX" :y1="CY"
      :x2="point(i, 1).x" :y2="point(i, 1).y"
      stroke="#E4E8F0" stroke-width="1"
    />
    <polygon :points="dataPoly" fill="#3457E0" opacity=".14" stroke="#3457E0" stroke-width="2" />
    <circle v-for="(d, i) in dots" :key="'d' + i" :cx="d.x" :cy="d.y" r="3.5" fill="#F5A524" />
    <text
      v-for="(t, i) in labels"
      :key="'t' + i"
      :x="t.x" :y="t.y"
      :text-anchor="t.anchor"
      font-size="9" fill="#5F6B80"
    >{{ t.text }}</text>
  </svg>
</template>

<style scoped>
.radar { width: 100%; max-width: 240px; height: auto; margin: 0 auto; display: block; }
</style>
