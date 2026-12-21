import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import { pinia } from './stores'
import { setupApi } from './api/registry'
import { useUi } from './stores/ui'
import './styles/main.css'
import './styles/font-scale.css'

setupApi()

const app = createApp(App)
app.use(pinia)
app.use(router)

// 3D 视差微交互：鼠标在卡片上移动时产生极轻的透视倾斜；减少动效时停用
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

app.mount('#app')

// 验收辅助：?route=/student/home 或 window.__MPE_ROUTE__ 直接进入指定屏（仍会经过路由守卫）
const presetState = (window as any).__MPE_STATE__ as string | undefined
if (presetState) {
  const ui = useUi()
  ui.setState(presetState as any)
}

const m = window.location.search.match(/[?&]route=([^&]+)/)
const preset = (window as any).__MPE_ROUTE__ as string | undefined
if (m) router.replace(decodeURIComponent(m[1]))
else if (preset) router.replace(preset)
