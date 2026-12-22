/// <reference types="vite/client" />

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<{}, {}, any>
  export default component
}

// 编译期常量：由 vite.config.ts 的 define 注入，勿在运行时读取 import.meta.env。
declare const __DEMO_MODE__: boolean
declare const __USE_MOCK__: boolean
declare const __FAULT_INJECTION__: boolean
declare const __BUILD_KIND__: 'demo' | 'dev' | 'prod'
declare const __API_BASE_URL__: string

interface Window {
  /** 验收辅助：直接进入指定路由（仍经过路由守卫）。 */
  __MPE_ROUTE__?: string
  /** 验收辅助：预设页面状态（default/empty/error/loading/degraded/paid/locked）。 */
  __MPE_STATE__?: string
  /** 演示/测试加速：为 true 时 mock 延迟为 0。 */
  __MPE_FAST__?: boolean
}
