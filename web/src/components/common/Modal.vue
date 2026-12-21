<script setup lang="ts">
import { ref, useId } from 'vue'
import Icon from './Icon.vue'
import { useFocusTrap } from '@/composables/useFocusTrap'

const props = withDefaults(
  defineProps<{ open: boolean; title: string; size?: 'sm' | 'md' | 'lg' }>(),
  { size: 'md' }
)
const emit = defineEmits<{ (e: 'close'): void }>()
const body = ref<HTMLElement | null>(null)
const dialog = ref<HTMLElement | null>(null)
const titleId = 'mpe-modal-title-' + useId()

useFocusTrap(dialog, function () { return props.open }, {
  onEscape: function () { emit('close') },
  initialFocus: function () {
    const scope = body.value || dialog.value
    if (!scope) return null
    return scope.querySelector<HTMLElement>('input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), a[href]') || dialog.value
  }
})


defineOptions({ name: 'common-ui-Modal' })
</script>

<template>
  <Teleport to="body">
    <div v-if="open">
      <div class="overlay-backdrop" @click="emit('close')" />
      <div
        ref="dialog"
        class="dialog"
        :class="{ 'dialog-sm': size === 'sm', 'dialog-lg': size === 'lg' }"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="titleId"
        tabindex="-1"
      >
        <div class="dialog-head">
          <h3 :id="titleId">{{ title }}</h3>
          <button class="btn-ico" type="button" aria-label="关闭弹窗" @click="emit('close')">
            <Icon name="x" :size="16" />
          </button>
        </div>
        <div ref="body" class="dialog-body">
          <slot />
        </div>
        <div v-if="$slots.foot" class="dialog-foot">
          <slot name="foot" />
        </div>
      </div>
    </div>
  </Teleport>
</template>
