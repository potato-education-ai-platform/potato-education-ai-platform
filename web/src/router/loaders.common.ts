export const commonLoaders: Record<string, () => Promise<unknown>> = {
  overview: () => import('@/views/common/OverviewView.vue'),
  login: () => import('@/views/common/LoginView.vue')
}
