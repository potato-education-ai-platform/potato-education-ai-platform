<script setup lang="ts">
defineProps<{ modelValue: string; tabs: { key: string; label: string }[] }>()
const emit = defineEmits<{ (e: 'update:modelValue', v: string): void }>()
defineOptions({ name: 'common-ui-VerticalTabs' })
</script>

<template>
  <div class="vtabs" role="tablist">
    <button
      v-for="t in tabs"
      :key="t.key"
      class="vtab"
      type="button"
      role="tab"
      :class="{ 'is-active': modelValue === t.key }"
      :aria-selected="modelValue === t.key"
      @click="emit('update:modelValue', t.key)"
    >
      {{ t.label }}
    </button>
  </div>
</template>
