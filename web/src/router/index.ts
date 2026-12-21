import { createRouter, createWebHashHistory, type RouteRecordRaw, type RouteLocationNormalized } from 'vue-router'
import { SCREENS } from '@/data/screens'
import { isAuthRole, homeForRole, type AuthRole } from '@/data/accounts'
import { commonLoaders } from './loaders.common'
import { studentLoaders } from './loaders.student'
import { teacherLoaders } from './loaders.teacher'
import { parentLoaders } from './loaders.parent'
import { adminLoaders } from './loaders.admin'
import { pinia } from '@/stores'
import { useSession } from '@/stores/session'

// 组件按屏懒加载。官网首页「/」、统一登录与账号设置为公共路由，其余工作台路由必须通过本地登录校验。
const loaders: Record<string, () => Promise<unknown>> = Object.assign(
  {}, commonLoaders, studentLoaders, teacherLoaders, parentLoaders, adminLoaders
)

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'site-home',
    component: () => import('@/views/common/SiteHomeView.vue'),
    meta: { role: 'public', title: '马铃薯教育 · 让每一次学习都有清晰的下一步' }
  },
  {
    path: '/account-setup',
    name: 'account-setup',
    component: () => import('@/views/common/AccountSetupView.vue'),
    meta: { role: 'public', title: '账号初始设置' }
  }
]

SCREENS.forEach(function (s) {
  routes.push({
    path: s.path,
    name: s.id,
    component: (loaders[s.id] || (() => import('@/views/common/PlaceholderView.vue'))) as any,
    meta: { role: s.role, title: s.title, screen: s }
  })
})

routes.push({ path: '/:pathMatch(.*)*', redirect: '/' })

function rawRole(route: RouteLocationNormalized): AuthRole | '' {
  const value = route.query.role
  return typeof value === 'string' && isAuthRole(value) ? value : ''
}

// 路由守卫：把“登录成功才可进入工作台”做成可验证的边界，而不是依赖页面自觉隐藏。
// 说明：这是纯前端单文件体验的访问隔离；真实上线应由服务端会话与鉴权兜底。
export function authGuard(to: RouteLocationNormalized) {
  const session = useSession(pinia)
  const name = String(to.name || '')
  const metaRole = typeof to.meta.role === 'string' ? to.meta.role : ''

  // 官网首页公开
  if (name === 'site-home' || to.path === '/') return true

  // 登录页：未登录正常显示；已登录（无论带何 query）一律回自己的工作台，必须先退出才能重新登录。
  if (name === 'login' || to.path === '/login') {
    return session.authedRole ? homeForRole(session.authedRole) : true
  }

  // 账号设置（两种标记互斥，不满足时绝不渲染可提交表单）：
  // - first=1：仅通过初始密码校验、尚待设置新密码的角色可进入（pendingSetupRole === role 且未登录）；
  // - from=account：仅当前已登录角色可管理自己的账号（authedRole === role）；
  // - 不满足时：已登录回自己工作台，未登录回对应登录页（role 非法/缺失回 /login）。
  if (name === 'account-setup' || to.path === '/account-setup') {
    const role = rawRole(to)
    if (!role) {
      return session.authedRole ? homeForRole(session.authedRole) : { path: '/login' }
    }
    const isFirst = to.query.first === '1'
    const fromAccount = to.query.from === 'account'
    if (isFirst && !fromAccount && !session.authedRole && session.pendingSetupRole === role) return true
    if (fromAccount && !isFirst && session.authedRole === role) return true
    if (session.authedRole) return homeForRole(session.authedRole)
    return { path: '/login', query: { role } }
  }

  // 工作台：未登录去对应登录页并带上回跳路径；已登录跨角色一律回自己的首页，绝不在这里“顺手改角色”。
  if (isAuthRole(metaRole)) {
    if (!session.authedRole) {
      const query: Record<string, string> = { role: metaRole }
      if (to.fullPath && to.fullPath !== '/') query.redirect = to.fullPath
      return { path: '/login', query }
    }
    if (session.authedRole !== metaRole) return homeForRole(session.authedRole)
    return true
  }

  // 其他未知 / 非公开路由回官网，避免绕过
  return { path: '/' }
}

const router = createRouter({
  history: createWebHashHistory(),
  routes: routes,
  scrollBehavior: function () { return { top: 0 } }
})

router.beforeEach(authGuard)

router.afterEach(function (to) {
  const title = typeof to.meta.title === 'string' ? to.meta.title : ''
  if (!title) document.title = '马铃薯教育'
  else document.title = title.includes('马铃薯教育') ? title : title + ' · 马铃薯教育'
})

export default router
