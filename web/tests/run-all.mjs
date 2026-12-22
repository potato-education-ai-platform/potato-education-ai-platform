// 一键全量验收：npm run test:all（可在任意 /tmp 副本运行）
// 1) 单元测试（vitest mock + real 两套配置）
// 2) 演示构建（vite build --mode demo → dist）并做演示产物扫描（演示账号/标注存在、无真实密钥；若存在仓库根 index.html 则校验与 dist/index.html 一致）
// 3) E2E（复用上一步构建，E2E_SKIP_BUILD=1）
// 4) 正式构建 + prod 扫描（dist-prod）
// 汇总写入 docs/release/qa/run-all.txt 与 run-all.json；任一步失败退出码 1
import { spawnSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const WEB_ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)))
function qaDir() {
  if (process.env.QA_OUT) return path.resolve(process.env.QA_OUT)
  const workspaceDocs = '/sdcard/potatoedu/frontend/docs/release'
  if (fs.existsSync(workspaceDocs)) return path.join(workspaceDocs, 'qa')
  return path.resolve(WEB_ROOT, '../docs/release/qa')
}
const QA_DIR = qaDir()
fs.mkdirSync(QA_DIR, { recursive: true })
const lines = []
function log(s = '') { lines.push(s); console.log(s) }

const steps = []
function runStep(name, args, { shell = false, env = {} } = {}) {
  log('')
  log('========== ' + name + ' ==========')
  log('$ ' + args.join(' '))
  const t0 = Date.now()
  return new Promise((resolve) => {
    const child = spawn(args[0], args.slice(1), { cwd: WEB_ROOT, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    const onData = (buf) => { const s = buf.toString(); out += s; process.stdout.write(s) }
    child.stdout.on('data', onData)
    child.stderr.on('data', onData)
    child.on('close', (code) => {
      const ms = Date.now() - t0
      const ok = code === 0
      steps.push({ name, command: args.join(' '), exitCode: code, ok, ms })
      log('[' + name + '] ' + (ok ? 'PASS' : 'FAIL') + ' exit=' + code + '（' + Math.round(ms / 100) / 10 + 's）')
      resolve({ ok, code, out, ms })
    })
    child.on('error', (e) => {
      steps.push({ name, command: args.join(' '), exitCode: -1, ok: false, ms: Date.now() - t0, error: String(e) })
      log('[' + name + '] ERROR ' + e)
      resolve({ ok: false, code: -1, out: String(e), ms: Date.now() - t0 })
    })
  })
}

const tStart = Date.now()
log('马铃薯教育前端 · 全量验收（test:all）')
log('时间：' + new Date().toISOString() + '（本地 ' + new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }) + '）')
log('工作副本：' + WEB_ROOT)
log('证据目录：' + QA_DIR)

const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx'
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'

// 1) 单元测试
let unitOk = true
if (process.env.SKIP_UNIT !== '1') {
  const unit = await runStep('unit（vitest 模拟模式 + 真实模式）', [npm, 'run', 'test:unit'])
  unitOk = unit.ok
} else { log('[unit] SKIP_UNIT=1 跳过'); steps.push({ name: 'unit', skipped: true, ok: true }) }

// 2) 演示构建
const buildDemo = await runStep('build:demo（演示单文件构建）', [npm, 'run', 'build'])
let demoScanOk = false
if (buildDemo.ok) {
  log('')
  log('========== demo 构建产物扫描 ==========')
  const distFile = path.join(WEB_ROOT, 'dist', 'index.html')
  const rootFile = path.resolve(WEB_ROOT, '../index.html')
  const demoChecks = []
  const add = (name, ok, detail = '') => { demoChecks.push({ name, ok, detail }); log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' | ' + detail : '')) }
  let html = ''
  try { html = fs.readFileSync(distFile, 'utf8') } catch (e) { log('FATAL 缺少 ' + distFile) }
  add('web/dist/index.html 存在且非空', html.length > 100000, html.length + ' 字符')
  add('演示产物包含演示账号（STU12345 / admin12345）', html.includes('STU12345') && html.includes('admin12345'))
  add('演示产物包含体验账号/初始密码提示（不含占位或真实密钥）', /体验账号|体验环境|纯前端体验|初始密码|演示账号|本地演示/.test(html))
  add('演示产物不含真实 AI Key 明文（sk-… 长串）', !/\bsk-[A-Za-z0-9_-]{16,}/.test(html), (html.match(/\bsk-[A-Za-z0-9_-]{16,}/) || [''])[0])
  add('演示产物包含故障注入/演示 mock（仅演示构建允许）', /__MPE_FAULT__|故障注入|setFault|mpe-mock-db-v1:/.test(html))
  if (fs.existsSync(rootFile)) {
    const rootHtml = fs.readFileSync(rootFile, 'utf8')
    add('仓库根 index.html 与 web/dist/index.html 一致', rootHtml === html, 'root=' + rootHtml.length + 'B dist=' + html.length + 'B')
    if (rootHtml !== html) log('  ! 根 index.html 需由 pm 从 web/dist/index.html 同步（tests-qa 不改根 index.html）')
  } else {
    log('SKIP 仓库根 index.html（当前副本未包含仓库根；pm 在主仓库校验一致）')
    demoChecks.push({ name: '根 index.html 一致性（副本跳过）', ok: true, skipped: true })
  }
  steps.push({ name: 'demo-scan', ok: demoChecks.every((c) => c.ok), checks: demoChecks })
  demoScanOk = demoChecks.every((c) => c.ok)
} else {
  steps.push({ name: 'demo-scan', ok: false, detail: '演示构建失败，未扫描' })
}

// 3) E2E（复用已构建 dist）
let e2eOk = false
if (buildDemo.ok && process.env.SKIP_E2E !== '1') {
  const e2e = await runStep('e2e（全页面/M0/M1+M3/axe+键盘）', [process.execPath, 'tests/e2e/run-all.mjs'], { env: { E2E_SKIP_BUILD: '1', QA_OUT: QA_DIR } })
  e2eOk = e2e.ok
} else {
  log('[e2e] 跳过（构建失败或 SKIP_E2E=1）')
  steps.push({ name: 'e2e', skipped: true, ok: false })
}

// 4) 正式构建 + prod 扫描
let prodOk = false
if (process.env.SKIP_PROD !== '1') {
  const prod = await runStep('prod-scan（正式构建 + dist-prod 扫描）', [process.execPath, 'tests/prod-scan.mjs'], { env: { QA_OUT: QA_DIR } })
  prodOk = prod.ok
} else { log('[prod-scan] SKIP_PROD=1 跳过'); steps.push({ name: 'prod-scan', skipped: true, ok: false }) }

const allOk = unitOk && buildDemo.ok && demoScanOk && e2eOk && prodOk
log('')
log('========== test:all 汇总（' + Math.round((Date.now() - tStart) / 1000) + 's）==========')
for (const s of steps) log((s.ok ? 'PASS ' : 'FAIL ') + s.name + (s.skipped ? '（跳过）' : ''))
log('RESULT: ' + (allOk ? 'PASS' : 'FAIL'))
fs.writeFileSync(path.join(QA_DIR, 'run-all.txt'), lines.join('\n') + '\n')
fs.writeFileSync(path.join(QA_DIR, 'run-all.json'), JSON.stringify({ time: new Date().toISOString(), webRoot: WEB_ROOT, qaDir: QA_DIR, allOk, steps }, null, 2))
console.log('\n汇总：' + path.join(QA_DIR, 'run-all.txt'))
process.exit(allOk ? 0 : 1)
