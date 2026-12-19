<script setup lang="ts">
defineProps<{ modelValue: string; options: { key: string; label: string; count?: number | string }[] }>()
const emit = defineEmits<{ (e: 'update:modelValue', v: string): void }>()
defineOptions({ name: 'common-ui-Chips' })
</script>

<template>
  <div class="chips" role="group">
    <button
      v-for="o in options"
      :key="o.key"
      class="chip"
      type="button"
      :class="{ 'is-active': modelValue === o.key }"
      @click="emit('update:modelValue', o.key)"
    >
      <span>{{ o.label }}</span>
      <span v-if="o.count !== undefined" class="num" style="opacity: .75">{{ o.count }}</span>
    </button>
  </div>
</template>
