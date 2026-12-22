<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useSession } from '@/stores/session'
import { useUi } from '@/stores/ui'
import type { AuthRole } from '@/data/accounts'
import Icon from '@/components/common/Icon.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import { THEMES, applyTheme, currentTheme } from '@/composables/useTheme'
import { appLogout } from '@/api/auth'
import '@/styles/mobile-menu.css'

const session = useSession()
const ui = useUi()
const route = useRoute()
const router = useRouter()

const open = ref(false)
const isMobile = ref(false)
const confirmLogout = ref(false)
const loggingOut = ref(false)
const trigger = ref<HTMLButtonElement | null>(null)
const panel = ref<HTMLElement | null>(null)
const closeBtn = ref<HTMLButtonElement | null>(null)
const panelPos = ref({ top: 64, right: 16 })
const theme = ref(currentTheme())
let mql: MediaQueryList | null = null
let lastFocus: HTMLElement | null = null
let grabStartY: number | null = null

const ROLE_LABELS: Record<AuthRole, string> = { student: '学生端', teacher: '教师端', parent: '家长端', admin: '管理后台' }
const profileRoute = computed(function () {
  const map: Record<string, string> = { student: '/student/profile', teacher: '/teacher/profile', parent: '/parent/profile', admin: '/admin/settings' }
  return map[session.role] || '/'
})
const roleLabel = computed(function () { return ROLE_LABELS[session.role as AuthRole] || '工作台' })

const fonts = [
  { key: 'base', label: '标准' },
  { key: 'lg', label: '大' },
  { key: 'xl', label: '特大' }
]
const currentFontLabel = computed(function () { return (fonts.find(function (f) { return f.key === session.font }) || fonts[0]).label })
const currentThemeLabel = computed(function () { return (THEMES.find(function (t) { return t.key === theme.value }) || THEMES[0]).label })

function refreshViewport() {
  isMobile.value = !!mql && mql.matches
}
function updatePanelPos() {
  const el = trigger.value
  if (!el || typeof window === 'undefined') return
  const rect = el.getBoundingClientRect()
  panelPos.value = { top: Math.max(12, Math.round(rect.bottom + 10)), right: Math.max(12, Math.round(window.innerWidth - rect.right)) }
}
function lockBackground(lock: boolean) {
  if (typeof document === 'undefined') return
  if (lock && isMobile.value) document.documentElement.classList.add('mpe-user-menu-open')
  else document.documentElement.classList.remove('mpe-user-menu-open')
}

function openMenu() {
  if (open.value) return
  lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  theme.value = currentTheme()
  confirmLogout.value = false
  open.value = true
}
function closeMenu(restoreFocus = true) {
  if (!open.value) return
  open.value = false
  confirmLogout.value = false
  lockBackground(false)
  if (restoreFocus) {
    nextTick(function () {
      if (lastFocus && document.contains(lastFocus)) lastFocus.focus()
      else trigger.value?.focus()
    })
  }
}
function toggle() { if (open.value) closeMenu(); else openMenu() }

watch(open, async function (value) {
  if (value) {
    updatePanelPos()
    lockBackground(true)
    await nextTick()
    closeBtn.value?.focus()
  } else {
    lockBackground(false)
  }
})
watch([open, isMobile], function () { lockBackground(open.value) })
watch(function () { return route.fullPath }, function () { if (open.value) closeMenu(false) })

function onDocKey(e: KeyboardEvent) {
  if (!open.value) return
  if (e.key === 'Escape') {
    e.preventDefault(); e.stopPropagation()
    if (loggingOut.value) return
    if (confirmLogout.value) cancelLogout(); else closeMenu()
    return
  }
  if (e.key !== 'Tab') return
  const root = panel.value
  if (!root) return
  const nodes = Array.from(root.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter(function (el) { return el.getClientRects().length > 0 && !el.hasAttribute('hidden') && el.tabIndex !== -1 })
  if (!nodes.length) { e.preventDefault(); root.focus(); return }
  const first = nodes[0]; const last = nodes[nodes.length - 1]
  const active = document.activeElement
  if (e.shiftKey && (active === first || !root.contains(active))) { e.preventDefault(); last.focus() }
  else if (!e.shiftKey && (active === last || !root.contains(active))) { e.preventDefault(); first.focus() }
}
function onOutsidePointer(e: Event) {
  if (!open.value || isMobile.value) return
  const target = e.target as Node | null
  if (!target) return
  if (panel.value?.contains(target) || trigger.value?.contains(target)) return
  closeMenu()
}
function onResize() {
  refreshViewport()
  if (open.value && !isMobile.value) updatePanelPos()
}

function onGrabStart(e: PointerEvent) {
  if (!isMobile.value) return
  grabStartY = e.clientY
  try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId) } catch (err) { /* ignore */ }
}
function onGrabEnd(e: PointerEvent) {
  if (grabStartY === null) return
  const delta = e.clientY - grabStartY
  grabStartY = null
  if (delta > 84) closeMenu()
}

function pickTheme(key: string) { theme.value = key; applyTheme(key) }
function setFont(key: string) { session.setFont(key) }
function motion(e: Event) {
  const checked = (e.target as HTMLInputElement).checked
  session.setMotionOff(checked)
  ui.toast(checked ? '已减少动效' : '已恢复完整动效')
}

function goProfile() { closeMenu(false); router.push(profileRoute.value) }
function goAccountSettings() { closeMenu(false); router.push({ path: '/account-setup', query: { role: session.role, from: 'account' } }) }
function requestLogout() { confirmLogout.value = true; nextTick(function () { const el = panel.value?.querySelector<HTMLButtonElement>('.um-confirm-cancel'); el?.focus() }) }
function cancelLogout() { confirmLogout.value = false; nextTick(function () { closeBtn.value?.focus() }) }
// 登出统一走 core-auth 的 appLogout()：先等待 provider.logout()（正式模式调后端），再清理本地会话。
async function performLogout() {
  if (loggingOut.value) return
  loggingOut.value = true
  try {
    await appLogout()
  } catch (e) {
    // appLogout 内部已兜底清理本地会话；这里仅保证界面不卡在确认态
  } finally {
    loggingOut.value = false
    open.value = false; confirmLogout.value = false; lockBackground(false)
    router.replace({ path: '/login', query: { loggedOut: '1' } })
  }
}

onMounted(function () {
  mql = window.matchMedia('(max-width: 768px)')
  refreshViewport()
  if (mql.addEventListener) mql.addEventListener('change', refreshViewport)
  else if (mql.addListener) mql.addListener(refreshViewport)
  document.addEventListener('keydown', onDocKey, true)
  document.addEventListener('pointerdown', onOutsidePointer, true)
  window.addEventListener('resize', onResize)
})
onBeforeUnmount(function () {
  if (mql) {
    if (mql.removeEventListener) mql.removeEventListener('change', refreshViewport)
    else if (mql.removeListener) mql.removeListener(refreshViewport)
  }
  document.removeEventListener('keydown', onDocKey, true)
  document.removeEventListener('pointerdown', onOutsidePointer, true)
  window.removeEventListener('resize', onResize)
  lockBackground(false)
})

defineOptions({ name: 'common-shell-UserMenu' })
</script>

<template>
  <div class="menu-wrap">
    <button
      ref="trigger"
      class="user"
      type="button"
      :aria-expanded="open"
      aria-haspopup="dialog"
      aria-controls="user-menu-panel"
      title="账号菜单"
      @click="toggle"
    >
      <UserAvatar :role="session.role as AuthRole" :name="session.user.name" size="sm" dark />
      <span class="user-text">
        <b>{{ session.user.name }}</b>
        <small>{{ session.user.role }}</small>
      </span>
      <Icon class="user-chev" name="chev-d" :size="16" />
    </button>

    <Teleport to="body">
      <div v-if="open" class="um-layer" :class="{ 'is-mobile': isMobile }">
        <div class="um-backdrop" aria-hidden="true" @click="closeMenu()" />
        <section
          id="user-menu-panel"
          ref="panel"
          class="user-menu-panel"
          :class="{ 'is-sheet': isMobile }"
          role="dialog"
          aria-modal="true"
          aria-labelledby="user-menu-title"
          tabindex="-1"
          :style="!isMobile ? { top: panelPos.top + 'px', right: panelPos.right + 'px' } : undefined"
        >
          <header class="um-head" :class="{ 'um-grab-area': isMobile }" @pointerdown="onGrabStart" @pointerup="onGrabEnd" @pointercancel="onGrabEnd">
            <span v-if="isMobile" class="um-grabber" aria-hidden="true" />
            <h2 id="user-menu-title" class="um-title">账号与设置</h2>
            <button ref="closeBtn" class="um-close" type="button" aria-label="关闭账号菜单" @click="closeMenu()">
              <Icon name="x" :size="18" />
            </button>
          </header>

          <template v-if="!confirmLogout">
            <div class="um-scroll">
              <div class="um-account-card">
                <UserAvatar :role="session.role as AuthRole" :name="session.user.name" size="md" dark />
                <div class="um-account-copy">
                  <strong>{{ session.user.name }}</strong>
                  <span>{{ roleLabel }} · {{ session.user.role }}</span>
                </div>
                <span class="um-online">已登录</span>
              </div>

              <nav class="um-nav" aria-label="账号入口">
                <button class="um-item" type="button" @click="goProfile">
                  <span class="um-item-icon"><Icon name="user" :size="18" /></span>
                  <span class="um-item-copy"><b>个人中心</b><small>查看资料、学习与成长记录</small></span>
                  <Icon name="chev-r" :size="16" />
                </button>
                <button class="um-item" type="button" @click="goAccountSettings">
                  <span class="um-item-icon"><Icon name="shield-check" :size="18" /></span>
                  <span class="um-item-copy"><b>账号设置</b><small>修改登录账号、显示名称与密码</small></span>
                  <Icon name="chev-r" :size="16" />
                </button>
              </nav>

              <div class="um-divider" aria-hidden="true" />

              <section class="um-section" aria-labelledby="um-theme-label">
                <div class="um-section-head">
                  <h3 id="um-theme-label">主题风格</h3>
                  <small>{{ currentThemeLabel }}</small>
                </div>
                <div class="theme-row um-theme-row" role="group" aria-label="主题风格">
                  <button
                    v-for="t in THEMES"
                    :key="t.key"
                    class="theme-dot"
                    type="button"
                    :class="{ 'is-active': theme === t.key }"
                    :style="{ background: t.dot }"
                    :aria-label="t.label + '主题'"
                    :aria-pressed="theme === t.key"
                    :title="t.label"
                    @click="pickTheme(t.key)"
                  />
                </div>
              </section>

              <section class="um-section" aria-labelledby="um-font-label">
                <div class="um-section-head">
                  <h3 id="um-font-label">界面字号</h3>
                  <small>全站文字同步缩放 · 当前{{ currentFontLabel }}</small>
                </div>
                <div class="seg seg-sm um-seg" role="group" aria-label="界面字号">
                  <button
                    v-for="f in fonts"
                    :key="f.key"
                    type="button"
                    :class="{ 'is-active': session.font === f.key }"
                    :aria-pressed="session.font === f.key"
                    @click="setFont(f.key)"
                  >
                    {{ f.label }}
                  </button>
                </div>
              </section>

              <label class="um-toggle-row">
                <span class="um-item-icon"><Icon name="sparkles" :size="18" /></span>
                <span class="um-item-copy"><b>减少动效</b><small>关闭入场与悬停位移动画</small></span>
                <span class="toggle">
                  <input type="checkbox" :checked="session.motionOff" aria-label="减少动效" @change="motion" />
                  <i />
                </span>
              </label>

              <div class="um-divider" aria-hidden="true" />

              <section class="um-switch-info" aria-labelledby="um-switch-label">
                <div class="um-switch-title"><Icon name="shield-check" :size="16" /><h3 id="um-switch-label">切换账号</h3></div>
                <p>为保护账号安全，切换账号前必须先退出当前登录，再重新选择所属端并输入账号和密码，不能在已登录状态直接切换身份。</p>
                <button class="btn btn-sm um-switch-btn" type="button" @click="requestLogout">
                  <Icon name="logout" :size="16" />退出当前账号并重新登录
                </button>
              </section>
            </div>

            <footer class="um-foot">
              <button class="btn um-logout-btn" type="button" @click="requestLogout">
                <Icon name="logout" :size="16" />退出登录
              </button>
            </footer>
          </template>

          <div v-else class="um-confirm" role="alertdialog" aria-modal="true" aria-labelledby="um-confirm-title" aria-describedby="um-confirm-desc">
            <div class="um-confirm-visual" aria-hidden="true"><Icon name="logout" :size="26" /></div>
            <h3 id="um-confirm-title">退出当前账号？</h3>
            <p id="um-confirm-desc">为了保障账号安全，切换账号前必须先退出当前登录。退出后需要重新选择所属端并输入账号和密码，才能再次进入工作台。</p>
            <div class="um-confirm-points">
              <span><Icon name="shield-check" :size="15" />当前登录状态会被清除</span>
              <span><Icon name="lock" :size="15" />需要重新输入密码验证身份</span>
            </div>
            <div class="um-confirm-actions">
              <button class="btn um-confirm-cancel" type="button" :disabled="loggingOut" @click="cancelLogout">取消</button>
              <button class="btn btn-primary um-confirm-ok" type="button" :disabled="loggingOut" :aria-busy="loggingOut" @click="performLogout"><Icon name="logout" :size="16" aria-hidden="true" />{{ loggingOut ? '退出中…' : '退出并重新登录' }}</button>
            </div>
          </div>
        </section>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.user { min-height: 40px; border-radius: 999px; }
.user-chev { flex-shrink: 0; color: var(--color-muted); transition: transform .18s var(--ease-out); }
.user[aria-expanded="true"] { background: var(--color-surface-3); }
.user[aria-expanded="true"] .user-chev { transform: rotate(180deg); }
.user:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 2px; }
@media (max-width: 768px) {
  .user { padding: 4px; gap: 2px; }
  .user-chev { display: none; }
}
@media (prefers-reduced-motion: reduce) { .user-chev { transition: none; } }
</style>
