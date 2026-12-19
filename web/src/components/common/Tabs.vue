<script setup lang="ts">
import Icon from './Icon.vue'

defineProps<{
  modelValue: string
  tabs: { key: string; label: string; count?: number | string; icon?: string }[]
  card?: boolean
  small?: boolean
}>()
const emit = defineEmits<{ (e: 'update:modelValue', v: string): void }>()

function onKey(e: KeyboardEvent, i: number, list: any[]) {
  let n = i
  if (e.key === 'ArrowRight') n = (i + 1) % list.length
  else if (e.key === 'ArrowLeft') n = (i - 1 + list.length) % list.length
  else if (e.key === 'Home') n = 0
  else if (e.key === 'End') n = list.length - 1
  else return
  e.preventDefault()
  emit('update:modelValue', list[n].key)
}

defineOptions({ name: 'common-ui-Tabs' })
</script>

<template>
  <div class="tabs" :class="{ 'tabs-card': card, 'tabs-sm': small }" role="tablist">
    <button
      v-for="(t, i) in tabs"
      :key="t.key"
      class="tab"
      type="button"
      role="tab"
      :class="{ 'is-active': modelValue === t.key }"
      :aria-selected="modelValue === t.key"
      @click="emit('update:modelValue', t.key)"
      @keydown="onKey($event, i, tabs)"
    >
      <Icon v-if="t.icon" :name="t.icon" :size="16" />
      <span>{{ t.label }}</span>
      <span v-if="t.count !== undefined" class="cnt num">{{ t.count }}</span>
    </button>
  </div>
</template>
