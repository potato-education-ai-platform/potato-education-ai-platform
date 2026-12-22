import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

// 演示/模拟模式单测：__USE_MOCK__=true、故障注入开启。
export default defineConfig({
  plugins: [vue()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  define: {
    __DEMO_MODE__: 'true',
    __USE_MOCK__: 'true',
    __FAULT_INJECTION__: 'true',
    __BUILD_KIND__: JSON.stringify('dev'),
    __API_BASE_URL__: JSON.stringify('/api')
  },
  test: {
    environment: 'happy-dom',
    globals: false,
    css: false,
    restoreMocks: true,
    setupFiles: ['./tests/unit/setup.ts'],
    include: ['tests/unit/**/*.spec.ts'],
    exclude: ['tests/unit/real/**'],
    testTimeout: 15000,
    hookTimeout: 15000,
    environmentOptions: { happyDOM: { url: 'http://localhost/' } }
  }
})
