<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useSession } from '@/stores/session'
import { useUi } from '@/stores/ui'
import { BRAND } from '@/data/nav'
import { SCREENS, ROLE_LABEL } from '@/data/screens'
import Icon from '@/components/common/Icon.vue'

const session = useSession()
const ui = useUi()
const route = useRoute()
const router = useRouter()
const open = ref(false)
const keyword = ref('')
const activeIndex = ref(-1)
const inputRef = ref<HTMLInputElement | null>(null)
const formRef = ref<HTMLFormElement | null>(null)
const listId = 'global-search-listbox'

// 快捷入口：按角色给出常用页面；输入关键词时在当前端已登记页面中检索。
const picks = computed(function () {
  const map: Record<string, string[]> = {
    student: ['student-courses', 'student-homework', 'student-ai-tutor'],
    teacher: ['teacher-homework', 'teacher-analytics', 'teacher-question-bank'],
    parent: ['parent-report', 'parent-message', 'parent-fees'],
    admin: ['admin-users', 'admin-courses', 'admin-finance']
  }
  const ids = map[session.role] || []
  return ids.map(function (id) {
    return SCREENS.find(function (s) { return s.id === id })
  }).filter(Boolean) as typeof SCREENS
})

const results = computed(function () {
  const query = keyword.value.trim().toLowerCase()
  if (!query) return picks.value
  return SCREENS.filter(function (screen) {
    if (screen.role !== session.role) return false
    const haystack = [screen.title, screen.subtitle || '', screen.path].join(' ').toLowerCase()
    return haystack.includes(query)
  }).slice(0, 8)
})
const activeId = computed(function () {
  if (activeIndex.value < 0 || !results.value[activeIndex.value]) return undefined
  return 'global-search-option-' + results.value[activeIndex.value].id
})
const resultLabel = computed(function () { return keyword.value.trim() ? '搜索结果' : '快捷入口' })

function openList() { open.value = true; if (activeIndex.value >= results.value.length) activeIndex.value = -1 }
function closeList() { open.value = false; activeIndex.value = -1 }
function onInput() { openList(); activeIndex.value = -1 }
function onFocus() { openList() }
function onFocusOut(event: FocusEvent) {
  const next = event.relatedTarget as Node | null
  if (next && formRef.value?.contains(next)) return
  closeList()
}
function pick(index: number, screen: typeof SCREENS[number]) {
  closeList(); keyword.value = ''; activeIndex.value = -1
  router.push(screen.path)
}
function submit() {
  const list = results.value
  if (list.length) {
    const target = list[activeIndex.value >= 0 ? activeIndex.value : 0]
    if (target) { pick(activeIndex.value >= 0 ? activeIndex.value : 0, target); return }
  }
  if (!keyword.value.trim()) { ui.toast('请输入课程、作业、考试或页面名称。') ; return }
  open.value = true
  ui.toast('没有找到与「' + keyword.value.trim() + '」相关的内容，试试更短的关键词。')
}
function onKey(e: KeyboardEvent) {
  const list = results.value
  if (e.key === 'Escape') {
    e.preventDefault(); if (open.value) closeList(); else keyword.value = ''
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
watch(function () { return route.fullPath }, function () { closeList() })

defineOptions({ name: 'common-shell-GlobalSearch' })
</script>

<template>
  <form ref="formRef" class="search" role="search" @submit.prevent="submit" @focusout="onFocusOut">
    <Icon name="search" :size="16" aria-hidden="true" />
    <input
      ref="inputRef"
      v-model="keyword"
      type="search"
      :placeholder="(BRAND[session.role] || BRAND.student).search"
      aria-label="搜索当前端的课程、作业和页面"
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
    <button v-if="keyword" class="search-clear" type="button" aria-label="清空搜索关键词" @click="clearSearch">
      <Icon name="x" :size="14" />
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
      <p v-else class="search-suggest-empty" role="status">没有找到相关内容，试试「课程」「作业」或「个人中心」。</p>
    </div>
  </form>
</template>

<style scoped>
.search-clear {
  display: inline-grid; place-items: center; width: 28px; height: 28px; flex-shrink: 0;
  border: 0; border-radius: 50%; background: transparent; color: var(--color-muted); cursor: pointer;
}
.search-clear:hover { background: var(--color-line); color: var(--color-ink); }
.search-clear:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 2px; }
.ss-count { color: var(--color-faint); font-weight: 500; }
.search-suggest a { align-items: center; }
.search-suggest a.is-active { background: var(--color-surface-3); color: var(--color-primary); }
.ss-main { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.ss-main b { font-size: 14px; font-weight: 600; line-height: 1.4; }
.ss-main small { font-size: 12px; line-height: 1.5; color: var(--color-faint); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 340px; }
.search-suggest a > small { flex-shrink: 0; font-size: 12px; }
.search-suggest-empty { margin: 0; padding: 12px 8px; font-size: 12px; line-height: 1.7; color: var(--color-muted); }
@media (max-width: 480px) { .ss-main small { max-width: 210px; } }
</style>
