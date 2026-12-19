import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from '@/App.vue'
import router from './router'
import { setupStudentApi } from '@/api/registry.student'
import { useUi } from '@/stores/ui'
import '@/styles/main.css'

setupStudentApi()

const app = createApp(App)
app.use(createPinia())
app.use(router)
app.mount('#app')

const presetState = (window as any).__MPE_STATE__ as string | undefined
if (presetState) {
  const ui = useUi()
  ui.setState(presetState as any)
}

const m = window.location.search.match(/[?&]route=([^&]+)/)
const preset = (window as any).__MPE_ROUTE__ as string | undefined
if (m) router.replace(decodeURIComponent(m[1]))
else if (preset) router.replace(preset)
