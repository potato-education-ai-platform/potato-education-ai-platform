import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

// 正式/真实模式单测：__USE_MOCK__=false、__FAULT_INJECTION__=false、__DEMO_MODE__=false。
// 覆盖 http.ts 的 fetch/超时/取消/401 语义与 setFault 在正式构建中的 no-op。
export default defineConfig({
  plugins: [vue()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  define: {
    __DEMO_MODE__: 'false',
    __USE_MOCK__: 'false',
    __FAULT_INJECTION__: 'false',
    __BUILD_KIND__: JSON.stringify('prod'),
    __API_BASE_URL__: JSON.stringify('/api')
  },
  test: {
    environment: 'happy-dom',
    globals: false,
    css: false,
    restoreMocks: true,
    setupFiles: ['./tests/unit/setup.ts'],
    include: ['tests/unit/real/**/*.spec.ts'],
    testTimeout: 15000,
    hookTimeout: 15000,
    environmentOptions: { happyDOM: { url: 'http://localhost/' } }
  }
})
