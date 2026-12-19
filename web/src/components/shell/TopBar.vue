<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useSession } from '@/stores/session'
import { useUi } from '@/stores/ui'
import Icon from '@/components/common/Icon.vue'
import GlobalSearch from './GlobalSearch.vue'
import UserMenu from './UserMenu.vue'
import DemoPanel from '@/components/common/DemoPanel.vue'

const emit = defineEmits<{ (e: 'toggle-nav'): void }>()
const session = useSession()
const ui = useUi()
const router = useRouter()
const childOpen = ref(false)
const demoOpen = ref(false)
const demoWrap = ref<HTMLElement | null>(null)

const isParent = computed(function () { return session.role === 'parent' })
const MESSAGE_ROUTE: Record<string, string> = {
  student: '/student/messages',
  teacher: '/teacher/messages',
  parent: '/parent/messages',
  admin: '/admin/dashboard'
}

function pickChild(id: string) {
  session.setChild(id)
  childOpen.value = false
  ui.toast('已切换为「' + session.child.name + '」的数据')
}
function openMessages() {
  childOpen.value = false
  router.push(MESSAGE_ROUTE[session.role] || '/')
}

// 演示控制台（漏斗）：点组件外部或按 Esc 收起；先收起它再开用户菜单，保证同一时刻只展开一个面板
function onDocPointer(e: Event) {
  if (!demoOpen.value) return
  const el = demoWrap.value
  if (el && e.target instanceof Node && el.contains(e.target)) return
  demoOpen.value = false
}
function onDocKey(e: KeyboardEvent) {
  if (e.key === 'Escape' && demoOpen.value) demoOpen.value = false
}
onMounted(function () {
  document.addEventListener('pointerdown', onDocPointer, true)
  document.addEventListener('keydown', onDocKey)
})
onBeforeUnmount(function () {
  document.removeEventListener('pointerdown', onDocPointer, true)
  document.removeEventListener('keydown', onDocKey)
})

defineOptions({ name: 'common-shell-TopBar' })
</script>

<template>
  <header class="topbar">
    <div class="topbar-inner">
      <button class="icon-btn menu-toggle" type="button" aria-label="打开导航" @click="emit('toggle-nav')">
        <Icon name="menu" :size="20" />
      </button>

      <GlobalSearch />

      <div v-if="isParent" class="menu-wrap">
        <button class="child-chip" type="button" :aria-expanded="childOpen" :aria-haspopup="'menu'" aria-label="切换孩子" @click="childOpen = !childOpen">
          <span class="avatar">{{ session.child.avatar }}</span>
          <span>{{ session.child.name }}<span class="child-sub"> · {{ session.child.klass }}</span></span>
          <Icon name="chev-d" :size="16" />
        </button>
        <div v-if="childOpen" class="menu" role="menu">
          <div class="menu-label">切换孩子</div>
          <button
            v-for="c in session.children"
            :key="c.id"
            type="button"
            role="menuitem"
            :class="{ 'is-active': c.id === session.childId }"
            @click="pickChild(c.id)"
          >
            <span class="avatar avatar-sm">{{ c.avatar }}</span>
            <span>{{ c.name }} · {{ c.klass }}</span>
          </button>
        </div>
      </div>

      <div class="top-actions row" style="margin-left: auto">
        <!-- 演示控制台入口：全站状态（默认/空/错误/加载/AI 降级/已缴清/锁定）与故障注入开关 -->
        <div ref="demoWrap" class="menu-wrap demo-wrap">
          <button
            class="icon-btn"
            type="button"
            aria-label="演示控制台"
            :aria-expanded="demoOpen"
            @click="demoOpen = !demoOpen"
          >
            <Icon name="filter" :size="20" />
          </button>
          <DemoPanel v-if="demoOpen" />
        </div>
        <button class="icon-btn" type="button" aria-label="消息通知" @click="openMessages">
          <Icon name="bell" :size="20" />
          <span class="dot" aria-hidden="true" />
        </button>
        <UserMenu />
      </div>
    </div>
  </header>
</template>

<style scoped>
.top-actions { gap: 4px; }
/* 窄屏：演示控制台面板相对顶栏铺开，避免 right:0 定位到左侧越出视口 */
@media (max-width: 768px) {
  .demo-wrap :deep(.demo-panel) {
    position: fixed;
    top: 60px;
    left: 8px;
    right: 8px;
    width: auto;
    max-height: calc(100dvh - 72px);
    overflow-y: auto;
  }
}
</style>
