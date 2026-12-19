import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router'
import { SCREENS } from '@/data/screens'
import { commonLoaders } from '@/router/loaders.common'
import { studentLoaders } from '@/router/loaders.student'

// 验证入口：只加载公共 + 学生端，其余屏指向占位屏（不影响并行开发）
const loaders: Record<string, () => Promise<unknown>> = Object.assign({}, commonLoaders, studentLoaders)

const routes: RouteRecordRaw[] = SCREENS.map(function (s) {
  return {
    path: s.path,
    name: s.id,
    component: (loaders[s.id] || (() => import('@/views/common/PlaceholderView.vue'))) as any,
    meta: { role: s.role, title: s.title, screen: s }
  }
})
routes.push({ path: '/', redirect: '/overview' })
routes.push({ path: '/:pathMatch(.*)*', redirect: '/overview' })

export default createRouter({ history: createWebHashHistory(), routes: routes })
