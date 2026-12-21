import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { ChildProfile, Role, UserProfile } from '@/types'
import { isAuthRole, homeForRole, type AuthRole } from '@/data/accounts'

// 会话存储：本文件是单文件前端本地体验的登录态边界。
// authedRole 是唯一身份真相源，只在账号密码校验通过（signIn）后写入；
// role 由 authedRole 派生（未登录时仅作为展示默认值 'student'），任何调用方都无法单独切角色。
// 真实上线仍需由后端统一认证、服务端会话与权限控制接管；前端守卫只负责体验层的访问隔离。
export const AUTHED_STORAGE_KEY = 'mpe-authed-role'
export const PENDING_SETUP_STORAGE_KEY = 'mpe-pending-setup-role'
const DISPLAY_NAMES_KEY = 'mpe-display-names-v1'
const FONT_OPTIONS = ['base', 'lg', 'xl'] as const
const AUTH_ROLES: AuthRole[] = ['student', 'teacher', 'parent', 'admin']

const DEFAULT_USERS: Record<AuthRole, UserProfile> = {
  student: { name: '马小薯', role: '七年级 2 班', avatar: '马' },
  teacher: { name: '王老师', role: '七年级数学', avatar: '王' },
  parent: { name: '马妈妈', role: '马小薯（七年级 2 班）', avatar: '马' },
  admin: { name: '张校长', role: '系统管理员', avatar: '张' }
}

function safeSessionGet(key: string): string {
  try { return sessionStorage.getItem(key) || '' } catch (e) { return '' }
}
function safeSessionSet(key: string, value: string) {
  try { sessionStorage.setItem(key, value) } catch (e) { /* 隐私模式 / 配额不足时仅保留内存态 */ }
}
function safeSessionRemove(key: string) {
  try { sessionStorage.removeItem(key) } catch (e) { /* 忽略 */ }
}
function safeLocalGet(key: string): string {
  try { return localStorage.getItem(key) || '' } catch (e) { return '' }
}
function safeLocalSet(key: string, value: string) {
  try { localStorage.setItem(key, value) } catch (e) { /* 忽略 */ }
}

function readAuthedRole(): AuthRole | '' {
  const value = safeSessionGet(AUTHED_STORAGE_KEY)
  return isAuthRole(value) ? value : ''
}
function readPendingRole(): AuthRole | '' {
  const value = safeSessionGet(PENDING_SETUP_STORAGE_KEY)
  return isAuthRole(value) ? value : ''
}
// 初始化时若异常地同时存在两把会话键：登录态优先，并清掉陈旧的待设置键，避免状态叠加。
function initialPendingRole(authed: AuthRole | ''): AuthRole | '' {
  if (authed) {
    safeSessionRemove(PENDING_SETUP_STORAGE_KEY)
    return ''
  }
  return readPendingRole()
}

function normalizeDisplayNames(raw: unknown): Partial<Record<AuthRole, string>> {
  if (!raw || typeof raw !== 'object') return {}
  const out: Partial<Record<AuthRole, string>> = {}
  for (const role of AUTH_ROLES) {
    const value = (raw as Record<string, unknown>)[role]
    if (typeof value === 'string' && value.trim()) out[role] = value.trim().slice(0, 30)
  }
  return out
}
function readDisplayNames(): Partial<Record<AuthRole, string>> {
  try { return normalizeDisplayNames(JSON.parse(safeLocalGet(DISPLAY_NAMES_KEY) || '{}')) } catch (e) { return {} }
}
function persistDisplayNames(users: Record<string, UserProfile>) {
  const data: Record<string, string> = {}
  for (const role of AUTH_ROLES) {
    const value = users[role]?.name?.trim()
    if (value) data[role] = value
  }
  safeLocalSet(DISPLAY_NAMES_KEY, JSON.stringify(data))
}
function buildUsers(): Record<string, UserProfile> {
  const names = readDisplayNames()
  const result: Record<string, UserProfile> = {}
  for (const role of AUTH_ROLES) {
    const base = DEFAULT_USERS[role]
    const name = names[role] || base.name
    result[role] = { ...base, name, avatar: name.slice(0, 1) || base.avatar }
  }
  return result
}

export const useSession = defineStore('session', function () {
  // 只有通过登录页校验（或首次登录验证后的新密码设置）才写入 authedRole。
  // 内存 + sessionStorage（同一标签页刷新保留，关闭标签页即失效，不跨标签页共享）。
  const authedRole = ref<AuthRole | ''>(readAuthedRole())
  const pendingSetupRole = ref<AuthRole | ''>(initialPendingRole(authedRole.value))
  // 工作台角色永远由 authedRole 派生，结构上保证两者不会分叉；未登录时固定 'student' 仅作展示默认值。
  const role = computed<Role>(function () { return authedRole.value || 'student' })

  const collapsed = ref<boolean>(safeLocalGet('mpe-side') === 'c')
  const savedFont = safeLocalGet('mpe-font')
  const font = ref<string>((FONT_OPTIONS as readonly string[]).includes(savedFont) ? savedFont : 'base')
  const motionOff = ref<boolean>(
    safeLocalGet('mpe-motion') === 'off' ||
    (safeLocalGet('mpe-motion') === '' && typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  )

  const users = ref<Record<string, UserProfile>>(buildUsers())
  const isAuthed = computed(function () { return authedRole.value !== '' })
  const home = computed(function () { return authedRole.value ? homeForRole(authedRole.value) : '/login' })
  const user = computed(function () { return users.value[role.value] || users.value.student || DEFAULT_USERS.student })

  const children: ChildProfile[] = [
    { id: 'c1', name: '马小薯', klass: '七年级 2 班', studentNo: '20260702', school: '马铃薯中学', avatar: '薯' },
    { id: 'c2', name: '马小小', klass: '四年级 1 班', studentNo: '20290915', school: '马铃薯小学', avatar: '小' }
  ]
  const childId = ref<string>(safeLocalGet('mpe-child') || 'c1')
  const child = computed(function () {
    return children.find(function (c) { return c.id === childId.value }) || children[0]
  })

  const classes = ['七年级2班（班主任）', '七年级1班', '七年级3班']
  const klass = ref<string>(safeLocalGet('mpe-class') || classes[0])

  // 登录/账号设置成功后同步显示名称，持久化到本机并按角色隔离。
  function setDisplayName(forRole: Role, name: string) {
    if (!isAuthRole(forRole)) return
    const value = name.trim().slice(0, 30)
    if (!value) return
    const previous = users.value[forRole] || DEFAULT_USERS[forRole]
    users.value[forRole] = { ...previous, name: value, avatar: value.slice(0, 1) || previous.avatar }
    persistDisplayNames(users.value)
  }

  // 兼容旧调用方（例如 AppShell 历史 watcher 调用 session.setRole(r)）：
  // 身份只能由 signIn 授予，这里不再写任何状态、也不能绕过认证切角色。
  function setRole(next: Role) {
    void next
  }

  // 登录成功（账号密码校验通过，或首次设置新密码保存成功）：唯一写入 authedRole 的入口。
  // 已以其它角色登录时必须先 logout，否则拒绝本次写入（返回 false）。
  function signIn(next: Role): boolean {
    if (!isAuthRole(next)) return false
    if (authedRole.value && authedRole.value !== next) return false
    authedRole.value = next
    pendingSetupRole.value = ''
    safeSessionSet(AUTHED_STORAGE_KEY, next)
    safeSessionRemove(PENDING_SETUP_STORAGE_KEY)
    cleanupLegacyAuthKeys()
    return true
  }

  // 初始密码验证通过后、尚未设置新密码前：仅允许该角色进入首次登录设置页。
  // 待设置角色持久化到 sessionStorage，刷新不丢失；此时不得存在已登录角色。
  function beginFirstPasswordSetup(next: AuthRole): boolean {
    if (!isAuthRole(next)) return false
    if (authedRole.value) return false
    pendingSetupRole.value = next
    safeSessionSet(PENDING_SETUP_STORAGE_KEY, next)
    safeSessionRemove(AUTHED_STORAGE_KEY)
    cleanupLegacyAuthKeys()
    return true
  }

  // 清理旧版遗留认证键（不触碰当前有效的 mpe-authed-role / mpe-pending-setup-role 会话键）。
  function cleanupLegacyAuthKeys() {
    for (const key of ['mpe-auth', 'mpe-role', 'mpe-authed-role', 'mpe-pending-setup-role']) {
      try { localStorage.removeItem(key) } catch (e) { /* 忽略 */ }
    }
    for (const key of ['mpe-auth', 'mpe-role']) {
      try { sessionStorage.removeItem(key) } catch (e) { /* 忽略 */ }
    }
  }

  // 退出：清空登录态、待设置态与旧版遗留键，不写入任何认证内容。
  // store 不直接操作 router（避免循环依赖）；调用方必须随后导航到 /login。
  function logout() {
    authedRole.value = ''
    pendingSetupRole.value = ''
    safeSessionRemove(AUTHED_STORAGE_KEY)
    safeSessionRemove(PENDING_SETUP_STORAGE_KEY)
    cleanupLegacyAuthKeys()
  }

  function toggleCollapsed() {
    collapsed.value = !collapsed.value
    safeLocalSet('mpe-side', collapsed.value ? 'c' : '')
  }
  function setFont(f: string) {
    if (!(FONT_OPTIONS as readonly string[]).includes(f)) return
    font.value = f
    safeLocalSet('mpe-font', f)
    applyFont()
  }
  function setMotionOff(v: boolean) {
    motionOff.value = v
    safeLocalSet('mpe-motion', v ? 'off' : '')
    applyMotion()
  }
  function addChild(c: ChildProfile) {
    if (children.some(function (x) { return x.id === c.id })) return
    children.push(c)
    setChild(c.id)
  }
  function setChild(id: string) {
    childId.value = id
    safeLocalSet('mpe-child', id)
  }
  function setKlass(k: string) {
    klass.value = k
    safeLocalSet('mpe-class', k)
  }
  function applyFont() {
    if (typeof document === 'undefined') return
    const el = document.documentElement
    if (font.value === 'base') el.removeAttribute('data-font')
    else el.setAttribute('data-font', font.value)
  }
  function applyMotion() {
    if (typeof document === 'undefined') return
    document.documentElement.setAttribute('data-motion', motionOff.value ? 'off' : 'on')
  }
  function applyPreferences() {
    applyFont()
    applyMotion()
  }

  return {
    role, user, users, collapsed, font, motionOff, authedRole, pendingSetupRole, isAuthed, home,
    children, childId, child, classes, klass,
    setRole, signIn, beginFirstPasswordSetup, setDisplayName, logout, toggleCollapsed, setFont, setMotionOff, setChild, addChild, setKlass,
    applyFont, applyMotion, applyPreferences
  }
})
