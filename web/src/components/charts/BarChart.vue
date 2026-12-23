<script setup lang="ts">
import { computed } from 'vue'
import type { BarItem } from '@/types'

const props = withDefaults(defineProps<{ items: BarItem[]; showLabels?: boolean }>(), {
  showLabels: true
})
const hasData = computed(function () { return Array.isArray(props.items) && props.items.length > 0 })
// 空数组安全：归约初值为 0，避免 Math.max() 得到 -Infinity 或把 undefined 带进计算
const max = computed(function () {
  const m = (Array.isArray(props.items) ? props.items : []).reduce(function (acc, i) {
    const v = Number(i.value)
    return Number.isFinite(v) && v > acc ? v : acc
  }, 0)
  return m > 0 ? m : 1
})
function pct(v: number) {
  const n = Number(v)
  return Number.isFinite(n) ? Math.round((n / max.value) * 100) : 0
}

defineOptions({ name: 'common-chart-BarChart' })
</script>

<template>
  <div class="bar-chart">
    <p v-if="!hasData" class="chart-empty" role="status">暂无数据</p>
    <template v-else>
      <div class="bars">
        <div
          v-for="(it, i) in items"
          :key="i"
          class="bar"
          :class="{ 'is-peak': it.peak, 'is-light': it.light }"
        >
          <b class="num">{{ it.text }}</b>
          <i :style="{ '--v': pct(it.value) }" />
        </div>
      </div>
      <div v-if="showLabels !== false" class="bar-labels">
        <span v-for="(it, i) in items" :key="i">{{ it.label }}</span>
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
