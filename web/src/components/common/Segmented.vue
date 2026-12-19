<script setup lang="ts">
defineProps<{ modelValue: string; options: { key: string; label: string }[]; small?: boolean }>()
const emit = defineEmits<{ (e: 'update:modelValue', v: string): void }>()
defineOptions({ name: 'common-ui-Segmented' })
</script>

<template>
  <div class="seg" :class="{ 'seg-sm': small }" role="group">
    <button
      v-for="o in options"
      :key="o.key"
      type="button"
      :class="{ 'is-active': modelValue === o.key }"
      @click="emit('update:modelValue', o.key)"
    >
      {{ o.label }}
    </button>
  </div>
</template>
