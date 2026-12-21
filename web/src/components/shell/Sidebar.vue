<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useSession } from '@/stores/session'
import { useUi } from '@/stores/ui'
import { BRAND, navOf } from '@/data/nav'
import { homeForRole } from '@/data/accounts'
import Icon from '@/components/common/Icon.vue'
import BrandMark from '@/components/art/BrandMark.vue'

const emit = defineEmits<{ (e: 'close'): void }>()
const route = useRoute()
const router = useRouter()
const session = useSession()
const ui = useUi()

const brand = computed(function () { return BRAND[session.role] || BRAND.student })
const items = computed(function () { return navOf(session.role) })

const GROUPS: Record<string, { label: string; keys: string[] }[]> = {
  student: [
    { label: '学习空间', keys: ['student-home', 'student-courses', 'student-classroom', 'student-live'] },
    { label: '任务与成长', keys: ['student-homework', 'student-practice', 'student-ai-tutor', 'student-growth', 'student-portfolio'] },
    { label: '校园与工具', keys: ['student-community', 'student-explore', 'student-tools', 'student-schedule', 'student-message'] },
    { label: '我的', keys: ['student-profile'] }
  ],
  teacher: [
    { label: '教学', keys: ['teacher-home', 'teacher-lessons', 'teacher-homework', 'teacher-live'] },
    { label: '班级与学情', keys: ['teacher-class', 'teacher-analytics', 'teacher-question-bank'] },
    { label: '协作与 AI', keys: ['teacher-community', 'teacher-message', 'teacher-ai'] },
    { label: '我的', keys: ['teacher-profile'] }
  ],
  parent: [
    { label: '孩子近况', keys: ['parent-home', 'parent-report', 'parent-schedule', 'parent-portfolio'] },
    { label: '沟通与守护', keys: ['parent-message', 'parent-health', 'parent-safety', 'parent-education'] },
    { label: '服务', keys: ['parent-fees', 'parent-ai', 'parent-child'] },
    { label: '我的', keys: ['parent-profile'] }
  ],
  admin: [
    { label: '总览', keys: ['admin-dashboard', 'admin-ai'] },
    { label: '教务管理', keys: ['admin-users', 'admin-teachers', 'admin-class', 'admin-courses'] },
    { label: '治理与设置', keys: ['admin-review', 'admin-finance', 'admin-settings'] }
  ]
}

const groups = computed(function () {
  const all = items.value as any[]
  const defs = GROUPS[session.role] || []
  const used = new Set<string>()
  const list: { label: string; items: any[] }[] = []
  for (const def of defs) {
    const groupItems = def.keys.map(function (k) { return all.find(function (it) { return it.key === k }) }).filter(Boolean)
    groupItems.forEach(function (it: any) { used.add(it.key) })
    if (groupItems.length) list.push({ label: def.label, items: groupItems })
  }
  const rest = all.filter(function (it) { return !used.has(it.key) })
  if (rest.length) list.push({ label: '更多', items: rest })
  return list
})

function isActive(item: any) {
  return !!item.route && (route.path === item.route || route.path.indexOf(item.route + '/') === 0)
}
function goHome() {
  emit('close')
  router.push(homeForRole(session.role))
}
function go(item: any) {
  if (item.todo) {
    ui.toast('「' + item.label + '」正在准备中，请先体验其他功能。', 'warn')
    return
  }
  emit('close')
  router.push(item.route)
}
function onKey(e: KeyboardEvent) {
  if (e.key !== 'Escape') return
  if (!document.querySelector('.app.is-nav-open')) return
  e.preventDefault()
  emit('close')
  const toggle = document.querySelector<HTMLElement>('.topbar .menu-toggle')
  if (toggle) toggle.focus()
}
onMounted(function () { document.addEventListener('keydown', onKey) })
onBeforeUnmount(function () { document.removeEventListener('keydown', onKey) })

defineOptions({ name: 'common-shell-Sidebar' })
</script>

<template>
  <aside class="sidebar" aria-label="主导航">
    <div class="brand">
      <a class="brand-home" href="#/" :aria-label="'马铃薯教育 · ' + brand.sub + ' · 返回工作台首页'" @click.prevent="goHome">
        <BrandMark :size="40" />
        <span class="brand-text">
          <strong>马铃薯教育</strong>
          <small>{{ brand.sub }}</small>
        </span>
      </a>
      <button class="side-close" type="button" aria-label="关闭导航" @click="emit('close')">
        <Icon name="x" :size="18" />
      </button>
    </div>

    <nav class="side-nav">
      <div v-for="group in groups" :key="group.label" class="side-group">
        <div class="side-group-label">{{ group.label }}</div>
        <a
          v-for="item in group.items"
          :key="item.key"
          :href="'#' + item.route"
          class="nav-item"
          :class="{ 'is-active': isActive(item), 'is-todo': item.todo }"
          :aria-current="isActive(item) ? 'page' : undefined"
          :title="session.collapsed ? item.label : undefined"
          @click.prevent="go(item)"
        >
          <Icon :name="item.icon" :size="18" />
          <span class="nav-label">{{ item.label }}</span>
          <span v-if="item.todo" class="todo-flag">待设计</span>
        </a>
      </div>
    </nav>

    <div class="side-foot">
      <button class="side-collapse" type="button" :aria-label="session.collapsed ? '展开导航' : '收起导航'" @click="session.toggleCollapsed()">
        <Icon :name="session.collapsed ? 'chev-r' : 'chev-l'" :size="16" />
        <span>{{ session.collapsed ? '展开导航' : '收起导航' }}</span>
      </button>
    </div>
  </aside>
</template>

<style scoped>
/* 字号只用 12 / 14 两档，间距取 8 的倍数（4px 仅用于 2px 文字行距一类的微调）。
   跨 .app 状态（收起 / 移动抽屉）的选择器统一放 main.css 的「侧栏状态」段：
   Vue scoped CSS 会错误编译带全局前缀的后代选择器，本文件不再使用该写法。 */
.sidebar {
  position: sticky; top: 0;
  height: 100vh; height: 100dvh;
  display: flex; flex-direction: column;
  overflow: hidden;
  color: var(--color-side-text);
  background: linear-gradient(180deg, var(--color-side) 0%, var(--color-side-2) 100%);
  border-right: 1px solid rgba(255, 255, 255, .055);
  box-shadow: 12px 0 40px -32px rgba(2, 6, 23, .55);
  z-index: 30;
}
.sidebar::before {
  content: "";
  position: absolute; inset: 0; z-index: 0; pointer-events: none;
  background:
    radial-gradient(260px 200px at 10% 0%, color-mix(in srgb, var(--color-accent) 12%, transparent), transparent 72%),
    radial-gradient(280px 320px at 100% 100%, color-mix(in srgb, var(--color-primary) 24%, transparent), transparent 74%);
}
.sidebar::after { content: none; display: none; }
.brand {
  position: relative; z-index: 1;
  display: flex; align-items: center; gap: 8px;
  padding: 16px; margin: 0;
  border-bottom: 1px solid rgba(255, 255, 255, .065);
  color: #fff; white-space: nowrap; text-decoration: none;
}
.brand::after { display: none; }
.brand-home { display: flex; align-items: center; gap: 8px; flex: 1; min-width: 0; color: #fff; text-decoration: none; border-radius: 10px; }
.brand-home:focus-visible, .side-close:focus-visible { outline: 2px solid var(--color-accent-300, #F8CB63); outline-offset: 2px; }
.brand-text { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.brand-text strong { font-size: 14px; font-weight: 700; line-height: 1.3; letter-spacing: .02em; color: rgba(255, 255, 255, .96); }
.brand-text small { display: block; font-size: 12px; font-weight: 400; line-height: 1.35; letter-spacing: .04em; color: rgba(255, 255, 255, .5); }
.side-close {
  display: none; align-items: center; justify-content: center;
  width: 36px; height: 36px; margin-left: auto; flex-shrink: 0;
  border: 0; border-radius: 8px; background: rgba(255, 255, 255, .07);
  color: rgba(255, 255, 255, .72); cursor: pointer;
}
.side-close:hover { background: rgba(255, 255, 255, .12); color: #fff; }
.side-nav {
  position: relative; z-index: 1;
  flex: 1; min-height: 0; overflow-y: auto;
  display: flex; flex-direction: column; gap: 0;
  padding: 8px 12px 16px;
  scrollbar-width: thin; scrollbar-color: rgba(255, 255, 255, .16) transparent;
}
.side-nav::-webkit-scrollbar { width: 4px; }
.side-nav::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, .14); border-radius: 999px; }
.side-group + .side-group { margin-top: 4px; }
.side-group-label {
  padding: 16px 12px 8px;
  color: rgba(255, 255, 255, .38);
  font-size: 12px; line-height: 1.4; font-weight: 600; letter-spacing: .08em; white-space: nowrap;
}
.side-group:first-child .side-group-label { padding-top: 8px; }
.nav-item {
  position: relative;
  display: flex; align-items: center; gap: 8px;
  min-height: 40px; padding: 8px 12px; margin: 0;
  border-radius: 8px; color: rgba(255, 255, 255, .68);
  font-size: 14px; font-weight: 500; line-height: 1.4; letter-spacing: 0;
  white-space: nowrap; text-decoration: none; cursor: pointer;
  background: transparent; box-shadow: none;
  transition: background .16s var(--ease-out), color .16s var(--ease-out);
}
.nav-item .ico { opacity: .68; transition: opacity .16s, color .16s; }
.nav-item:hover { background: rgba(255, 255, 255, .065); color: #fff; transform: none; }
.nav-item:hover .ico { opacity: .94; }
.nav-item.is-active {
  background: linear-gradient(100deg, color-mix(in srgb, var(--color-primary) 58%, transparent) 0%, color-mix(in srgb, var(--color-primary) 18%, transparent) 100%);
  color: #fff; font-weight: 600;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .08);
}
.nav-item.is-active::before {
  content: "";
  position: absolute; left: 0; top: 8px; bottom: 8px; width: 3px;
  border-radius: 0 3px 3px 0; background: var(--color-accent);
  box-shadow: 0 0 10px color-mix(in srgb, var(--color-accent) 45%, transparent);
}
.nav-item.is-active .ico { opacity: 1; color: #fff; }
.nav-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.nav-item.is-todo { color: rgba(255, 255, 255, .46); }
.nav-item .todo-flag {
  margin-left: auto; padding: 0 8px; border-radius: 4px;
  border: 1px solid rgba(255, 255, 255, .18); font-size: 12px; line-height: 1.5; color: rgba(255, 255, 255, .5);
}
.side-foot {
  position: relative; z-index: 1;
  padding: 12px; border-top: 1px solid rgba(255, 255, 255, .065);
}
.side-collapse {
  width: 100%; height: 40px; display: flex; align-items: center; gap: 8px;
  padding: 0 12px; border: 0; border-radius: 8px; background: transparent;
  color: rgba(255, 255, 255, .5); font-size: 12px; cursor: pointer;
  transition: background .16s, color .16s;
}
.side-collapse:hover { background: rgba(255, 255, 255, .06); color: rgba(255, 255, 255, .88); }
.side-collapse .ico { opacity: .72; }

@media (max-width: 1024px) {
  .sidebar { position: fixed; left: 0; top: 0; bottom: 0; width: min(280px, 84vw); height: 100vh; height: 100dvh; z-index: 70; padding-bottom: env(safe-area-inset-bottom, 0px); }
  .brand { padding-top: max(16px, env(safe-area-inset-top, 0px)); }
  .side-close { display: inline-flex; width: 40px; height: 40px; }
  .nav-item { min-height: 44px; }
  .side-collapse { display: none; }
}
</style>
