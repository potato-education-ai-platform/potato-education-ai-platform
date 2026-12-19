<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useSession } from '@/stores/session'
import { useUi } from '@/stores/ui'
import type { AuthRole } from '@/data/accounts'
import Icon from '@/components/common/Icon.vue'
import { THEMES, applyTheme, currentTheme } from '@/composables/useTheme'

const session = useSession()
const ui = useUi()
const router = useRouter()
const open = ref(false)
const theme = ref(currentTheme())
const wrap = ref<HTMLElement | null>(null)

const profileRoute = computed(function () {
  const map: Record<string, string> = {
    student: '/student/profile',
    teacher: '/teacher/profile',
    parent: '/parent/profile',
    admin: '/admin/settings'
  }
  return map[session.role] || '/'
})

function pickTheme(key: string) { theme.value = key; applyTheme(key) }
function onDocPointer(e: Event) {
  if (!open.value) return
  const el = wrap.value
  if (el && e.target instanceof Node && el.contains(e.target)) return
  open.value = false
}
function onDocKey(e: KeyboardEvent) {
  if (e.key === 'Escape' && open.value) open.value = false
}
onMounted(function () {
  document.addEventListener('pointerdown', onDocPointer, true)
  document.addEventListener('keydown', onDocKey)
})
onBeforeUnmount(function () {
  document.removeEventListener('pointerdown', onDocPointer, true)
  document.removeEventListener('keydown', onDocKey)
})

const fonts = [
  { key: 'base', label: '标准' },
  { key: 'lg', label: '大' },
  { key: 'xl', label: '特大' }
]

const roleOptions: { key: AuthRole; label: string; icon: string }[] = [
  { key: 'student', label: '学生端', icon: 'graduation' },
  { key: 'teacher', label: '教师端', icon: 'presentation' },
  { key: 'parent', label: '家长端', icon: 'heart' },
  { key: 'admin', label: '管理后台', icon: 'shield-check' }
]
function toggle() { open.value = !open.value }
function close() { open.value = false }
function info() { close(); router.push(profileRoute.value) }
function accountSettings() { close(); router.push({ path: '/account-setup', query: { role: session.role, from: 'account' } }) }
// 切换账号：先结束当前会话，再进入目标端的登录页；不在已登录会话里直接改角色，避免被当成鉴权绕过。
function switchAccount(item: { key: AuthRole; label: string; icon: string }) {
  close()
  session.logout()
  router.push({ path: '/login', query: { role: item.key } })
}
// 退出当前身份：回到登录页，可重新选择四端入口（不涉及真实鉴权）
function logout() { close(); session.logout(); router.push('/login') }
function motion(e: Event) {
  const checked = (e.target as HTMLInputElement).checked
  session.setMotionOff(checked)
  if (checked) ui.toast('已减少动效')
}

defineOptions({ name: 'common-shell-UserMenu' })
</script>

<template>
  <div ref="wrap" class="menu-wrap">
    <button class="user" type="button" :aria-expanded="open" aria-haspopup="menu" @click="toggle">
      <span class="avatar avatar-sm avatar-dark">{{ session.user.avatar }}</span>
      <span class="user-text">
        <b>{{ session.user.name }}</b>
        <small>{{ session.user.role }}</small>
      </span>
      <Icon name="chev-d" :size="16" />
    </button>

    <div v-if="open" class="menu" role="menu">
      <button type="button" role="menuitem" @click="info">
        <Icon name="user" :size="16" />个人中心
      </button>
      <button type="button" role="menuitem" @click="accountSettings">
        <Icon name="shield-check" :size="16" />账号设置
      </button>

      <div class="menu-sep" />
      <div class="menu-label">切换账号</div>
      <div class="role-switch" role="group" aria-label="切换到其它账号登录">
        <button
          v-for="r in roleOptions"
          :key="r.key"
          type="button"
          :aria-label="'切换到' + r.label + '登录'"
          @click="switchAccount(r)"
        >
          <Icon :name="r.icon" :size="16" />{{ r.label }}
        </button>
      </div>

      <div class="menu-sep" />
      <div class="menu-label">主题风格</div>
      <div class="theme-row">
        <button
          v-for="t in THEMES"
          :key="t.key"
          class="theme-dot"
          type="button"
          :class="{ 'is-active': theme === t.key }"
          :style="{ background: t.dot }"
          :aria-label="'切换到' + t.label + '主题'"
          :aria-pressed="theme === t.key"
          @click="pickTheme(t.key)"
        />
      </div>
      <div class="menu-sep" />
      <div class="menu-label">界面字号</div>
      <div class="seg seg-sm" style="margin: 4px 12px 8px">
        <button
          v-for="f in fonts"
          :key="f.key"
          type="button"
          :class="{ 'is-active': session.font === f.key }"
          @click="session.setFont(f.key)"
        >
          {{ f.label }}
        </button>
      </div>

      <label class="row" style="padding: 8px 12px; gap: 12px; cursor: pointer">
        <span class="toggle">
          <input type="checkbox" :checked="session.motionOff" @change="motion" />
          <i />
        </span>
        <span>减少动效</span>
      </label>

      <div class="menu-sep" />
      <button type="button" role="menuitem" @click="logout">
        <Icon name="logout" :size="16" />退出登录
      </button>
    </div>
  </div>
</template>

<style scoped>
.menu-label { white-space: nowrap; }
.role-switch {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  padding: 8px 12px 8px;
}
.role-switch button {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 8px;
  border: 1px solid var(--color-line);
  border-radius: 8px;
  background: var(--color-surface-2);
  color: var(--color-ink-2);
  font-size: 12px;
  font-weight: 600;
  line-height: 1.4;
  text-align: left;
  cursor: pointer;
}
.role-switch button:hover { border-color: var(--color-primary-200); background: var(--color-primary-50); color: var(--color-primary-700); }
.role-switch button.is-active { border-color: var(--color-primary-300); background: var(--color-primary-50); color: var(--color-primary-700); }
.role-switch button:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 2px; }
</style>
