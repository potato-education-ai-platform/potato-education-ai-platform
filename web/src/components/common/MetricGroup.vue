<script setup lang="ts">
import type { MetricItem } from '@/types'
import Icon from './Icon.vue'

defineProps<{ items: MetricItem[] }>()
defineOptions({ name: 'common-ui-MetricGroup' })
</script>

<template>
  <div class="metrics">
    <div v-for="m in items" :key="m.label" class="metric">
      <span class="metric-ico">
        <Icon :name="m.icon" :size="18" />
      </span>
      <div class="metric-value">{{ m.value }}<small v-if="m.unit">{{ m.unit }}</small></div>
      <div class="metric-label">{{ m.label }}</div>
    </div>
  </div>
</template>
