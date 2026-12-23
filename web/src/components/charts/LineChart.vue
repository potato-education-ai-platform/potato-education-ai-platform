<script setup lang="ts">
import { computed, useId } from 'vue'

const props = defineProps<{
  points: { label: string; value: number; text?: string }[]
  unit?: string
  showValues?: boolean
}>()

const gid = useId()

const hasData = computed(function () { return Array.isArray(props.points) && props.points.length > 0 })

// 纵轴留 15% 余量，曲线不贴顶
const max = computed(function () {
  const m = (Array.isArray(props.points) ? props.points : []).reduce(function (acc, p) {
    const v = Number(p.value)
    return Number.isFinite(v) && v > acc ? v : acc
  }, 0)
  return m > 0 ? m * 1.15 : 1
})

// 百分比坐标系：viewBox 0 0 100 100 + preserveAspectRatio="none"，
// 图形随卡片宽度与高度自由拉伸，图表不再留空洞
const coords = computed(function () {
  const list = Array.isArray(props.points) ? props.points : []
  const n = list.length
  return list.map(function (p, i) {
    const x = n === 1 ? 50 : (i / (n - 1)) * 100
    const y = Math.max(100 - (p.value / max.value) * 100, 3)
    return { x: x, y: y, label: p.label, text: p.text }
  })
})

const linePath = computed(function () {
  return coords.value.map(function (c, i) {
    return (i === 0 ? 'M' : 'L') + c.x.toFixed(2) + ' ' + c.y.toFixed(2)
  }).join(' ')
})

const areaPath = computed(function () {
  const list = coords.value
  if (!list.length) return ''
  const first = list[0]
  const last = list[list.length - 1]
  return linePath.value + ' L' + last.x.toFixed(2) + ' 100 L' + first.x.toFixed(2) + ' 100 Z'
})

const peakIndex = computed(function () {
  let idx = -1
  let m = -Infinity
  const list = Array.isArray(props.points) ? props.points : []
  list.forEach(function (p, i) {
    if (p.value > m) { m = p.value; idx = i }
  })
  return idx
})

const gridLines = [0, 25, 50, 75, 100]

defineOptions({ name: 'common-chart-LineChart' })
</script>

<template>
  <div class="line-chart">
    <p v-if="!hasData" class="chart-empty" role="status">暂无数据</p>
    <template v-else>
      <div class="lc-plot">
        <svg
          class="lc-svg"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          role="img"
          aria-label="趋势图"
        >
          <defs>
            <linearGradient :id="gid" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" :style="{ stopColor: 'var(--color-primary)', stopOpacity: '.24' }" />
              <stop offset="100%" :style="{ stopColor: 'var(--color-primary)', stopOpacity: '0' }" />
            </linearGradient>
          </defs>
          <line
            v-for="y in gridLines"
            :key="y"
            class="lc-grid"
            x1="0"
            x2="100"
            :y1="y"
            :y2="y"
          />
          <path :d="areaPath" :fill="'url(#' + gid + ')'" />
          <path
            :d="linePath"
            fill="none"
            :style="{ stroke: 'var(--color-primary)' }"
            stroke-width="2"
            vector-effect="non-scaling-stroke"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
        <template v-for="(c, i) in coords" :key="i">
          <span
            class="lc-dot"
            :class="{ 'is-peak': i === peakIndex }"
            :style="{ left: c.x + '%', top: c.y + '%' }"
          />
          <span
            v-if="showValues && c.text"
            class="lc-value"
            :style="{ left: c.x + '%', top: c.y + '%' }"
          >{{ c.text }}</span>
        </template>
      </div>
      <!-- 横轴日期不折行；窄屏隔点显示（隐藏偶数位标签，保留 flex 占位以免错位） -->
      <div class="lc-labels">
        <span
          v-for="(c, i) in coords"
          :key="i"
          :class="{ 'lc-label-alt': i % 2 === 1 }"
        >{{ c.label }}</span>
      </div>
    </template>
  </div>
</template>

<style scoped>
.chart-empty {
  flex: 1 1 auto;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 120px;
  margin: 0;
  padding: 16px;
  color: var(--color-muted);
  font-size: 13px;
  line-height: 1.6;
  text-align: center;
}
</style>
