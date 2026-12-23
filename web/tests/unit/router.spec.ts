import { describe, it, expect, beforeEach } from 'vitest'
import { authGuard } from '@/router'
import { useSession } from '@/stores/session'
import { pinia } from '@/stores'
import { homeForRole } from '@/data/accounts'

const session = useSession(pinia as any)

function route(over: Record<string, any> = {}) {
  const name = over.name || ''
  const path = over.path || '/'
  return {
    name,
    path,
    fullPath: over.fullPath || path,
    query: over.query || {},
    meta: over.meta || {},
    params: {},
    hash: '',
    matched: [],
    redirectedFrom: undefined,
    ...over
  } as any
}
const protectedRoute = (role: string, name: string, path: string, extra: Record<string, any> = {}) =>
  route({ name, path, fullPath: path, meta: { role, title: 'x' }, ...extra })
const loginRoute = (query: Record<string, any> = {}) => route({ name: 'login', path: '/login', fullPath: '/login', query, meta: { role: 'public' } })
const setupRoute = (query: Record<string, any>) => route({ name: 'account-setup', path: '/account-setup', fullPath: '/account-setup', query, meta: { role: 'public' } })

beforeEach(() => {
  session.logout()
  localStorage.clear()
  sessionStorage.clear()
})

describe('路由守卫：未登录访问四端首页 → 登录页', () => {
  it.each([
    ['student', 'student-home', '/student/home'],
    ['teacher', 'teacher-home', '/teacher/home'],
    ['parent', 'parent-home', '/parent/home'],
    ['admin', 'admin-dashboard', '/admin/dashboard']
  ])('%s 首页未登录跳登录并带角色与回跳', (role, name, path) => {
    const res = authGuard(protectedRoute(role, name, path))
    expect(res).toMatchObject({ path: '/login', query: { role, redirect: path } })
  })

  it('未登录访问带查询串的受保护页：redirect 保留完整路径', () => {
    const res = authGuard(protectedRoute('student', 'student-homework', '/student/homework', { fullPath: '/student/homework?tab=pending' }))
    expect(res).toMatchObject({ path: '/login', query: { role: 'student', redirect: '/student/homework?tab=pending' } })
  })

  it('官网首页始终公开', () => {
    expect(authGuard(route({ name: 'site-home', path: '/', meta: { role: 'public' } }))).toBe(true)
  })
})

describe('路由守卫：已登录跨角色一律回自己首页', () => {
  it('学生登录访问教师/家长/管理路由均回 /student/home', () => {
    session.signIn('student')
    expect(authGuard(protectedRoute('teacher', 'teacher-home', '/teacher/home'))).toBe('/student/home')
    expect(authGuard(protectedRoute('parent', 'parent-home', '/parent/home'))).toBe('/parent/home'.replace('/parent/home', '/student/home'))
    expect(authGuard(protectedRoute('admin', 'admin-dashboard', '/admin/dashboard'))).toBe('/student/home')
    // 同角色允许
    expect(authGuard(protectedRoute('student', 'student-home', '/student/home'))).toBe(true)
  })

  it('四端各自跨角色均回自己的首页', () => {
    for (const role of ['student', 'teacher', 'parent', 'admin'] as const) {
      session.logout(); session.signIn(role)
      const home = homeForRole(role)
      for (const other of ['student', 'teacher', 'parent', 'admin'] as const) {
        if (other === role) continue
        expect(authGuard(protectedRoute(other, other + '-home', '/' + other + '/home'))).toBe(home)
      }
    }
  })
})

describe('路由守卫：/login 已登录回首页', () => {
  it('未登录可进入登录页', () => {
    expect(authGuard(loginRoute({ role: 'student' }))).toBe(true)
    expect(authGuard(loginRoute({ expired: '1', role: 'teacher' }))).toBe(true)
  })
  it('已登录（任意 query）一律回自己的工作台', () => {
    session.signIn('teacher')
    expect(authGuard(loginRoute())).toBe('/teacher/home')
    expect(authGuard(loginRoute({ role: 'admin' }))).toBe('/teacher/home')
    expect(authGuard(loginRoute({ expired: '1', role: 'teacher' }))).toBe('/teacher/home')
  })
})

describe('路由守卫：/account-setup 守卫始终放行（由页面按状态渲染表单或阻断卡）', () => {
  const queries: Record<string, any>[] = [
    {},
    { role: 'student' },
    { first: '1' },
    { role: 'teacher', first: '1' },
    { from: 'account' },
    { role: 'student', from: 'account' },
    { role: 'student', first: '1', from: 'account' },
    { role: 'bogus', from: 'account', first: '1' },
    { role: 'admin', expired: '1' }
  ]

  it('未登录（任意 query，含非法/缺失 role）一律放行且不重定向', () => {
    for (const query of queries) {
      expect(authGuard(setupRoute(query))).toBe(true)
    }
  })

  it('未登录 + pendingSetupRole（任意 query）一律放行', () => {
    session.beginFirstPasswordSetup('student')
    for (const query of queries) {
      expect(authGuard(setupRoute(query))).toBe(true)
    }
  })

  it('已登录（任意角色 + 任意 query）一律放行，不清空会话', () => {
    for (const role of ['student', 'teacher', 'parent', 'admin'] as const) {
      session.logout()
      session.signIn(role, 'ACC-' + role)
      for (const query of queries) {
        expect(authGuard(setupRoute(query))).toBe(true)
      }
      expect(session.authedRole).toBe(role)
      expect(session.account).toBe('ACC-' + role)
    }
  })
})

describe('路由守卫：404 not-found 公开且保留登录态', () => {
  const notFoundRoute = () => route({
    name: 'not-found',
    path: '/no-such-page',
    fullPath: '/no-such-page',
    meta: { role: 'public', title: '没有找到这个页面' }
  })

  it('未登录访问 not-found 放行', () => {
    expect(authGuard(notFoundRoute())).toBe(true)
  })

  it('已登录访问 not-found 放行且不重定向', () => {
    for (const role of ['student', 'teacher', 'parent', 'admin'] as const) {
      session.logout()
      session.signIn(role, 'ACC-' + role)
      expect(authGuard(notFoundRoute())).toBe(true)
      expect(session.authedRole).toBe(role)
    }
  })
})

describe('路由守卫：其他未知路由', () => {
  it('无角色 meta 的未知路由回官网', () => {
    expect(authGuard(route({ path: '/unknown', name: 'unknown' }))).toEqual({ path: '/' })
    session.signIn('student')
    expect(authGuard(route({ path: '/unknown', name: 'unknown' }))).toEqual({ path: '/' })
  })
})
