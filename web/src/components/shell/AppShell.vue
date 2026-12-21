<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useSession } from '@/stores/session'
import Sidebar from './Sidebar.vue'
import TopBar from './TopBar.vue'
import BottomNav from './BottomNav.vue'
import '@/styles/teacher-scroll.css'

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
  if (typeof history !== 'undefined' && 'scrollRestoration' in history) {
    try { history.scrollRestoration = 'manual' } catch (e) { /* ignore */ }
  }
  resetScrollPosition()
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
let scrollRaf = 0

// 双滚动容器兼容：>768 由窗口滚动，≤768 的 H5 由 .shell 独立滚动。
// 路由或认证角色变化后，在 DOM 更新后的下一帧把两者都归零，防止上一个页面/登录页的滚动位置带进新页面。
function resetScrollNow() {
  if (shellEl.value) {
    shellEl.value.scrollTop = 0
    if (typeof shellEl.value.scrollTo === 'function') { try { shellEl.value.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior }) } catch (e) { /* ignore */ } }
  }
  try { window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior }) } catch (e) { window.scrollTo(0, 0) }
  try { document.documentElement.scrollTop = 0; document.body.scrollTop = 0 } catch (e) { /* ignore */ }
}
function resetScrollPosition() {
  nextTick(function () {
    resetScrollNow()
    if (scrollRaf) cancelAnimationFrame(scrollRaf)
    scrollRaf = requestAnimationFrame(function () {
      resetScrollNow()
      requestAnimationFrame(resetScrollNow)
    })
  })
}
function onRouteChange() {
  navOpen.value = false
  resetScrollPosition()
}
watch(function () { return route.fullPath }, onRouteChange)
watch(function () { return session.role }, function () { navOpen.value = false; resetScrollPosition() })
watch(function () { return route.meta.role }, function () { navOpen.value = false })
watch(navOpen, async function (value) {
  if (typeof document === 'undefined') return
  document.documentElement.classList.toggle('mpe-nav-open', value)
  if (value) {
    await nextTick()
    const close = document.querySelector<HTMLElement>('.sidebar .side-close')
    if (close) close.focus()
  }
})
onBeforeUnmount(function () {
  if (scrollRaf) cancelAnimationFrame(scrollRaf)
  navOpen.value = false
  if (typeof document !== 'undefined') document.documentElement.classList.remove('mpe-nav-open')
})

// 移动端与消费端共用底导；教师端、管理后台不显示底导（避免和教师/管理端的桌面工作流混淆）。
const useBottom = computed(function () {
  if (!session.authedRole) return false
  return session.role === 'student' || session.role === 'parent'
})

function focusMain() {
  navOpen.value = false
  nextTick(function () { document.getElementById('main-content')?.focus() })
}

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
    <button class="skip-link" type="button" @click="focusMain">跳到主要内容</button>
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
      <main id="main-content" class="page" tabindex="-1">
        <slot />
      </main>
    </div>
    <BottomNav v-if="useBottom" />
  </div>
</template>

<style scoped>
/* 移动端抽屉浮在顶栏之上，遮罩覆盖内容区 */
.nav-backdrop { z-index: 65; }
.skip-link {
  position: fixed;
  top: 10px;
  left: 12px;
  z-index: 2000;
  padding: 10px 14px;
  border: 0;
  border-radius: 10px;
  background: var(--color-ink);
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  transform: translateY(-160%);
  transition: transform .16s var(--ease-out);
}
.skip-link:focus-visible { transform: none; outline: 2px solid var(--color-accent-300); outline-offset: 2px; }
.page:focus { outline: none; }
</style>
