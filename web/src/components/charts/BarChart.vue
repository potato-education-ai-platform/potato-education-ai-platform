<script setup lang="ts">
import { computed } from 'vue'
import type { BarItem } from '@/types'

const props = withDefaults(defineProps<{ items: BarItem[]; showLabels?: boolean }>(), {
  showLabels: true
})
const max = computed(function () {
  const m = Math.max.apply(null, props.items.map(function (i) { return i.value }))
  return m > 0 ? m : 1
})
function pct(v: number) { return Math.round((v / max.value) * 100) }

defineOptions({ name: 'common-chart-BarChart' })
</script>

<template>
  <div class="bar-chart">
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
  </div>
</template>
