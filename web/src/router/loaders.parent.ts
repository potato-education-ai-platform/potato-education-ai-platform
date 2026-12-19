// 家长端 10 屏按屏懒加载（屏号 G-01～G-10，路由见 src/data/screens.ts）
export const parentLoaders: Record<string, () => Promise<unknown>> = {
  'parent-home': () => import('@/views/parent/HomeView.vue'),
  'parent-report': () => import('@/views/parent/ReportView.vue'),
  'parent-schedule': () => import('@/views/parent/ScheduleView.vue'),
  'parent-portfolio': () => import('@/views/parent/PortfolioView.vue'),
  'parent-message': () => import('@/views/parent/MessageView.vue'),
  'parent-fees': () => import('@/views/parent/FeesView.vue'),
  'parent-health': () => import('@/views/parent/HealthView.vue'),
  'parent-safety': () => import('@/views/parent/SafetyView.vue'),
  'parent-education': () => import('@/views/parent/EducationView.vue'),
  'parent-profile': () => import('@/views/parent/ProfileView.vue'),
  'parent-child': () => import('@/views/parent/ChildView.vue'),
  'parent-ai': () => import('@/views/common/AiAssistantView.vue'),
}
