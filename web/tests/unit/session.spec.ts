import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { nextTick, computed, watch } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import {
  useSession, PENDING_CHILDREN_KEY, CHILD_STORAGE_KEY, AUTHED_STORAGE_KEY, PENDING_SETUP_STORAGE_KEY,
  AUTH_ACCOUNT_STORAGE_KEY, SESSION_HINT_STORAGE_KEY
} from '@/stores/session'

function freshStore() {
  const pinia = createPinia()
  setActivePinia(pinia)
  return useSession(pinia as any)
}
function pendingChild(id = 'c90000001') {
  return { id, name: '新孩子', klass: '待学校确认', studentNo: '20269999', school: '马铃薯中学', avatar: '新' }
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})
afterEach(() => { localStorage.clear(); sessionStorage.clear() })

describe('session M0-2：mpe-child 启动校验与 child 可空', () => {
  it('mpe-child 缺失：默认选第一个已确认孩子并写入 localStorage', () => {
    const s = freshStore()
    expect(s.children.map((c: any) => c.id)).toEqual(['c1', 'c2'])
    expect(s.childId).toBe('c1')
    expect(localStorage.getItem(CHILD_STORAGE_KEY)).toBe('c1')
    expect(s.child?.name).toBe('马小薯')
  })

  it('mpe-child 有效：沿用且 child 指向该孩子', () => {
    localStorage.setItem(CHILD_STORAGE_KEY, 'c2')
    const s = freshStore()
    expect(s.childId).toBe('c2')
    expect(s.child?.id).toBe('c2')
    expect(localStorage.getItem(CHILD_STORAGE_KEY)).toBe('c2')
  })

  it('mpe-child 无效：启动时移除该键、childId 置空且绝不回退 c1', () => {
    localStorage.setItem(CHILD_STORAGE_KEY, 'bogus')
    const s = freshStore()
    expect(s.childId).toBe('')
    expect(s.child).toBeNull()
    expect(localStorage.getItem(CHILD_STORAGE_KEY)).toBeNull()
    // 已确认孩子列表仍完整（UI 可显示选择/空态）
    expect(s.children.length).toBe(2)
  })

  it('child 可空；setChild 仅接受已确认孩子，未知/空/pending 返回 false', () => {
    localStorage.setItem(CHILD_STORAGE_KEY, 'bogus')
    const s = freshStore()
    expect(s.setChild('')).toBe(false)
    expect(s.setChild('c-unknown')).toBe(false)
    expect(s.setChild(undefined as any)).toBe(false)
    expect(s.childId).toBe('')
    expect(s.child).toBeNull()
    expect(localStorage.getItem(CHILD_STORAGE_KEY)).toBeNull()
    expect(s.setChild('c2')).toBe(true)
    expect(s.childId).toBe('c2')
    expect(s.child?.name).toBe('马小小')
    expect(localStorage.getItem(CHILD_STORAGE_KEY)).toBe('c2')
    s.addPendingChild(pendingChild('c90000001'))
    expect(s.setChild('c90000001')).toBe(false)
    expect(s.childId).toBe('c2')
    expect(s.child?.id).toBe('c2')
  })

  it('children 响应式为 ref：watch / computed 能感知变化', async () => {
    const s = freshStore()
    const count = computed(() => s.children.length)
    const seen: number[] = []
    watch(() => s.children.length, (v) => { seen.push(v) })
    expect(count.value).toBe(2)
    s.children.push({ id: 'c3', name: '新同学', klass: '五年级 1 班', studentNo: '20280001', school: '马铃薯小学', avatar: '新' } as any)
    await nextTick()
    expect(count.value).toBe(3)
    expect(seen).toEqual([3])
    expect(s.setChild('c3')).toBe(true)
    expect(s.child?.id).toBe('c3')
  })
})

describe('session M0-2：pendingChildren 待确认孩子', () => {
  it('addPendingChild 持久化、status=pending，不切换当前孩子与 childId', () => {
    localStorage.setItem(CHILD_STORAGE_KEY, 'c1')
    const s = freshStore()
    const beforeId = s.childId
    const beforeName = s.child?.name
    const ok = s.addPendingChild(pendingChild())
    expect(ok).toBe(true)
    expect(s.childId).toBe(beforeId)
    expect(s.childId).toBe('c1')
    expect(s.child?.name).toBe(beforeName)
    expect(localStorage.getItem(CHILD_STORAGE_KEY)).toBe('c1')
    expect(s.pendingChildren.length).toBe(1)
    const p: any = s.pendingChildren[0]
    expect(p.id).toBe('c90000001')
    expect(p.status).toBe('pending')
    expect(p.source).toBe('bind')
    expect(typeof p.createdAt).toBe('string')
    expect(p.createdAt.length).toBeGreaterThan(10)
    const raw = JSON.parse(localStorage.getItem(PENDING_CHILDREN_KEY) || '[]')
    expect(raw.length).toBe(1)
    expect(raw[0].id).toBe('c90000001')
    expect(raw[0].status).toBe('pending')
  })

  it('刷新（新 store 实例）后 pendingChildren 仍恢复，当前孩子不变', () => {
    const s1 = freshStore()
    s1.setChild('c2')
    s1.addPendingChild(pendingChild())
    // 模拟刷新：重新创建 Pinia
    const s2 = freshStore()
    expect(s2.pendingChildren.length).toBe(1)
    expect(s2.pendingChildren[0].id).toBe('c90000001')
    expect(s2.childId).toBe('c2')
    expect(s2.child?.id).toBe('c2')
  })

  it('拒绝重复 id、已确认 id、缺字段；removePendingChild 持久化移除', () => {
    const s = freshStore()
    expect(s.addPendingChild(pendingChild())).toBe(true)
    expect(s.addPendingChild(pendingChild())).toBe(false)
    expect(s.addPendingChild({ ...pendingChild('c1') })).toBe(false)
    expect(s.addPendingChild({ id: 'c9', name: '', klass: 'x', studentNo: '1', school: 's', avatar: 'a' } as any)).toBe(false)
    expect(s.addPendingChild(null as any)).toBe(false)
    expect(s.pendingChildren.length).toBe(1)
    // 损坏存储不会崩溃，非法项被忽略
    localStorage.setItem(PENDING_CHILDREN_KEY, JSON.stringify([
      { id: 'bad', status: 'confirmed', name: 'x' },
      { id: 'ok2', status: 'pending', name: '好孩子', klass: '待确认', studentNo: '20260002', school: '学校', avatar: '好' },
      { id: 'c1', status: 'pending', name: '重复已确认', klass: 'x', studentNo: '1', school: 's', avatar: 'a' }
    ]))
    const s2 = freshStore()
    expect(s2.pendingChildren.map((c: any) => c.id)).toEqual(['ok2'])
    expect(s2.pendingChildren[0].createdAt).toBeUndefined()
    expect(s2.removePendingChild('ok2')).toBe(true)
    expect(s2.pendingChildren.length).toBe(0)
    expect(JSON.parse(localStorage.getItem(PENDING_CHILDREN_KEY) || '[]')).toEqual([])
    expect(s2.removePendingChild('not-exist')).toBe(false)
  })

  it('兼容旧 addChild：转为待确认添加，不切换当前孩子', () => {
    const s = freshStore()
    const ok = s.addChild(pendingChild('c-legacy') as any)
    expect(ok).toBe(true)
    expect(s.childId).toBe('c1')
    expect(s.child?.id).toBe('c1')
    expect(s.pendingChildren.some((c: any) => c.id === 'c-legacy')).toBe(true)
  })
})

describe('session 登录态边界', () => {
  it('signIn / beginFirstPasswordSetup / hydrateAuth / logout', () => {
    const s = freshStore()
    expect(s.authedRole).toBe('')
    expect(s.beginFirstPasswordSetup('student')).toBe(true)
    expect(s.pendingSetupRole).toBe('student')
    expect(sessionStorage.getItem(PENDING_SETUP_STORAGE_KEY)).toBe('student')
    expect(sessionStorage.getItem(AUTHED_STORAGE_KEY)).toBeNull()
    expect(s.pendingSetupRole).toBe('student')
    s.logout()
    expect(s.pendingSetupRole).toBe('')
    expect(sessionStorage.getItem(PENDING_SETUP_STORAGE_KEY)).toBeNull()
    expect(s.signIn('student')).toBe(true)
    expect(s.authedRole).toBe('student')
    expect(sessionStorage.getItem(AUTHED_STORAGE_KEY)).toBe('student')
    expect(s.signIn('teacher')).toBe(false)
    expect(s.authedRole).toBe('student')
    expect(s.signIn('not-a-role' as any)).toBe(false)
    s.logout()
    expect(s.authedRole).toBe('')
    expect(sessionStorage.getItem(AUTHED_STORAGE_KEY)).toBeNull()
    expect(s.hydrateAuth('teacher', '李老师')).toBe(true)
    expect(s.authedRole).toBe('teacher')
    expect(s.user.name).toBe('李老师')
    expect(sessionStorage.getItem(AUTHED_STORAGE_KEY)).toBe('teacher')
    expect(s.hydrateAuth('bogus' as any)).toBe(false)
  })

  it('启动时恢复 sessionStorage 登录态（demo）与以免登录权威展示默认', () => {
    sessionStorage.setItem(AUTHED_STORAGE_KEY, 'parent')
    const s = freshStore()
    expect(s.authedRole).toBe('parent')
    expect(s.isAuthed).toBe(true)
    expect(s.home).toBe('/parent/home')
  })
})

describe('session 账号与已有会话提示（D-16/D-21）', () => {
  it('signIn(role, account) 写登录态、账号（sessionStorage）与 hint（localStorage）；账号不写 localStorage', () => {
    const s = freshStore()
    expect(s.account).toBe('')
    expect(s.hasSessionHint).toBe(false)
    expect(s.signIn('student', '  STU12345  ')).toBe(true)
    expect(s.authedRole).toBe('student')
    expect(s.account).toBe('STU12345')
    expect(sessionStorage.getItem(AUTH_ACCOUNT_STORAGE_KEY)).toBe('STU12345')
    expect(localStorage.getItem(SESSION_HINT_STORAGE_KEY)).toBe('1')
    expect(s.hasSessionHint).toBe(true)
    expect(localStorage.getItem(AUTH_ACCOUNT_STORAGE_KEY)).toBeNull()
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) as string
      expect(k).not.toBe(AUTH_ACCOUNT_STORAGE_KEY)
      expect(String(localStorage.getItem(k))).not.toContain('STU12345')
    }
    // 无第二参旧调用兼容：不覆盖既有账号
    s.logout()
    expect(s.signIn('teacher')).toBe(true)
    expect(s.account).toBe('')
    expect(s.hasSessionHint).toBe(true)
  })

  it('beginFirstPasswordSetup(role, account) 写 pending + account + hint，不写登录态', () => {
    const s = freshStore()
    expect(s.beginFirstPasswordSetup('teacher', 'TEA12345')).toBe(true)
    expect(s.authedRole).toBe('')
    expect(s.pendingSetupRole).toBe('teacher')
    expect(sessionStorage.getItem(PENDING_SETUP_STORAGE_KEY)).toBe('teacher')
    expect(sessionStorage.getItem(AUTHED_STORAGE_KEY)).toBeNull()
    expect(s.account).toBe('TEA12345')
    expect(sessionStorage.getItem(AUTH_ACCOUNT_STORAGE_KEY)).toBe('TEA12345')
    expect(localStorage.getItem(SESSION_HINT_STORAGE_KEY)).toBe('1')
    expect(s.hasSessionHint).toBe(true)
    // 已有登录态时拒绝，且不改 account/pending
    s.logout()
    expect(s.hasSessionHint).toBe(false)
    expect(s.signIn('student', 'STU12345')).toBe(true)
    expect(s.beginFirstPasswordSetup('teacher', 'TEA99999')).toBe(false)
    expect(s.pendingSetupRole).toBe('')
    expect(s.account).toBe('STU12345')
  })

  it('hydrateAuth(role, name, account) 写入显示名、账号与 hint，兼容两参旧调用', () => {
    const s = freshStore()
    expect(s.hydrateAuth('teacher', '李老师', 'TEA99999')).toBe(true)
    expect(s.authedRole).toBe('teacher')
    expect(s.user.name).toBe('李老师')
    expect(s.account).toBe('TEA99999')
    expect(sessionStorage.getItem(AUTH_ACCOUNT_STORAGE_KEY)).toBe('TEA99999')
    expect(localStorage.getItem(SESSION_HINT_STORAGE_KEY)).toBe('1')
    expect(s.hasSessionHint).toBe(true)
    s.logout()
    expect(s.hydrateAuth('student', '马小薯')).toBe(true)
    expect(s.authedRole).toBe('student')
    expect(s.account).toBe('')
    expect(s.hasSessionHint).toBe(true)
  })

  it('logout 清空 authed/pending/account/hint 与对应存储', () => {
    const s = freshStore()
    s.signIn('student', 'STU12345')
    expect(s.account).toBe('STU12345')
    s.logout()
    expect(s.authedRole).toBe('')
    expect(s.pendingSetupRole).toBe('')
    expect(s.account).toBe('')
    expect(s.hasSessionHint).toBe(false)
    expect(sessionStorage.getItem(AUTHED_STORAGE_KEY)).toBeNull()
    expect(sessionStorage.getItem(PENDING_SETUP_STORAGE_KEY)).toBeNull()
    expect(sessionStorage.getItem(AUTH_ACCOUNT_STORAGE_KEY)).toBeNull()
    expect(localStorage.getItem(SESSION_HINT_STORAGE_KEY)).toBeNull()
    // pending + account/hint 也能被 logout 清掉
    s.beginFirstPasswordSetup('parent', 'PAR12345')
    expect(s.pendingSetupRole).toBe('parent')
    s.logout()
    expect(s.pendingSetupRole).toBe('')
    expect(s.account).toBe('')
    expect(s.hasSessionHint).toBe(false)
    expect(sessionStorage.getItem(AUTH_ACCOUNT_STORAGE_KEY)).toBeNull()
    expect(localStorage.getItem(SESSION_HINT_STORAGE_KEY)).toBeNull()
  })

  it('模拟刷新（新 store 实例）后 account/hint 仍可读，demo 登录态也恢复', () => {
    const s1 = freshStore()
    s1.signIn('parent', 'PAR12345')
    const s2 = freshStore()
    expect(s2.authedRole).toBe('parent')
    expect(s2.account).toBe('PAR12345')
    expect(s2.hasSessionHint).toBe(true)
    expect(s2.isAuthed).toBe(true)
    s2.logout()
    const s3 = freshStore()
    expect(s3.authedRole).toBe('')
    expect(s3.account).toBe('')
    expect(s3.hasSessionHint).toBe(false)
  })

  it('setAccount / markSessionHint / clearSessionHint 响应式且 trim、空值清除', async () => {
    const s = freshStore()
    const seen: boolean[] = []
    const seenAcc: string[] = []
    watch(() => s.hasSessionHint, (v) => { seen.push(v) }, { flush: 'sync' })
    watch(() => s.account, (v) => { seenAcc.push(v) }, { flush: 'sync' })
    s.setAccount('  ACC-001  ')
    expect(s.account).toBe('ACC-001')
    expect(sessionStorage.getItem(AUTH_ACCOUNT_STORAGE_KEY)).toBe('ACC-001')
    s.markSessionHint()
    expect(s.hasSessionHint).toBe(true)
    expect(localStorage.getItem(SESSION_HINT_STORAGE_KEY)).toBe('1')
    s.setAccount('   ')
    expect(s.account).toBe('')
    expect(sessionStorage.getItem(AUTH_ACCOUNT_STORAGE_KEY)).toBeNull()
    s.clearSessionHint()
    await nextTick()
    expect(s.hasSessionHint).toBe(false)
    expect(localStorage.getItem(SESSION_HINT_STORAGE_KEY)).toBeNull()
    expect(seen).toEqual([true, false])
    expect(seenAcc).toEqual(['ACC-001', ''])
  })

  it('cleanupLegacyAuthKeys 清旧认证键且不误删新 account/hint/authed/pending 键', () => {
    localStorage.setItem('mpe-auth', 'legacy')
    localStorage.setItem('mpe-role', 'legacy')
    localStorage.setItem('mpe-authed-role', 'legacy-authed')
    localStorage.setItem('mpe-pending-setup-role', 'legacy-pending')
    sessionStorage.setItem('mpe-auth', 'legacy-session')
    sessionStorage.setItem('mpe-role', 'legacy-session')
    sessionStorage.setItem(AUTH_ACCOUNT_STORAGE_KEY, 'STU_OLD')
    localStorage.setItem(SESSION_HINT_STORAGE_KEY, '1')
    const s = freshStore()
    expect(s.account).toBe('STU_OLD')
    expect(s.hasSessionHint).toBe(true)
    expect(s.signIn('student', 'STU_NEW')).toBe(true)
    // 旧键全部清除
    expect(localStorage.getItem('mpe-auth')).toBeNull()
    expect(localStorage.getItem('mpe-role')).toBeNull()
    expect(localStorage.getItem('mpe-authed-role')).toBeNull()
    expect(localStorage.getItem('mpe-pending-setup-role')).toBeNull()
    expect(sessionStorage.getItem('mpe-auth')).toBeNull()
    expect(sessionStorage.getItem('mpe-role')).toBeNull()
    // 新键语义正确，未被误删
    expect(sessionStorage.getItem(AUTHED_STORAGE_KEY)).toBe('student')
    expect(sessionStorage.getItem(PENDING_SETUP_STORAGE_KEY)).toBeNull()
    expect(sessionStorage.getItem(AUTH_ACCOUNT_STORAGE_KEY)).toBe('STU_NEW')
    expect(localStorage.getItem(SESSION_HINT_STORAGE_KEY)).toBe('1')
    expect(s.hasSessionHint).toBe(true)
    // logout 同样清旧键并清空新键
    localStorage.setItem('mpe-auth', 'legacy2')
    sessionStorage.setItem('mpe-role', 'legacy2')
    s.logout()
    expect(localStorage.getItem('mpe-auth')).toBeNull()
    expect(sessionStorage.getItem('mpe-role')).toBeNull()
    expect(sessionStorage.getItem(AUTHED_STORAGE_KEY)).toBeNull()
    expect(sessionStorage.getItem(PENDING_SETUP_STORAGE_KEY)).toBeNull()
    expect(sessionStorage.getItem(AUTH_ACCOUNT_STORAGE_KEY)).toBeNull()
    expect(localStorage.getItem(SESSION_HINT_STORAGE_KEY)).toBeNull()
    // beginFirstPasswordSetup 后新 pending/account/hint 键保留，旧键清掉
    localStorage.setItem('mpe-auth', 'legacy3')
    sessionStorage.setItem('mpe-role', 'legacy3')
    expect(s.beginFirstPasswordSetup('teacher', 'TEA_NEW')).toBe(true)
    expect(localStorage.getItem('mpe-auth')).toBeNull()
    expect(sessionStorage.getItem('mpe-role')).toBeNull()
    expect(sessionStorage.getItem(PENDING_SETUP_STORAGE_KEY)).toBe('teacher')
    expect(sessionStorage.getItem(AUTHED_STORAGE_KEY)).toBeNull()
    expect(sessionStorage.getItem(AUTH_ACCOUNT_STORAGE_KEY)).toBe('TEA_NEW')
    expect(localStorage.getItem(SESSION_HINT_STORAGE_KEY)).toBe('1')
  })
})

describe('session 正式模式后端上下文 hydrate', () => {
  it('教师登录后写入真实班级标签、classId 映射和选中班级', () => {
    const s = freshStore()
    s.hydrateContext('teacher', {
      teacher: {
        classes: [
          { id: '101', name: '七年级2班', label: '七年级2班（班主任）' },
          { id: '102', name: '七年级1班', label: '七年级1班' }
        ],
        defaultClassId: '101'
      }
    })
    expect(s.classes).toEqual(['七年级2班（班主任）', '七年级1班'])
    expect(s.klass).toBe('七年级2班（班主任）')
    expect(s.getClassId()).toBe('101')
    expect(s.getClassId('七年级1班')).toBe('102')
  })

  it('家长登录后写入真实已确认孩子并选择第一个有效孩子', () => {
    localStorage.setItem(CHILD_STORAGE_KEY, 'stale')
    const s = freshStore()
    s.hydrateContext('parent', {
      parent: {
        children: [{ id: '7', name: '马小薯', klass: '七年级2班', studentNo: '20260702', school: '马铃薯中学', avatar: '马' }],
        defaultChildId: '7'
      }
    })
    expect(s.children).toHaveLength(1)
    expect(s.childId).toBe('7')
    expect(s.child?.name).toBe('马小薯')
  })
})
