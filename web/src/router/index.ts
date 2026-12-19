import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router'
import { SCREENS } from '@/data/screens'
import { commonLoaders } from './loaders.common'
import { studentLoaders } from './loaders.student'
import { teacherLoaders } from './loaders.teacher'
import { parentLoaders } from './loaders.parent'
import { adminLoaders } from './loaders.admin'

// 组件按屏懒加载。官网首页「/」是独立官网入口，不属于 SCREENS 清单（不计入屏数）。
// 登录页为单文件前端的本地登录体验（账号校验仅在本机浏览器）；不拦截任何 hash 直达，真实鉴权待后端接入。
const loaders: Record<string, () => Promise<unknown>> = Object.assign(
  {}, commonLoaders, studentLoaders, teacherLoaders, parentLoaders, adminLoaders
)

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'site-home',
    component: () => import('@/views/common/SiteHomeView.vue'),
    meta: { role: 'public', title: '马铃薯教育 · 让每一次学习都有清晰的下一步' }
  }
]

const accountSetupRoutes: RouteRecordRaw[] = [
  {
    path: '/account-setup',
    name: 'account-setup',
    component: () => import('@/views/common/AccountSetupView.vue'),
    meta: { role: 'public', title: '账号初始设置' }
  }
]
routes.push(...accountSetupRoutes)

SCREENS.forEach(function (s) {
  routes.push({
    path: s.path,
    name: s.id,
    component: (loaders[s.id] || (() => import('@/views/common/PlaceholderView.vue'))) as any,
    meta: { role: s.role, title: s.title, screen: s }
  })
})

routes.push({ path: '/:pathMatch(.*)*', redirect: '/' })

// hash 路由：file:// 下可直接双击运行
const router = createRouter({
  history: createWebHashHistory(),
  routes: routes,
  scrollBehavior: function () { return { top: 0 } }
})

router.afterEach(function (to) {
  const title = typeof to.meta.title === 'string' ? to.meta.title : ''
  if (!title) document.title = '马铃薯教育'
  else document.title = title.includes('马铃薯教育') ? title : title + ' · 马铃薯教育'
})

export default router
