<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useSession } from '@/stores/session'
import { useUi } from '@/stores/ui'
import Icon from '@/components/common/Icon.vue'
import GlobalSearch from './GlobalSearch.vue'
import UserMenu from './UserMenu.vue'

const emit = defineEmits<{ (e: 'toggle-nav'): void }>()
const session = useSession()
const ui = useUi()
const router = useRouter()
const childOpen = ref(false)
const childWrap = ref<HTMLElement | null>(null)
const childTrigger = ref<HTMLButtonElement | null>(null)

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
function onDocPointer(e: Event) {
  if (!childOpen.value) return
  const target = e.target as Node | null
  if (target && childWrap.value?.contains(target)) return
  childOpen.value = false
}
function onDocKey(e: KeyboardEvent) {
  if (e.key === 'Escape' && childOpen.value) { childOpen.value = false; childTrigger.value?.focus() }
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
      <button class="icon-btn menu-toggle" type="button" aria-label="打开导航菜单" @click="emit('toggle-nav')">
        <Icon name="menu" :size="20" />
      </button>

      <GlobalSearch />

      <div v-if="isParent" ref="childWrap" class="menu-wrap">
        <button ref="childTrigger" class="child-chip" type="button" :aria-expanded="childOpen" aria-haspopup="menu" aria-controls="child-menu" aria-label="切换孩子" @click="childOpen = !childOpen">
          <span class="avatar">{{ session.child.avatar }}</span>
          <span class="child-chip-name">{{ session.child.name }}<span class="child-sub"> · {{ session.child.klass }}</span></span>
          <Icon name="chev-d" :size="16" />
        </button>
        <div v-if="childOpen" id="child-menu" class="menu child-menu" role="menu" aria-label="切换孩子">
          <div class="menu-label">切换孩子</div>
          <button
            v-for="c in session.children"
            :key="c.id"
            type="button"
            role="menuitemradio"
            :aria-checked="c.id === session.childId"
            :class="{ 'is-active': c.id === session.childId }"
            @click="pickChild(c.id)"
          >
            <span class="avatar avatar-sm">{{ c.avatar }}</span>
            <span>{{ c.name }} · {{ c.klass }}</span>
          </button>
        </div>
      </div>

      <div class="top-actions row" style="margin-left: auto">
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
.child-chip-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.child-menu { max-width: calc(100vw - 24px); max-height: min(56vh, 420px); max-height: min(56dvh, 420px); overflow-y: auto; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; }
.child-menu button { align-items: flex-start; min-height: 44px; text-align: left; white-space: normal; line-height: 1.5; }
.child-menu button .avatar { flex-shrink: 0; }
@media (max-width: 360px) {
  .topbar-inner { padding: 0 10px !important; gap: 6px !important; }
  .top-actions { gap: 0; }
  .child-chip { padding: 0 8px; gap: 4px; }
}
</style>
