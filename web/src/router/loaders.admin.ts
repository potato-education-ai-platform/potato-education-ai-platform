export const adminLoaders: Record<string, () => Promise<unknown>> = {
  'admin-dashboard': () => import('@/views/admin/DashboardView.vue'),
  'admin-users': () => import('@/views/admin/UsersView.vue'),
  'admin-teachers': () => import('@/views/admin/TeachersView.vue'),
  'admin-class': () => import('@/views/admin/ClassView.vue'),
  'admin-courses': () => import('@/views/admin/CoursesView.vue'),
  'admin-review': () => import('@/views/admin/ReviewView.vue'),
  'admin-finance': () => import('@/views/admin/FinanceView.vue'),
  'admin-settings': () => import('@/views/admin/SettingsView.vue'),
  'admin-ai': () => import('@/views/common/AiAssistantView.vue'),
}
