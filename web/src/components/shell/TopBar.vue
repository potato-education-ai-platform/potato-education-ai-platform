<script setup lang="ts">
import { computed, ref } from 'vue'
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
</style>
