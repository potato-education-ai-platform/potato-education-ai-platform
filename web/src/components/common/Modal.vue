<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import Icon from './Icon.vue'

const props = withDefaults(
  defineProps<{ open: boolean; title: string; size?: 'sm' | 'md' | 'lg' }>(),
  { size: 'md' }
)
const emit = defineEmits<{ (e: 'close'): void }>()
const body = ref<HTMLElement | null>(null)
const dialog = ref<HTMLElement | null>(null)
let lastActive: HTMLElement | null = null
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

function focusables(): HTMLElement[] {
  const root = dialog.value
  if (!root) return []
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(function (n) {
    return n.offsetWidth > 0 || n.offsetHeight > 0 || n.getClientRects().length > 0
  })
}

function onKey(e: KeyboardEvent) {
  if (!props.open) return
  if (e.key === 'Escape') { emit('close'); return }
  // 基础焦点陷阱：Tab / Shift+Tab 在弹窗内循环，不跑到背后的页面
  if (e.key === 'Tab') {
    const list = focusables()
    if (!list.length) { e.preventDefault(); return }
    const first = list[0]
    const last = list[list.length - 1]
    const active = document.activeElement as HTMLElement | null
    if (e.shiftKey) {
      if (!active || active === first || !dialog.value?.contains(active)) { e.preventDefault(); last.focus() }
    } else if (!active || active === last || !dialog.value?.contains(active)) { e.preventDefault(); first.focus() }
  }
}

watch(function () { return props.open }, function (v) {
  if (v) {
    lastActive = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setTimeout(function () {
      const first = body.value && body.value.querySelector('input,select,textarea,button') as HTMLElement | null
      if (first) first.focus()
      else { const list = focusables(); if (list.length) list[0].focus() }
    }, 60)
  } else if (lastActive) {
    // 关闭后把焦点还给触发元素（仍然存在且可聚焦时才归还）
    const prev = lastActive
    lastActive = null
    if (document.contains(prev) && typeof prev.focus === 'function') prev.focus()
  }
}, { immediate: true })
onMounted(function () { document.addEventListener('keydown', onKey) })
onUnmounted(function () { document.removeEventListener('keydown', onKey) })

defineOptions({ name: 'common-ui-Modal' })
</script>

<template>
  <Teleport to="body">
    <div v-if="open">
      <div class="overlay-backdrop" @click="emit('close')" />
      <div ref="dialog" class="dialog" :class="{ 'dialog-sm': size === 'sm', 'dialog-lg': size === 'lg' }" role="dialog" aria-modal="true" :aria-label="title" tabindex="-1">
        <div class="dialog-head">
          <h3>{{ title }}</h3>
          <button class="btn-ico" type="button" aria-label="关闭" @click="emit('close')">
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
