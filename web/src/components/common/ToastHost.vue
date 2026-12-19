<script setup lang="ts">
import { useUi } from '@/stores/ui'
import Icon from './Icon.vue'

const ui = useUi()
defineOptions({ name: 'common-ui-ToastHost' })
</script>

<template>
  <Teleport to="body">
    <div class="toast-wrap" aria-live="polite">
      <div
        v-for="t in ui.toasts"
        :key="t.id"
        class="toast"
        :class="{ 'toast-warn': t.tone === 'warn', 'toast-bad': t.tone === 'bad' }"
      >
        <Icon v-if="t.tone === 'warn'" name="alert-triangle" :size="16" />
        <Icon v-else-if="t.tone === 'bad'" name="x-circle" :size="16" />
        <Icon v-else name="check-circle" :size="16" />
        <span>{{ t.text }}</span>
      </div>
    </div>
  </Teleport>
</template>
