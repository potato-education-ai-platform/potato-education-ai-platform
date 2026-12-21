import { createPinia } from 'pinia'

// 单一 Pinia 实例：main.ts 安装，路由守卫在同一次应用启动内复用，避免守卫拿不到已安装的 store。
export const pinia = createPinia()
