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

// 未知路由：保留登录态，渲染独立的 404 页（由 authGuard 放行），不再静默回落官网首页。
routes.push({
  path: '/:pathMatch(.*)*',
  name: 'not-found',
  component: () => import('@/views/common/NotFoundView.vue'),
  meta: { role: 'public', title: '没有找到这个页面' }
})

// 路由守卫：把“登录成功才可进入工作台”做成可验证的边界，而不是依赖页面自觉隐藏。
// 说明：这是纯前端单文件体验的访问隔离；真实上线应由服务端会话与鉴权兜底。
export function authGuard(to: RouteLocationNormalized) {
  const session = useSession(pinia)
  const name = String(to.name || '')
  const metaRole = typeof to.meta.role === 'string' ? to.meta.role : ''

  // 官网首页公开
  if (name === 'site-home' || to.path === '/') return true

  // 404 页：公开且不重定向，保留登录态，由页面按角色给出返回入口。
  if (name === 'not-found') return true

  // 登录页：未登录正常显示；已登录（无论带何 query）一律回自己的工作台，必须先退出才能重新登录。
  if (name === 'login' || to.path === '/login') {
    return session.authedRole ? homeForRole(session.authedRole) : true
  }

  // 账号设置：守卫始终放行，由 AccountSetupView 根据登录态 / pendingSetupRole 计算 allowed。
  // 不满足条件时页面渲染内置的「需要先验证身份」阻断页，绝不渲染表单；不在这里重定向，
  // 也不把已验证用户的会话打断（切换账号仍需先退出登录）。
  if (name === 'account-setup' || to.path === '/account-setup') {
    return true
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
