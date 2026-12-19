<script setup lang="ts">
import Icon from './Icon.vue'
withDefaults(defineProps<{ text?: string }>(), { text: '该分类下暂无内容' })
defineOptions({ name: 'common-ui-FilterEmpty' })
</script>

<template>
  <div class="empty" style="padding: 32px 16px">
    <Icon name="search" :size="24" style="margin: 0 auto 8px; color: var(--color-faint)" />
    <p class="hint">{{ text }}</p>
  </div>
</template>
