<script setup lang="ts">
import { computed } from 'vue'
import { ICONS } from '@/icons'

// 通用图标：内联 SVG，颜色跟随 currentColor
const props = withDefaults(
  defineProps<{ name: string; size?: number | string; stroke?: number; label?: string }>(),
  { size: 20, stroke: 1.75, label: '' }
)

defineOptions({ name: 'common-ui-Icon' })

const inner = computed(() => ICONS[props.name] || '')
const px = computed(() => (typeof props.size === 'number' ? props.size + 'px' : props.size))
</script>

<template>
  <svg
    class="ico"
    :style="{ width: px, height: px }"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    :stroke-width="stroke"
    stroke-linecap="round"
    stroke-linejoin="round"
    :aria-hidden="label ? undefined : 'true'"
    :aria-label="label || undefined"
    role="img"
    v-html="inner"
  />
</template>

<style scoped>
.ico { flex-shrink: 0; display: block; }
</style>
