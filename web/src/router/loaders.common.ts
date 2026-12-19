export const commonLoaders: Record<string, () => Promise<unknown>> = {
  login: () => import('@/views/common/LoginView.vue')
}
