<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useSession } from '@/stores/session'
import Sidebar from './Sidebar.vue'
import TopBar from './TopBar.vue'
import BottomNav from './BottomNav.vue'

const route = useRoute()
const session = useSession()
const navOpen = ref(false)

// 侧栏宽度：可拖拽调节，范围 200–400，默认 236，本地持久化
const MIN_W = 200
const MAX_W = 400
const DEFAULT_W = 236
const W_KEY = 'mpe-side-w'
const sideW = ref(DEFAULT_W)
const dragging = ref(false)

function clampW(v: number) {
  return Math.min(MAX_W, Math.max(MIN_W, Math.round(v)))
}
function applyW(v: number) {
  sideW.value = clampW(v)
  try { localStorage.setItem(W_KEY, String(sideW.value)) } catch (e) { /* 隐私模式忽略 */ }
}

onMounted(function () {
  try {
    const saved = Number(localStorage.getItem(W_KEY))
    if (saved) sideW.value = clampW(saved)
  } catch (e) { /* ignore */ }
})

function onDown(e: PointerEvent) {
  if (session.collapsed) return
  dragging.value = true
  const el = e.currentTarget as HTMLElement
  try { el.setPointerCapture(e.pointerId) } catch (err) { /* ignore */ }
  e.preventDefault()
}
function onMove(e: PointerEvent) {
  if (!dragging.value) return
  applyW(e.clientX)
}
function onUp(e: PointerEvent) {
  if (!dragging.value) return
  dragging.value = false
  const el = e.currentTarget as HTMLElement
  try { el.releasePointerCapture(e.pointerId) } catch (err) { /* ignore */ }
}
function onKey(e: KeyboardEvent) {
  if (session.collapsed) return
  if (e.key === 'ArrowLeft') { applyW(sideW.value - 16); e.preventDefault() }
  else if (e.key === 'ArrowRight') { applyW(sideW.value + 16); e.preventDefault() }
  else if (e.key === 'Home') { applyW(DEFAULT_W); e.preventDefault() }
}

const shellEl = ref<HTMLElement | null>(null)

// 路由变化：收起移动端抽屉；≤768 时 .shell 是内容滚动容器，切屏后回到顶部
watch(function () { return route.fullPath }, function () {
  navOpen.value = false
  if (shellEl.value) shellEl.value.scrollTop = 0
})

// 演示登录：路由角色与外壳角色同步（冷开 /teacher/home 等也能切到正确角色）
watch(function () { return route.meta.role as string }, function (r) {
  if (r && r !== 'public' && r !== session.role && typeof (session as any).setRole === 'function') (session as any).setRole(r)
  navOpen.value = false
}, { immediate: true })

const useBottom = computed(function () {
  return session.role === 'student' || session.role === 'parent'
})

defineOptions({ name: 'common-shell-AppShell' })
</script>

<template>
  <div
    class="app"
    :data-end="session.role"
    :style="{ '--side-w': sideW + 'px' }"
    :class="{
      'is-collapsed': session.collapsed,
      'is-nav-open': navOpen,
      'has-bottom-nav': useBottom,
      'is-resizing': dragging
    }"
  >
    <Sidebar @close="navOpen = false" />
    <div
      v-if="!session.collapsed"
      class="side-resizer"
      :class="{ 'is-dragging': dragging }"
      role="separator"
      aria-orientation="vertical"
      aria-label="拖动调整侧栏宽度"
      :aria-valuenow="sideW"
      :aria-valuemin="MIN_W"
      :aria-valuemax="MAX_W"
      tabindex="0"
      title="拖动调整宽度，双击复位"
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
      @keydown="onKey"
      @dblclick="applyW(DEFAULT_W)"
    >
      <span />
    </div>
    <div v-if="navOpen" class="nav-backdrop" @click="navOpen = false" />
    <div ref="shellEl" class="shell">
      <TopBar @toggle-nav="navOpen = !navOpen" />
      <main class="page">
        <slot />
      </main>
    </div>
    <BottomNav v-if="useBottom" />
  </div>
</template>

<style scoped>
/* 移动端抽屉浮在顶栏之上，遮罩覆盖内容区 */
.nav-backdrop { z-index: 65; }
</style>
