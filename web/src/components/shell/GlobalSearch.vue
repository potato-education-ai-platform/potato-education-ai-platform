<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useSession } from '@/stores/session'
import { useUi } from '@/stores/ui'
import { BRAND } from '@/data/nav'
import { SCREENS, ROLE_LABEL } from '@/data/screens'
import Icon from '@/components/common/Icon.vue'

const session = useSession()
const ui = useUi()
const router = useRouter()
const open = ref(false)
const keyword = ref('')

// 建议面板：按角色给出 3 条快捷入口（演示）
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
  }).filter(Boolean) as any[]
})

function submit() {
  open.value = false
  ui.toast('搜索功能正在演示中，暂不返回真实结果。')
}
function go(path: string) {
  open.value = false
  keyword.value = ''
  router.push(path)
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') open.value = false
}

defineOptions({ name: 'common-shell-GlobalSearch' })
</script>

<template>
  <form class="search" @submit.prevent="submit">
    <Icon name="search" :size="16" />
    <input
      v-model="keyword"
      type="search"
      :placeholder="(BRAND[session.role] || BRAND.student).search"
      aria-label="搜索"
      @focus="open = true"
      @blur="open = false"
      @keydown="onKey"
    />
    <div v-if="open" class="search-suggest">
      <div class="ss-label">快捷入口（演示）</div>
      <a v-for="s in picks" :key="s.id" @mousedown.prevent="go(s.path)">
        <span>{{ s.title }}</span>
        <small>{{ ROLE_LABEL[s.role] }}</small>
      </a>
    </div>
  </form>
</template>
