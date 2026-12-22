import { defineConfig, loadEnv } from 'vite'
import { fileURLToPath, URL } from 'node:url'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { fontScalePostcss } from './build/fontScalePostcss.mjs'

function envFlag(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback
  const v = String(value).trim().toLowerCase()
  if (v === 'true' || v === '1') return true
  if (v === 'false' || v === '0') return false
  return fallback
}

// 双构建：
// - demo（vite build --mode demo / npm run build）：单文件离线演示版，outDir dist，含演示账号与 mock；
// - production（vite build --mode production / npm run build:prod）：分块正式版，outDir dist-prod，
//   强制关闭 demo / mock / fault-injection（忽略环境变量），不打包演示账号、mock 注册表与演示数据；
// - dev（vite / vite serve）：默认 demo=true / useMock=true / faultInjection=true，可用环境变量覆盖。
export default defineConfig(function ({ mode, command }) {
  const rootDir = fileURLToPath(new URL('.', import.meta.url))
  const env = loadEnv(mode, rootDir, '')
  const isProd = mode === 'production'
  const isDemo = mode === 'demo'
  const isDevLike = !isProd && !isDemo
  const isServe = command === 'serve'

  // demo / prod 构建忽略环境变量开关；仅 dev（以及非 demo/prod 的自定义 mode）允许覆盖。
  const demoMode = isProd ? false : isDemo ? true : envFlag(env.VITE_DEMO_MODE, true)
  const useMock = isProd ? false : isDemo ? true : envFlag(env.VITE_USE_MOCK, true)
  const faultInjection = isProd ? false : isDemo ? true : envFlag(env.VITE_ENABLE_FAULT_INJECTION, true)
  const buildKind = isProd ? 'prod' : isDemo ? 'demo' : 'dev'
  const rawBase = typeof env.VITE_API_BASE_URL === 'string' ? env.VITE_API_BASE_URL.trim() : ''
  const apiBaseUrl = rawBase || '/api'
  void isDevLike
  void isServe

  const define = {
    __DEMO_MODE__: JSON.stringify(demoMode),
    __USE_MOCK__: JSON.stringify(useMock),
    __FAULT_INJECTION__: JSON.stringify(faultInjection),
    __BUILD_KIND__: JSON.stringify(buildKind),
    __API_BASE_URL__: JSON.stringify(apiBaseUrl)
  }

  const render = {
    base: './',
    define: define,
    plugins: isProd || (isServe && !isDemo)
      ? [vue(), tailwindcss()]
      : [vue(), tailwindcss(), viteSingleFile()],
    css: {
      postcss: {
        plugins: [fontScalePostcss()]
      }
    },
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url))
      }
    }
  }

  if (isProd) {
    return {
      ...render,
      build: {
        target: 'es2020',
        outDir: 'dist-prod',
        cssCodeSplit: true,
        assetsInlineLimit: 0,
        chunkSizeWarningLimit: 8000,
        emptyOutDir: true
      }
    }
  }

  // demo / dev：保持原有单文件离线构建口径
  return {
    ...render,
    build: {
      target: 'es2020',
      outDir: 'dist',
      cssCodeSplit: false,
      assetsInlineLimit: 100000000,
      chunkSizeWarningLimit: 8000,
      emptyOutDir: true
    }
  }
})
