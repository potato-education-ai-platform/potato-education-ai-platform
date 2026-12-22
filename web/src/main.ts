import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import { pinia } from './stores'
import { useUi } from './stores/ui'
import { useSession } from './stores/session'
import { bootstrapAuth, loadDemoAccounts, onUnauthorized } from './api/auth'
import { isAuthRole } from './data/accounts'
import './styles/main.css'
import './styles/font-scale.css'

// 401：清理登录态并跳转登录页（显示“登录已过期，请重新登录”）；
// 未登录且处于公开页面时只清理，不打断用户。
function installUnauthorizedHandler() {
  onUnauthorized(function () {
    const session = useSession(pinia)
    const wasAuthed = session.authedRole !== ''
    const previousRole = session.authedRole
    const current = router.currentRoute.value
    const metaRole = current && current.meta && typeof current.meta.role === 'string' ? current.meta.role : ''
    const queryRole = current && current.query ? current.query.role : undefined
    const onProtected = isAuthRole(metaRole)
    session.logout()
    if (current && current.path === '/login') return
    if (!wasAuthed && !onProtected && String(current && current.name) !== 'account-setup') return
    const targetRole: string = previousRole || (onProtected ? metaRole : (isAuthRole(queryRole) ? queryRole : ''))
    const query: Record<string, string> = { expired: '1' }
    if (isAuthRole(targetRole)) query.role = targetRole
    router.replace({ path: '/login', query: query }).catch(function () { /* 跳转被守卫重定向时忽略 */ })
  })
}

// 3D 视差微交互：鼠标在卡片上移动时产生极轻的透视倾斜；减少动效时停用
function registerTilt(app: ReturnType<typeof createApp>) {
  app.directive('tilt', {
    mounted(el: HTMLElement) {
      const MAX = 4
      el.classList.add('tilt')
      function off() { return document.documentElement.getAttribute('data-motion') === 'off' }
      function onMove(e: MouseEvent) {
        if (off()) { el.style.transform = ''; return }
        const r = el.getBoundingClientRect()
        const x = (e.clientX - r.left) / r.width - 0.5
        const y = (e.clientY - r.top) / r.height - 0.5
        el.style.transition = 'transform 120ms ease-out'
        el.style.transform =
          'perspective(900px) rotateX(' + (-y * MAX * 2).toFixed(2) + 'deg) rotateY(' +
          (x * MAX * 2).toFixed(2) + 'deg) translateY(-3px)'
      }
      function onLeave() {
        el.style.transition = 'transform 320ms cubic-bezier(.2,.8,.2,1)'
        el.style.transform = ''
      }
      el.addEventListener('mousemove', onMove)
      el.addEventListener('mouseleave', onLeave)
    }
  })
}

async function boot() {
  const app = createApp(App)
  app.use(pinia)
  installUnauthorizedHandler()
  // 演示 / 开发模式：先载入演示账号（仅用于登录页预填与提示），生产构建该分支被编译期移除。
  if (__DEMO_MODE__) {
    await loadDemoAccounts()
  }
  // 启动引导：demo 恢复 sessionStorage 会话；prod 先 GET /v1/auth/me 成功才 hydrateAuth。
  await bootstrapAuth()
  // 仅 mock 模式动态载入接口注册表（含各端演示数据）；正式构建不生成该 chunk。
  if (__USE_MOCK__) {
    const registry = await import('./api/registry')
    registry.setupApi()
  }
  registerTilt(app)
  app.use(router)
  app.mount('#app')

  // 验收辅助：window.__MPE_STATE__ 预设页面状态；?route=/student/home 或 window.__MPE_ROUTE__ 直接进入指定屏（仍会经过路由守卫）
  const presetState = (window as any).__MPE_STATE__ as string | undefined
  if (presetState) {
    const ui = useUi()
    ui.setState(presetState as any)
  }

  const m = window.location.search.match(/[?&]route=([^&]+)/)
  const preset = (window as any).__MPE_ROUTE__ as string | undefined
  if (m) router.replace(decodeURIComponent(m[1]))
  else if (preset) router.replace(preset)
}

void boot()
