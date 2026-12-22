<script setup lang="ts">
import { useUi } from '@/stores/ui'
import Icon from './Icon.vue'

const ui = useUi()
defineOptions({ name: 'common-ui-ToastHost' })
</script>

<template>
  <Teleport to="body">
    <!-- 容器用 region + aria-label 提供地标名称；单条提示自带 role=status/alert 与 aria-live，避免重复播报 -->
    <div class="toast-wrap" role="region" aria-label="操作提示">
      <div
        v-for="t in ui.toasts"
        :key="t.id"
        class="toast"
        :class="{ 'toast-warn': t.tone === 'warn', 'toast-bad': t.tone === 'bad' }"
        :role="t.tone === 'bad' ? 'alert' : 'status'"
        :aria-live="t.tone === 'bad' ? 'assertive' : 'polite'"
        aria-atomic="true"
      >
        <Icon v-if="t.tone === 'warn'" name="alert-triangle" :size="16" aria-hidden="true" />
        <Icon v-else-if="t.tone === 'bad'" name="x-circle" :size="16" aria-hidden="true" />
        <Icon v-else name="check-circle" :size="16" aria-hidden="true" />
        <span>{{ t.text }}</span>
      </div>
    </div>
  </Teleport>
</template>
