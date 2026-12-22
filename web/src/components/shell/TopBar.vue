<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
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
const childMenu = ref<HTMLElement | null>(null)

const isParent = computed(function () { return session.role === 'parent' })
// M0-2：child 可为空；待确认孩子单独分组且不可切换
const child = computed(function () { return session.child })
const confirmedChildren = computed(function () { return session.children || [] })
const pendingChildren = computed(function () { return session.pendingChildren || [] })
const childAriaLabel = computed(function () {
  if (child.value) return '切换孩子，当前：' + child.value.name + (child.value.klass ? ' · ' + child.value.klass : '')
  return '选择孩子，当前未绑定孩子'
})
const MESSAGE_ROUTE: Record<string, string> = {
  student: '/student/messages',
  teacher: '/teacher/messages',
  parent: '/parent/messages',
  admin: '/admin/dashboard'
}

function openChildMenu() {
  childOpen.value = true
  nextTick(function () {
    const first = childMenu.value?.querySelector<HTMLButtonElement>('button:not([disabled])')
    if (first) first.focus()
  })
}
function closeChildMenu(restoreFocus = false) {
  if (!childOpen.value) return
  childOpen.value = false
  if (restoreFocus) childTrigger.value?.focus()
}
function pickChild(id: string) {
  const target = confirmedChildren.value.find(function (c) { return c.id === id })
  if (!target) return
  if (!session.setChild(id)) return
  childOpen.value = false
  ui.toast('已切换为「' + target.name + '」的数据')
}
function goChildManage() {
  childOpen.value = false
  router.push('/parent/children')
}
function openMessages() {
  childOpen.value = false
  router.push(MESSAGE_ROUTE[session.role] || '/')
}
function onMenuKey(e: KeyboardEvent) {
  if (e.key === 'Escape') { e.preventDefault(); closeChildMenu(true); return }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return
  const nodes = Array.from(childMenu.value?.querySelectorAll<HTMLButtonElement>('button:not([disabled])') || [])
  if (!nodes.length) return
  e.preventDefault()
  const current = nodes.indexOf(document.activeElement as HTMLButtonElement)
  let next = 0
  if (e.key === 'End') next = nodes.length - 1
  else if (e.key === 'ArrowDown') next = current < 0 ? 0 : (current + 1) % nodes.length
  else if (e.key === 'ArrowUp') next = current < 0 ? nodes.length - 1 : (current - 1 + nodes.length) % nodes.length
  nodes[next].focus()
}
function onDocPointer(e: Event) {
  if (!childOpen.value) return
  const target = e.target as Node | null
  if (target && childWrap.value?.contains(target)) return
  childOpen.value = false
}
function onDocKey(e: KeyboardEvent) {
  if (e.key === 'Escape' && childOpen.value) closeChildMenu(true)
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
        <Icon name="menu" :size="20" aria-hidden="true" />
      </button>

      <GlobalSearch />

      <div v-if="isParent" ref="childWrap" class="menu-wrap child-wrap">
        <button
          ref="childTrigger"
          class="child-chip"
          :class="{ 'is-empty': !child }"
          type="button"
          :aria-expanded="childOpen"
          aria-haspopup="menu"
          aria-controls="child-menu"
          title="切换孩子"
          @click="childOpen = !childOpen"
          @keydown.down.prevent="openChildMenu"
        >
          <template v-if="child">
            <span class="avatar" aria-hidden="true">{{ child.avatar }}</span>
            <span class="child-chip-name">{{ child.name }}<span class="child-sub"> · {{ child.klass }}</span></span>
          </template>
          <template v-else>
            <span class="avatar child-empty-avatar" aria-hidden="true"><Icon name="user" :size="14" /></span>
            <span class="child-chip-name">未绑定孩子</span>
          </template>
          <Icon name="chev-d" :size="16" aria-hidden="true" />
        </button>
        <div
          v-if="childOpen"
          id="child-menu"
          ref="childMenu"
          class="menu child-menu"
          role="menu"
          aria-label="选择孩子"
          @keydown="onMenuKey"
        >
          <div class="menu-label">已确认孩子</div>
          <template v-if="confirmedChildren.length">
            <button
              v-for="c in confirmedChildren"
              :key="c.id"
              type="button"
              role="menuitemradio"
              :aria-checked="c.id === session.childId"
              :class="{ 'is-active': c.id === session.childId }"
              @click="pickChild(c.id)"
            >
              <span class="avatar avatar-sm" aria-hidden="true">{{ c.avatar }}</span>
              <span class="child-opt-text"><span>{{ c.name }}</span><small>{{ c.klass }}</small></span>
              <Icon v-if="c.id === session.childId" name="check" :size="16" aria-hidden="true" />
            </button>
          </template>
          <p v-else class="child-menu-empty">还没有已确认的孩子。绑定后需等待学校确认，确认前不会切换当前查看的数据。</p>

          <template v-if="pendingChildren.length">
            <div class="menu-sep" role="separator"></div>
            <div class="menu-label">待学校确认</div>
            <button
              v-for="c in pendingChildren"
              :key="c.id"
              type="button"
              class="is-pending"
              role="menuitem"
              disabled
              aria-disabled="true"
              :title="'「' + c.name + '」待学校确认，暂不可切换'"
            >
              <span class="avatar avatar-sm" aria-hidden="true">{{ c.avatar }}</span>
              <span class="child-opt-text"><span>{{ c.name }}</span><small>{{ c.klass }}</small></span>
              <span class="pending-flag">待学校确认</span>
            </button>
          </template>

          <div class="menu-sep" role="separator"></div>
          <button type="button" role="menuitem" class="child-manage" @click="goChildManage">
            <Icon name="users" :size="16" aria-hidden="true" />
            <span>管理 / 绑定孩子</span>
          </button>
        </div>
      </div>

      <div class="top-actions row" style="margin-left: auto">
        <button class="icon-btn" type="button" aria-label="消息通知" @click="openMessages">
          <Icon name="bell" :size="20" aria-hidden="true" />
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
.child-chip.is-empty { color: var(--color-ink-2); }
.child-empty-avatar { display: inline-grid; place-items: center; background: var(--color-surface-3); color: var(--color-muted); }
.child-menu { max-width: calc(100vw - 24px); max-height: min(56vh, 420px); max-height: min(56dvh, 420px); overflow-y: auto; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; }
.child-menu button { align-items: flex-start; min-height: 44px; text-align: left; white-space: normal; line-height: 1.5; }
.child-menu button .avatar { flex-shrink: 0; margin-top: 2px; }
.child-menu button .ico { margin-top: 2px; flex-shrink: 0; }
.child-opt-text { display: flex; flex-direction: column; flex: 1; min-width: 0; gap: 0; }
.child-opt-text span { font-weight: 600; color: var(--color-ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.child-opt-text small { font-size: 12px; color: var(--color-muted); line-height: 1.5; white-space: normal; }
.child-menu-empty { margin: 0; padding: 4px 12px 8px; font-size: 12px; line-height: 1.7; color: var(--color-muted); white-space: normal; }
.child-menu button.is-pending { cursor: not-allowed; }
.child-menu button.is-pending:hover { background: transparent; }
.child-menu button.is-pending .child-opt-text span { color: var(--color-ink-2); font-weight: 500; }
.pending-flag { flex-shrink: 0; align-self: center; padding: 2px 8px; border-radius: 999px; border: 1px dashed var(--color-line-2); background: var(--color-surface-2); font-size: 12px; line-height: 1.5; color: var(--color-muted); white-space: nowrap; }
.child-manage { color: var(--color-primary) !important; font-weight: 600; }
@media (max-width: 768px) {
  .child-chip { min-height: 44px; }
  .child-opt-text small { font-size: 12px; }
}
@media (max-width: 360px) {
  .topbar-inner { padding: 0 10px !important; gap: 6px !important; }
  .top-actions { gap: 0; }
  .child-chip { padding: 0 8px; gap: 4px; }
}
</style>
