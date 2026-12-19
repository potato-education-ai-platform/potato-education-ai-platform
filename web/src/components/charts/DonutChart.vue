<script setup lang="ts">
withDefaults(
  defineProps<{
    value: number
    label?: string
    sub?: string
    size?: 'sm' | 'md' | 'lg'
    tone?: 'primary' | 'accent'
    dark?: boolean
  }>(),
  { label: '', sub: '', size: 'md', tone: 'primary', dark: false }
)
defineOptions({ name: 'common-chart-DonutChart' })
</script>

<template>
  <div
    class="donut"
    :class="{
      'donut-sm': size === 'sm',
      'donut-lg': size === 'lg',
      'donut-accent': tone === 'accent',
      'donut-on-dark': dark
    }"
    :style="{ '--v': value }"
    role="img"
    :aria-label="label + ' ' + value + '%'"
  >
    <span class="num">
      {{ label || value + '%' }}
      <small v-if="sub">{{ sub }}</small>
    </span>
  </div>
</template>
