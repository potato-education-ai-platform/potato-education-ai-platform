import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { ChildProfile, Role, UserProfile } from '@/types'
import { AUTH_ROLES, isAuthRole, homeForRole, type AuthRole } from '@/data/accounts'

// 会话存储：本文件是前端登录态边界。
// authedRole 是唯一身份真相源，只在账号密码校验通过 / 服务端会话确认后写入；
// role 由 authedRole 派生（未登录时仅作为展示默认值 'student'），任何调用方都无法单独切角色。
// 真实上线仍需由后端统一认证、服务端会话与权限控制接管；前端守卫只负责体验层的访问隔离。
export const AUTHED_STORAGE_KEY = 'mpe-authed-role'
export const PENDING_SETUP_STORAGE_KEY = 'mpe-pending-setup-role'
export const AUTH_ACCOUNT_STORAGE_KEY = 'mpe-auth-account'
export const SESSION_HINT_STORAGE_KEY = 'mpe-auth-hint'
export const CHILD_STORAGE_KEY = 'mpe-child'
export const PENDING_CHILDREN_KEY = 'mpe-pending-children-v1'
const DISPLAY_NAMES_KEY = 'mpe-display-names-v1'
const FONT_OPTIONS = ['base', 'lg', 'xl'] as const

export interface PendingChild extends ChildProfile {
  status: 'pending'
  source?: 'bind'
  createdAt?: string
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
function safeLocalRemove(key: string) {
  try { localStorage.removeItem(key) } catch (e) { /* 忽略 */ }
}

function readAuthedRole(): AuthRole | '' {
  const value = safeSessionGet(AUTHED_STORAGE_KEY)
  return isAuthRole(value) ? value : ''
}
function readPendingRole(): AuthRole | '' {
  const value = safeSessionGet(PENDING_SETUP_STORAGE_KEY)
  return isAuthRole(value) ? value : ''
}
// 登录账号只保存在 sessionStorage（仅用于账号设置页预填），不写 localStorage。
function readAccount(): string {
  return safeSessionGet(AUTH_ACCOUNT_STORAGE_KEY).trim()
}
// 非敏感“已有服务端会话”布尔提示（localStorage，'1' 表示有），用于启动时决定是否请求 /v1/auth/me。
function readSessionHint(): boolean {
  return safeLocalGet(SESSION_HINT_STORAGE_KEY) === '1'
}
// 初始化时若异常地同时存在两把会话键：登录态优先，并清掉陈旧的待设置键，避免状态叠加。
function initialPendingRole(authed: AuthRole | ''): AuthRole | '' {
  if (authed) {
    safeSessionRemove(PENDING_SETUP_STORAGE_KEY)
    return ''
  }
  return readPendingRole()
}

// 本地体验模式的内置默认资料：正式构建中 __DEMO_MODE__ 为 false，整段被编译期消除，不会打进产物。
function defaultUsers(): Record<AuthRole, UserProfile> {
  if (__DEMO_MODE__) {
    return {
      student: { name: '马小薯', role: '七年级 2 班', avatar: '马' },
      teacher: { name: '王老师', role: '七年级数学', avatar: '王' },
      parent: { name: '马妈妈', role: '马小薯（七年级 2 班）', avatar: '马' },
      admin: { name: '张校长', role: '系统管理员', avatar: '张' }
    }
  }
  return {
    student: { name: '同学', role: '学生', avatar: '同' },
    teacher: { name: '老师', role: '教师', avatar: '师' },
    parent: { name: '家长', role: '家长', avatar: '家' },
    admin: { name: '管理员', role: '系统管理员', avatar: '管' }
  }
}

function defaultChildren(): ChildProfile[] {
  if (__DEMO_MODE__) {
    return [
      { id: 'c1', name: '马小薯', klass: '七年级 2 班', studentNo: '20260702', school: '马铃薯中学', avatar: '薯' },
      { id: 'c2', name: '马小小', klass: '四年级 1 班', studentNo: '20290915', school: '马铃薯小学', avatar: '小' }
    ]
  }
  return []
}

function defaultClasses(): string[] {
  if (__DEMO_MODE__) return ['七年级2班（班主任）', '七年级1班', '七年级3班']
  return []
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
  const defaults = defaultUsers()
  const result: Record<string, UserProfile> = {}
  for (const role of AUTH_ROLES) {
    const base = defaults[role]
    const name = names[role] || base.name
    result[role] = { ...base, name, avatar: name.slice(0, 1) || base.avatar }
  }
  return result
}

// M0-2：启动时校验 mpe-child。
// - 缺失：默认选第一个已确认孩子（并写入 localStorage），没有已确认孩子则为空；
// - 存在但无效：移除该键并置空（不回退到其他孩子，由 UI 显示空态并允许手动选择）；
// - 存在且有效：沿用。
function initChildSelection(list: ChildProfile[]): string {
  const stored = safeLocalGet(CHILD_STORAGE_KEY)
  if (!stored) {
    const first = list.length ? list[0].id : ''
    if (first) safeLocalSet(CHILD_STORAGE_KEY, first)
    return first
  }
  if (list.some(function (c) { return c.id === stored })) return stored
  safeLocalRemove(CHILD_STORAGE_KEY)
  return ''
}

function normalizePendingChild(raw: unknown): PendingChild | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (r.status !== 'pending') return null
  const fields = ['id', 'name', 'klass', 'studentNo', 'school', 'avatar'] as const
  for (const f of fields) {
    if (typeof r[f] !== 'string' || !(r[f] as string).trim()) return null
  }
  const out: PendingChild = {
    id: (r.id as string).trim(),
    name: (r.name as string).trim(),
    klass: (r.klass as string).trim(),
    studentNo: (r.studentNo as string).trim(),
    school: (r.school as string).trim(),
    avatar: (r.avatar as string).trim(),
    status: 'pending'
  }
  if (typeof r.source === 'string') out.source = 'bind'
  if (typeof r.createdAt === 'string') out.createdAt = r.createdAt
  return out
}

function readPendingChildren(confirmed: ChildProfile[]): PendingChild[] {
  let raw = ''
  try { raw = localStorage.getItem(PENDING_CHILDREN_KEY) || '' } catch (e) { return [] }
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const confirmedIds = new Set(confirmed.map(function (c) { return c.id }))
    const seen = new Set<string>()
    const out: PendingChild[] = []
    for (const item of parsed) {
      const c = normalizePendingChild(item)
      if (!c) continue
      if (confirmedIds.has(c.id) || seen.has(c.id)) continue
      seen.add(c.id)
      out.push(c)
    }
    return out
  } catch (e) {
    return []
  }
}

function persistPendingChildren(list: PendingChild[]): void {
  try { localStorage.setItem(PENDING_CHILDREN_KEY, JSON.stringify(list)) } catch (e) { /* 忽略 */ }
}

export const useSession = defineStore('session', function () {
  // 本地体验模式：从 sessionStorage 恢复登录态；正式模式：启动时必须先由 /v1/auth/me 确认，再 hydrateAuth。
  const initialAuthed: AuthRole | '' = __DEMO_MODE__ ? readAuthedRole() : ''
  const authedRole = ref<AuthRole | ''>(initialAuthed)
  const pendingSetupRole = ref<AuthRole | ''>(__DEMO_MODE__ ? initialPendingRole(initialAuthed) : '')
  const account = ref<string>(readAccount())
  const hasSessionHint = ref<boolean>(readSessionHint())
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
  const user = computed(function () {
    const fallback = defaultUsers().student
    return users.value[role.value] || users.value.student || fallback
  })

  // 已确认孩子（响应式）；正式环境应由后端下发，本地体验模式提供 c1/c2。
  const children = ref<ChildProfile[]>(defaultChildren())
  const childId = ref<string>(initChildSelection(children.value))
  const child = computed<ChildProfile | null>(function () {
    return children.value.find(function (c) { return c.id === childId.value }) || null
  })
  const pendingChildren = ref<PendingChild[]>(readPendingChildren(children.value))

  const classes = ref<string[]>(defaultClasses())
  const klass = ref<string>(safeLocalGet('mpe-class') || classes.value[0] || '')
  const classIds = ref<Record<string, string>>({})

  // 登录/账号设置成功后同步显示名称，持久化到本机并按角色隔离。
  function setDisplayName(forRole: Role, name: string) {
    if (!isAuthRole(forRole)) return
    const value = name.trim().slice(0, 30)
    if (!value) return
    const previous = users.value[forRole] || defaultUsers()[forRole]
    users.value[forRole] = { ...previous, name: value, avatar: value.slice(0, 1) || previous.avatar }
    persistDisplayNames(users.value)
  }

  // 兼容旧调用方：身份只能由 signIn / hydrateAuth 授予，这里不再写任何状态、也不能绕过认证切角色。
  function setRole(next: Role) {
    void next
  }

  // 登录成功（账号密码校验通过，或首次设置新密码保存成功）：唯一写入 authedRole 的入口。
  // 已以其它角色登录时必须先 logout，否则拒绝本次写入（返回 false）。
  function signIn(next: Role, accountValue?: string): boolean {
    if (!isAuthRole(next)) return false
    if (authedRole.value && authedRole.value !== next) return false
    authedRole.value = next
    pendingSetupRole.value = ''
    safeSessionSet(AUTHED_STORAGE_KEY, next)
    safeSessionRemove(PENDING_SETUP_STORAGE_KEY)
    cleanupLegacyAuthKeys()
    if (typeof accountValue === 'string' && accountValue.trim()) setAccount(accountValue)
    markSessionHint()
    return true
  }

  // 服务端会话确认后写入登录态（正式模式启动引导 / 认证接口回调使用）。
  function hydrateAuth(next: Role, name?: string, accountValue?: string): boolean {
    if (!isAuthRole(next)) return false
    authedRole.value = next
    pendingSetupRole.value = ''
    safeSessionSet(AUTHED_STORAGE_KEY, next)
    safeSessionRemove(PENDING_SETUP_STORAGE_KEY)
    cleanupLegacyAuthKeys()
    if (typeof name === 'string' && name.trim()) setDisplayName(next, name)
    if (typeof accountValue === 'string' && accountValue.trim()) setAccount(accountValue)
    markSessionHint()
    return true
  }

  // 初始密码验证通过后、尚未设置新密码前：仅允许该角色进入首次登录设置页。
  // 待设置角色持久化到 sessionStorage，刷新不丢失；此时不得存在已登录角色。
  function beginFirstPasswordSetup(next: AuthRole, accountValue?: string): boolean {
    if (!isAuthRole(next)) return false
    if (authedRole.value) return false
    pendingSetupRole.value = next
    safeSessionSet(PENDING_SETUP_STORAGE_KEY, next)
    safeSessionRemove(AUTHED_STORAGE_KEY)
    cleanupLegacyAuthKeys()
    if (typeof accountValue === 'string' && accountValue.trim()) setAccount(accountValue)
    markSessionHint()
    return true
  }

  // 记录当前登录账号（trim；空值清除存储）；仅用于预填，不是身份凭据。
  function setAccount(value: string) {
    const next = typeof value === 'string' ? value.trim() : ''
    if (!next) {
      account.value = ''
      safeSessionRemove(AUTH_ACCOUNT_STORAGE_KEY)
      return
    }
    account.value = next
    safeSessionSet(AUTH_ACCOUNT_STORAGE_KEY, next)
  }

  function markSessionHint() {
    hasSessionHint.value = true
    safeLocalSet(SESSION_HINT_STORAGE_KEY, '1')
  }

  function clearSessionHint() {
    hasSessionHint.value = false
    safeLocalRemove(SESSION_HINT_STORAGE_KEY)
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

  // 退出：同步清空登录态、待设置态与旧版遗留键（不操作 router / 网络）。
  function logout() {
    authedRole.value = ''
    pendingSetupRole.value = ''
    account.value = ''
    safeSessionRemove(AUTHED_STORAGE_KEY)
    safeSessionRemove(PENDING_SETUP_STORAGE_KEY)
    safeSessionRemove(AUTH_ACCOUNT_STORAGE_KEY)
    clearSessionHint()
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

  // M0-2：确认前的孩子只能进入待确认列表，绝不切换当前孩子。
  function addPendingChild(c: ChildProfile): boolean {
    if (!c || typeof c !== 'object') return false
    const fields = ['id', 'name', 'klass', 'studentNo', 'school', 'avatar'] as const
    for (const f of fields) {
      if (typeof (c as any)[f] !== 'string' || !(c as any)[f].trim()) return false
    }
    const id = c.id.trim()
    if (children.value.some(function (x) { return x.id === id })) return false
    if (pendingChildren.value.some(function (x) { return x.id === id })) return false
    const extra = c as Partial<PendingChild>
    const entry: PendingChild = {
      id: id,
      name: c.name.trim(),
      klass: c.klass.trim(),
      studentNo: c.studentNo.trim(),
      school: c.school.trim(),
      avatar: c.avatar.trim(),
      status: 'pending',
      source: 'bind',
      createdAt: typeof extra.createdAt === 'string' && extra.createdAt ? extra.createdAt : new Date().toISOString()
    }
    pendingChildren.value.push(entry)
    persistPendingChildren(pendingChildren.value)
    return true
  }

  function removePendingChild(id: string): boolean {
    if (typeof id !== 'string' || !id) return false
    const index = pendingChildren.value.findIndex(function (c) { return c.id === id })
    if (index < 0) return false
    pendingChildren.value.splice(index, 1)
    persistPendingChildren(pendingChildren.value)
    return true
  }

  // 仅已确认孩子可切换；无效 / 待确认 id 一律忽略并返回 false。
  function setChild(id: string): boolean {
    if (typeof id !== 'string' || !id) return false
    if (!children.value.some(function (c) { return c.id === id })) return false
    childId.value = id
    safeLocalSet(CHILD_STORAGE_KEY, id)
    return true
  }

  // 兼容旧调用：旧 addChild 语义已废弃，统一转为加入待确认列表且不切换当前孩子。
  function addChild(c: ChildProfile): boolean {
    return addPendingChild(c)
  }

  function setKlass(k: string) {
    klass.value = k
    safeLocalSet('mpe-class', k)
  }

  /**
   * 正式模式登录/刷新后，从 /v1/bff/me/context 下发当前用户自己的班级或孩子，
   * 修复生产构建里 session.classes/children 一直为空的问题。
   */
  function hydrateContext(forRole: AuthRole, context: any): void {
    if (!context || typeof context !== 'object') return
    if (forRole === 'parent' && context.parent && Array.isArray(context.parent.children)) {
      const valid = context.parent.children.filter(function (c: any) {
        return c && ['id', 'name', 'klass', 'studentNo', 'school', 'avatar'].every(function (k) {
          return typeof c[k] === 'string'
        })
      }).map(function (c: any) {
        return { id: c.id, name: c.name, klass: c.klass, studentNo: c.studentNo, school: c.school, avatar: c.avatar }
      })
      children.value = valid
      childId.value = initChildSelection(valid)
    }
    if (forRole === 'teacher' && context.teacher && Array.isArray(context.teacher.classes)) {
      const valid = context.teacher.classes.filter(function (c: any) {
        return c && typeof c.id === 'string' && typeof c.label === 'string' && c.label
      })
      classes.value = valid.map(function (c: any) { return c.label })
      classIds.value = {}
      valid.forEach(function (c: any) { classIds.value[c.label] = c.id })
      const stored = safeLocalGet('mpe-class')
      const keep = stored && classIds.value[stored] ? stored : (valid[0] ? valid[0].label : '')
      klass.value = keep
      if (keep) safeLocalSet('mpe-class', keep)
    }
    if (forRole === 'student' && context.student && context.student.className) {
      setDisplayName('student', users.value.student?.name || '同学')
    }
  }

  function getClassId(label?: string): string {
    const key = label || klass.value
    return classIds.value[key] || ''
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
    account, hasSessionHint, setAccount, markSessionHint, clearSessionHint,
    children, childId, child, pendingChildren, classes, klass, classIds,
    setRole, signIn, hydrateAuth, beginFirstPasswordSetup, setDisplayName, logout, toggleCollapsed, setFont, setMotionOff,
    setChild, addPendingChild, removePendingChild, addChild, setKlass, hydrateContext, getClassId,
    applyFont, applyMotion, applyPreferences
  }
})
