// E2E 总入口：npm run test:e2e
// 1) 自行构建演示版（vite build --mode demo；E2E_SKIP_BUILD=1 且已有 dist 可跳过）
// 2) 起本地静态 HTTP 服务指向构建产物 dist/index.html
// 3) 启动 Chromium（CHROME_PATH 可覆盖，默认 /usr/bin/chromium，--no-sandbox）
// 4) 顺序运行各 e2e 模块，汇总写 docs/release/qa/e2e-summary.{txt,json}，有失败退出码 1
import {
  ensureDemoDist, startStaticServer, launchBrowser, resolveQaDir, resolveChromium, writeJson, writeText, ensureDir, demoDistDir
} from './lib/harness.mjs'
import path from 'node:path'

const QA_DIR = resolveQaDir()
ensureDir(QA_DIR)
const WANT = (process.env.E2E_MODULES || '').split(',').map((s) => s.trim()).filter(Boolean)
const ALL = [
  { key: 'smoke', file: './smoke-screens.mjs', title: '全页面冒烟（三档视口 + 50 屏）' },
  { key: 'm0', file: './m0-flows.mjs', title: 'M0-1 / M0-2 / M0-3 界面流程' },
  { key: 'm1-m3', file: './m1-m3.mjs', title: 'M1 体验 + M3 AI 配置与入口' },
  { key: 'a11y-keyboard', file: './a11y-keyboard.mjs', title: 'axe 无障碍扫描 + 键盘走查' },
  { key: 'report-fixes', file: './report-fixes.mjs', title: '测试报告整改项：D-03/D-04/D-09/D-18/D-19/D-20/D-21/D-23' },
  { key: 'homework-flow', file: './homework-flow.mjs', title: '作业逐题文字提交：作答/校验/回执/撤回重交/批改结果 + D-19 账号留空 + axe' },
  { key: 'cleanup', file: './cleanup-features.mjs', title: '清理收尾：本地功能 + 刷新持久化 + 50 屏占位扫描' }
]
const modules = WANT.length ? ALL.filter((m) => WANT.includes(m.key)) : ALL

const lines = []
function log(s = '') { lines.push(s); console.log(s) }

let browser = null
let server = null
let results = []
try {
  const dist = ensureDemoDist()
  log('[e2e] 构建产物：' + dist)
  log('[e2e] Chromium：' + resolveChromium())
  server = await startStaticServer(dist)
  browser = await launchBrowser()
  log('[e2e] 静态服务：' + server.url)
  for (const m of modules) {
    log('')
    log('========== ' + m.key + ' · ' + m.title + ' ==========')
    const t0 = Date.now()
    try {
      const mod = await import(m.file)
      const res = await mod.default({ browser, baseUrl: server.url, qaDir: QA_DIR })
      results.push({ key: m.key, title: m.title, pass: res.pass, fail: res.fail, failures: res.failures, ms: Date.now() - t0 })
      log('[' + m.key + '] 结果：通过 ' + res.pass + ' / 失败 ' + res.fail + '（' + Math.round((Date.now() - t0) / 100) / 10 + 's）')
      if (res.fail > 0) for (const f of (res.failures || []).slice(0, 60)) log('  FAIL ' + f)
    } catch (e) {
      console.error(e)
      results.push({ key: m.key, title: m.title, pass: 0, fail: 1, failures: ['模块异常：' + (e && e.stack || e)], ms: Date.now() - t0 })
      log('[' + m.key + '] 模块异常：' + (e && e.message || e))
    }
  }
} catch (e) {
  console.error(e)
  results.push({ key: 'bootstrap', title: 'e2e 启动', pass: 0, fail: 1, failures: [String(e && e.stack || e)], ms: 0 })
  log('FATAL ' + (e && e.stack || e))
} finally {
  if (browser) await browser.close().catch(() => {})
  if (server) await server.close().catch(() => {})
}

const totalPass = results.reduce((s, r) => s + r.pass, 0)
const totalFail = results.reduce((s, r) => s + r.fail, 0)
const failedModules = results.filter((r) => r.fail > 0).map((r) => r.key)
log('')
log('========== E2E 汇总：通过 ' + totalPass + ' / 失败 ' + totalFail + (failedModules.length ? '（失败模块：' + failedModules.join(', ') + '）' : '') + ' ==========')
const stamp = new Date().toISOString()
writeJson(path.join(QA_DIR, 'e2e-summary.json'), { time: stamp, dist: demoDistDir(), chromium: resolveChromium(), totalPass, totalFail, failedModules, results })
writeText(path.join(QA_DIR, 'e2e-summary.txt'), lines.join('\n') + '\n')
console.log('e2e 汇总已写入：' + path.join(QA_DIR, 'e2e-summary.txt'))
process.exit(totalFail === 0 && results.length > 0 ? 0 : 1)
