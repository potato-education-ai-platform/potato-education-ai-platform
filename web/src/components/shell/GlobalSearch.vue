<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useSession } from '@/stores/session'
import { useUi } from '@/stores/ui'
import { SCREENS, ROLE_LABEL } from '@/data/screens'
import Icon from '@/components/common/Icon.vue'

// 5.4：由「全局搜索」改称「页面跳转」，只检索当前端真实可跳转的页面；≤768 收成图标按钮，避免挤压家长端孩子切换器。
const session = useSession()
const ui = useUi()
const route = useRoute()
const router = useRouter()
const open = ref(false)
const mobileOpen = ref(false)
const isMobile = ref(false)
const keyword = ref('')
const activeIndex = ref(-1)
const inputRef = ref<HTMLInputElement | null>(null)
const formRef = ref<HTMLFormElement | null>(null)
const toggleRef = ref<HTMLButtonElement | null>(null)
const listId = 'global-search-listbox'
let mql: MediaQueryList | null = null

function isRoutable(path: string): boolean {
  try { return router.resolve(path).matched.length > 0 } catch (e) { return false }
}

// 当前端可跳转页面（路由表真实存在，避免选中占位或不存在的路径）
const allPages = computed(function () {
  return SCREENS.filter(function (screen) { return screen.role === session.role && isRoutable(screen.path) })
})

// 常用页面：按角色给出高频入口，输入关键词时在可跳转页面中检索。
const picks = computed(function () {
  const map: Record<string, string[]> = {
    student: ['student-courses', 'student-homework', 'student-ai-tutor'],
    teacher: ['teacher-homework', 'teacher-analytics', 'teacher-question-bank'],
    parent: ['parent-report', 'parent-message', 'parent-fees'],
    admin: ['admin-users', 'admin-courses', 'admin-finance']
  }
  const ids = map[session.role] || []
  return ids.map(function (id) {
    return allPages.value.find(function (s) { return s.id === id })
  }).filter(Boolean) as typeof SCREENS
})

const results = computed(function () {
  const query = keyword.value.trim().toLowerCase()
  if (!query) return picks.value
  return allPages.value.filter(function (screen) {
    const haystack = [screen.title, screen.subtitle || '', screen.path].join(' ').toLowerCase()
    return haystack.includes(query)
  }).slice(0, 8)
})
const activeId = computed(function () {
  if (activeIndex.value < 0 || !results.value[activeIndex.value]) return undefined
  return 'global-search-option-' + results.value[activeIndex.value].id
})
const resultLabel = computed(function () { return keyword.value.trim() ? '可跳转页面' : '常用页面' })

function openList() { open.value = true; if (activeIndex.value >= results.value.length) activeIndex.value = -1 }
function closeList() { open.value = false; activeIndex.value = -1; mobileOpen.value = false }
function onInput() { openList(); activeIndex.value = -1 }
function onFocus() { openList() }
function onFocusOut(event: FocusEvent) {
  const next = event.relatedTarget as Node | null
  if (next && (formRef.value?.contains(next) || toggleRef.value?.contains(next))) return
  closeList()
}
function focusToggle() { nextTick(function () { toggleRef.value?.focus() }) }
function toggleMobile() {
  if (mobileOpen.value) { closeList(); focusToggle(); return }
  mobileOpen.value = true
  open.value = true
  nextTick(function () { inputRef.value?.focus() })
}
function closeMobile() { closeList(); focusToggle() }
function pick(index: number, screen: typeof SCREENS[number]) {
  const wasMobile = mobileOpen.value
  closeList(); keyword.value = ''; activeIndex.value = -1
  router.push(screen.path)
  if (wasMobile && document.activeElement === document.body) focusToggle()
}
function submit() {
  const list = results.value
  if (list.length) {
    const target = list[activeIndex.value >= 0 ? activeIndex.value : 0]
    if (target) { pick(activeIndex.value >= 0 ? activeIndex.value : 0, target); return }
  }
  if (!keyword.value.trim()) { ui.toast('请输入要跳转的页面名称，例如「课程」「作业」或「个人中心」。'); return }
  open.value = true
  ui.toast('没有找到与「' + keyword.value.trim() + '」相关的页面，试试更短的关键词。')
}
function onKey(e: KeyboardEvent) {
  const list = results.value
  if (e.key === 'Escape') {
    e.preventDefault()
    if (mobileOpen.value) { closeMobile(); return }
    if (open.value) closeList(); else keyword.value = ''
    return
  }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (!open.value) openList()
    if (!list.length) return
    e.preventDefault()
    const direction = e.key === 'ArrowDown' ? 1 : -1
    activeIndex.value = activeIndex.value < 0 ? (direction > 0 ? 0 : list.length - 1) : (activeIndex.value + direction + list.length) % list.length
    nextTick(function () { document.getElementById('global-search-option-' + list[activeIndex.value]?.id)?.scrollIntoView({ block: 'nearest' }) })
  }
}
function clearSearch() { keyword.value = ''; activeIndex.value = -1; inputRef.value?.focus(); openList() }

function onDocPointer(e: Event) {
  if (!open.value) return
  const target = e.target as Node | null
  if (!target) return
  if (formRef.value?.contains(target) || toggleRef.value?.contains(target)) return
  closeList()
}
function refreshViewport() {
  const mobile = !!mql && mql.matches
  if (isMobile.value && !mobile && mobileOpen.value) { mobileOpen.value = false; open.value = false }
  isMobile.value = mobile
}
watch(function () { return route.fullPath }, function () { closeList() })
onMounted(function () {
  mql = window.matchMedia('(max-width: 768px)')
  refreshViewport()
  if (mql.addEventListener) mql.addEventListener('change', refreshViewport)
  else if (mql.addListener) mql.addListener(refreshViewport)
  document.addEventListener('pointerdown', onDocPointer, true)
})
onBeforeUnmount(function () {
  if (mql) {
    if (mql.removeEventListener) mql.removeEventListener('change', refreshViewport)
    else if (mql.removeListener) mql.removeListener(refreshViewport)
  }
  document.removeEventListener('pointerdown', onDocPointer, true)
})

defineOptions({ name: 'common-shell-GlobalSearch' })
</script>

<template>
  <button
    ref="toggleRef"
    class="icon-btn search-toggle"
    type="button"
    aria-label="打开页面跳转"
    :aria-expanded="mobileOpen"
    aria-controls="global-search-form"
    @mousedown.prevent
    @click="toggleMobile"
  >
    <Icon name="search" :size="20" aria-hidden="true" />
  </button>

  <form
    id="global-search-form"
    ref="formRef"
    class="search"
    :class="{ 'is-mobile-open': mobileOpen }"
    role="search"
    @submit.prevent="submit"
    @focusout="onFocusOut"
  >
    <Icon name="search" :size="16" aria-hidden="true" />
    <input
      ref="inputRef"
      v-model="keyword"
      type="search"
      placeholder="页面跳转：输入页面名称…"
      aria-label="页面跳转：搜索当前端可跳转的页面"
      role="combobox"
      aria-autocomplete="list"
      :aria-expanded="open"
      :aria-controls="listId"
      :aria-activedescendant="activeId"
      autocomplete="off"
      spellcheck="false"
      @focus="onFocus"
      @input="onInput"
      @keydown="onKey"
    />
    <button v-if="keyword" class="search-clear" type="button" aria-label="清空输入" @mousedown.prevent @click="clearSearch">
      <Icon name="x" :size="14" aria-hidden="true" />
    </button>
    <button v-if="isMobile && mobileOpen" class="search-close" type="button" aria-label="关闭页面跳转" @mousedown.prevent @click="closeMobile">
      <span>取消</span>
    </button>
    <div v-show="open" class="search-suggest">
      <div class="ss-label">{{ resultLabel }}<span v-if="keyword.trim()" class="ss-count"> · {{ results.length }} 项</span></div>
      <div v-if="results.length" :id="listId" role="listbox" :aria-label="resultLabel">
        <a
          v-for="(item, i) in results"
          :id="'global-search-option-' + item.id"
          :key="item.id"
          :href="'#' + item.path"
          role="option"
          :aria-selected="i === activeIndex"
          :class="{ 'is-active': i === activeIndex }"
          @mousedown.prevent
          @click.prevent="pick(i, item)"
          @mouseenter="activeIndex = i"
        >
          <span class="ss-main"><b>{{ item.title }}</b><small>{{ item.subtitle || item.path }}</small></span>
          <small>{{ ROLE_LABEL[item.role] || '' }}</small>
        </a>
      </div>
      <p v-else class="search-suggest-empty" role="status">没有找到可跳转的页面，试试「课程」「作业」或「个人中心」。</p>
    </div>
  </form>
</template>

<style scoped>
.search-toggle { display: none; }
.search-clear {
  display: inline-grid; place-items: center; width: 32px; height: 32px; flex-shrink: 0;
  border: 0; border-radius: 50%; background: transparent; color: var(--color-muted); cursor: pointer;
}
.search-close {
  display: inline-grid; place-items: center; flex-shrink: 0; min-height: 36px; padding: 0 10px;
  border: 0; border-radius: 8px; background: transparent; color: var(--color-primary);
  font-size: 13px; font-weight: 600; cursor: pointer; white-space: nowrap;
}
.search-close:hover { background: var(--color-surface-3); }
.search-clear:hover { background: var(--color-line); color: var(--color-ink); }
.search-clear:focus-visible, .search-close:focus-visible, .search-toggle:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 2px; }
.ss-count { color: var(--color-faint); font-weight: 500; }
.search-suggest a { align-items: center; }
.search-suggest a.is-active { background: var(--color-surface-3); color: var(--color-primary); }
.ss-main { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.ss-main b { font-size: 14px; font-weight: 600; line-height: 1.4; }
.ss-main small { font-size: 12px; line-height: 1.5; color: var(--color-faint); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 340px; }
.search-suggest a > small { flex-shrink: 0; font-size: 12px; }
.search-suggest-empty { margin: 0; padding: 12px 8px; font-size: 12px; line-height: 1.7; color: var(--color-muted); }
@media (max-width: 768px) {
  .search-toggle { display: inline-grid; }
  .search { display: none; }
  .search.is-mobile-open {
    display: flex;
    position: fixed;
    left: 12px; right: 12px; top: 10px;
    z-index: 70;
    height: 44px; max-width: none; margin: 0; padding: 0 6px 0 14px;
    background: var(--color-surface);
    border: 1px solid var(--color-primary);
    box-shadow: var(--shadow-2);
  }
  .search.is-mobile-open .search-suggest {
    top: calc(100% + 8px);
    max-height: min(60vh, 420px);
    max-height: min(60dvh, 420px);
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .search.is-mobile-open .ss-main small { max-width: 180px; }
  .search-clear { width: 40px; height: 40px; }
  .search-close { min-height: 40px; padding: 0 8px; }
}
@media (max-width: 480px) { .ss-main small { max-width: 210px; } }
</style>
