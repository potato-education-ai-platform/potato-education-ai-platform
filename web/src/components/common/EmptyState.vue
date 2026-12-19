<script setup lang="ts">
import SceneArt from '@/components/art/SceneArt.vue'

withDefaults(
  defineProps<{ title: string; desc?: string; scene?: 'empty' | 'error' | 'celebrate' | 'desk' | 'space' }>(),
  { desc: '', scene: 'empty' }
)
defineOptions({ name: 'common-ui-EmptyState' })
</script>

<template>
  <div class="empty">
    <SceneArt :scene="scene" :size="132" />
    <b style="margin-top: 16px">{{ title }}</b>
    <p v-if="desc" class="hint" style="margin-top: 4px">{{ desc }}</p>
    <div v-if="$slots.action" style="margin-top: 16px">
      <slot name="action" />
    </div>
  </div>
</template>
