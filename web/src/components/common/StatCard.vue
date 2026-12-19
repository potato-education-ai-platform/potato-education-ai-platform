<script setup lang="ts">
import type { StatItem } from '@/types'
import Icon from './Icon.vue'

defineProps<{ item: StatItem }>()
defineOptions({ name: 'common-ui-StatCard' })
</script>

<template>
  <div class="stat" :class="{ 'stat-dark': item.dark }">
    <span class="stat-ico">
      <Icon :name="item.icon" :size="20" />
    </span>
    <div style="min-width: 0">
      <div class="stat-label">{{ item.label }}</div>
      <div class="stat-value">
        {{ item.value }}<small v-if="item.unit">{{ item.unit }}</small>
        <span
          v-if="item.trend"
          class="stat-trend"
          :class="{ up: item.trend === 'up', down: item.trend === 'down' }"
        >
          <Icon v-if="item.trend === 'up'" name="arrow-up" :size="12" />
          <Icon v-else-if="item.trend === 'down'" name="chev-d" :size="12" />
          <span v-if="item.trendText">{{ item.trendText }}</span>
        </span>
      </div>
    </div>
  </div>
</template>
