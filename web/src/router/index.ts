import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router'
import { SCREENS } from '@/data/screens'
import { commonLoaders } from './loaders.common'
import { studentLoaders } from './loaders.student'
import { teacherLoaders } from './loaders.teacher'
import { parentLoaders } from './loaders.parent'
import { adminLoaders } from './loaders.admin'

// 组件按屏懒加载。官网首页「/」是独立官网入口，不属于 SCREENS 清单（不计入屏数）。
// 登录页是纯前端演示身份选择，不做鉴权、不拦截任何 hash 直达。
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
