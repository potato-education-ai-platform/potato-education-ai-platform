// 正式构建扫描：npm run test:prod-scan
// 1) 执行 vite build --mode production（已存在 dist-prod 且 SCAN_SKIP_BUILD=1 时可跳过）
// 2) 递归扫描 dist-prod/**：凭据/演示账号/故障注入/mock 注册表/分块/真实接口路径
// 3) 报告写入 docs/release/qa/prod-scan.txt（及 .json），失败退出码 1
import { spawnSync } from 'node:child_process'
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
const DIST = process.env.PROD_DIST ? path.resolve(process.env.PROD_DIST) : path.join(WEB_ROOT, 'dist-prod')
const lines = []
let failed = 0
let passed = 0
const checks = []
function log(s = '') { lines.push(s); console.log(s) }
function check(name, ok, detail = '') {
  if (ok) passed++; else failed++
  checks.push({ name, ok: !!ok, detail: String(detail).slice(0, 2000) })
  log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' | ' + String(detail).replace(/\s+/g, ' ').slice(0, 300) : ''))
  return !!ok
}

function walk(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name)
    if (ent.isDirectory()) walk(p, out)
    else out.push(p)
  }
  return out
}
function isTextFile(file) {
  return /\.(html|js|mjs|cjs|css|json|svg|txt|map|webmanifest|xml)$/i.test(file)
}
function decodeUnicode(s) {
  return s.replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
}
function countOccurrences(hay, needle) {
  let n = 0, i = 0
  while (true) { const idx = hay.indexOf(needle, i); if (idx < 0) break; n++; i = idx + needle.length; if (n > 999) break }
  return n
}
function firstContext(text, needle) {
  const i = text.indexOf(needle)
  if (i < 0) return ''
  return text.slice(Math.max(0, i - 60), Math.min(text.length, i + needle.length + 60)).replace(/\s+/g, ' ')
}
function addFinding(findings, file, needle, count, ctx) {
  findings.push({ file: path.relative(DIST, file), needle, count, context: ctx })
}

// ---------- 1. 正式构建 ----------
log('马铃薯教育前端 · 正式构建（dist-prod）扫描报告')
log('时间：' + new Date().toISOString() + '（本地 ' + new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }) + '）')
log('目录：' + DIST)
log('')
const skipBuild = process.env.SCAN_SKIP_BUILD === '1' && fs.existsSync(path.join(DIST, 'index.html'))
if (!skipBuild) {
  const viteBin = path.join(WEB_ROOT, 'node_modules', 'vite', 'bin', 'vite.js')
  if (!fs.existsSync(viteBin)) { log('FATAL: 未找到 ' + viteBin + '，请先在当前副本安装依赖'); process.exit(2) }
  log('[build] vite build --mode production')
  const res = spawnSync(process.execPath, [viteBin, 'build', '--mode', 'production'], { cwd: WEB_ROOT, stdio: 'inherit', env: process.env })
  if (res.status !== 0) {
    log('RESULT: FAIL — 正式构建失败，退出码 ' + res.status)
    writeReport()
    process.exit(1)
  }
} else {
  log('[build] 跳过构建（SCAN_SKIP_BUILD=1 且已有 dist-prod/index.html）')
}
log('')

// ---------- 2. 收集产物 ----------
if (!fs.existsSync(path.join(DIST, 'index.html'))) {
  log('FATAL: 缺少 ' + path.join(DIST, 'index.html'))
  writeReport()
  process.exit(1)
}
const allFiles = walk(DIST).sort()
const rels = allFiles.map((f) => path.relative(DIST, f).split(path.sep).join('/'))
const jsFiles = allFiles.filter((f) => /\.m?js$/i.test(f))
const cssFiles = allFiles.filter((f) => /\.css$/i.test(f))
const html = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8')
log('产物文件（' + allFiles.length + ' 个）：')
for (const f of rels) log('  ' + f + '  (' + fs.statSync(path.join(DIST, f)).size + ' B)')
log('')

const texts = new Map()
for (const f of allFiles) {
  if (isTextFile(f)) {
    const raw = fs.readFileSync(f, 'utf8')
    texts.set(f, { raw, decoded: decodeUnicode(raw) })
  }
}
const allRaw = [...texts.entries()].map(([f, t]) => ({ f, text: t.raw }))
const allDecoded = [...texts.entries()].map(([f, t]) => ({ f, text: t.decoded }))
const joined = allDecoded.map((x) => x.text).join('\n')
const jsText = allDecoded.filter((x) => /\.m?js$/i.test(x.f)).map((x) => x.text).join('\n')

function scanNeedles(needles, { decoded = true } = {}) {
  const findings = []
  for (const needle of needles) {
    for (const { f, text } of decoded ? allDecoded : allRaw) {
      const c = countOccurrences(text, needle)
      if (c > 0) findings.push({ file: path.relative(DIST, f).split(path.sep).join('/'), needle, count: c, context: firstContext(text, needle) })
    }
  }
  return findings
}

// ---------- 3. 分块构建 ----------
log('== 一、分块与产物结构 ==')
check('产物包含多个 JS 文件（分块构建，非单文件内联）', jsFiles.length > 1, jsFiles.length + ' 个 JS 文件')
check('产物包含独立 CSS 文件', cssFiles.length >= 1, cssFiles.length + ' 个 CSS 文件')
const extScripts = [...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi)].map((m) => m[1])
const extStyles = [...html.matchAll(/<link\b[^>]*\brel=["']stylesheet["'][^>]*\bhref=["']([^"']+)["'][^>]*>/gi)].map((m) => m[1])
  .concat([...html.matchAll(/<link\b[^>]*\bhref=["']([^"']+)["'][^>]*\brel=["']stylesheet["'][^>]*>/gi)].map((m) => m[1]))
check('index.html 引用外部 JS（<script src>）', extScripts.length > 0, extScripts.join(', '))
check('index.html 引用外部 CSS（<link rel=stylesheet>）', extStyles.length > 0, extStyles.join(', '))
const inlineScriptLens = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1].length)
const maxInline = inlineScriptLens.reduce((a, b) => Math.max(a, b), 0)
check('index.html 无大段内联应用脚本（内联脚本最长 < 4KB）', maxInline < 4096, '最长内联脚本 ' + maxInline + ' 字符；总内联脚本 ' + inlineScriptLens.length + ' 段')
for (const ref of extScripts.concat(extStyles)) {
  const clean = ref.replace(/^\.\//, '').split(/[?#]/)[0]
  check('引用资源存在：' + ref, fs.existsSync(path.join(DIST, clean)), clean)
}
log('')

// ---------- 4. 演示凭据 ----------
log('== 二、演示凭据 / 演示账号文案 ==')
const credentialNeedles = ['STU12345', 'TEA12345', 'PAR12345', 'admin12345', '12345678', '1234567']
let credFindings = scanNeedles(credentialNeedles)
check('不含演示账号（STU12345 / TEA12345 / PAR12345）', !credFindings.some((x) => /STU12345|TEA12345|PAR12345/.test(x.needle)), credFindings.filter((x) => /STU12345|TEA12345|PAR12345/.test(x.needle)).map((x) => x.file + ':' + x.needle).join('; '))
check('不含演示初始密码（admin12345 / 12345678 / 1234567）', !credFindings.some((x) => /admin12345|12345678|1234567/.test(x.needle)), credFindings.filter((x) => /admin12345|12345678|1234567/.test(x.needle)).map((x) => x.file + ':' + x.needle).join('; '))
// 兜底：演示账号/密码片段（即使被拼接/拆分也尽量发现）
const credFragments = ['admin12345', 'STU12345', 'TEA12345', 'PAR12345', '12345678', '1234567']
for (const frag of credFragments) {
  for (const { f, text } of allRaw) {
    const c = countOccurrences(text, frag)
    if (c > 0 && !credFindings.some((x) => x.file === path.relative(DIST, f).split(path.sep).join('/') && x.needle === frag)) {
      credFindings.push({ file: path.relative(DIST, f).split(path.sep).join('/'), needle: frag, count: c, context: firstContext(text, frag) })
    }
  }
}
const demoCopyNeedles = ['本地演示账号', '演示账号']
const demoCopyFindings = scanNeedles(demoCopyNeedles)
const localDemo = demoCopyFindings.filter((x) => x.needle === '本地演示账号')
const genericDemo = demoCopyFindings.filter((x) => x.needle === '演示账号' && !/本地演示账号/.test(x.context))
check('不含「本地演示账号」文案', localDemo.length === 0, localDemo.map((x) => x.file + ' ×' + x.count + ' «' + x.context.slice(0, 100) + '»').join('; '))
check('不含「演示账号」文案（正式构建无演示账号提示）', genericDemo.length === 0, genericDemo.map((x) => x.file + ' ×' + x.count + ' «' + x.context.slice(0, 100) + '»').join('; '))
const skMatches = []
for (const { f, text } of allRaw) {
  const re = /\bsk-[A-Za-z0-9_-]{8,}/g
  let m
  while ((m = re.exec(text))) skMatches.push({ file: path.relative(DIST, f).split(path.sep).join('/'), sample: m[0].slice(0, 12) + '…' })
}
check('不含 AI Key 明文示例（sk-… 形态）', skMatches.length === 0, skMatches.slice(0, 5).map((x) => x.file + ':' + x.sample).join('; '))
if (credFindings.length) {
  log('凭据命中明细：')
  for (const x of credFindings.slice(0, 12)) log('  - ' + x.file + ' | ' + x.needle + ' ×' + x.count + ' | ' + x.context.slice(0, 140))
}
log('')

// ---------- 5. 故障注入 ----------
log('== 三、故障注入实现 ==')
const faultNeedles = ['故障注入', '__MPE_FAULT__', '__FAULT_INJECTION__', 'setFault']
const faultFindings = scanNeedles(faultNeedles)
for (const n of faultNeedles) {
  const hits = faultFindings.filter((x) => x.needle === n)
  const hint = n === 'setFault' ? '（若仅作为正式构建空实现存在，需与 pm 确认后再决定是否允许）' : ''
  check('不含故障注入关键字「' + n + '」' + hint, hits.length === 0, hits.map((x) => x.file + ' ×' + x.count + ' «' + x.context.slice(0, 100) + '»').join('; '))
}
log('')

// ---------- 6. mock 注册表与演示数据 ----------
log('== 四、mock 注册表 / 演示数据 / 模拟适配层 ==')
const mockNeedles = ['no resolver', 'mpe-mock-db-v1:', 'setupStudentApi', 'setupAiApi', 'setupTeacherApi', 'setupParentApi', 'setupAdminApi', 'resetMockDb', 'mockDbGet', 'mockDbSet', 'mockAi', 'fetchAiStatus', '模拟测试通过', '演示模拟']
// fetchAiStatus 在真实模式也需要，不能作为 mock 特征！仅登记不判定
const strictMockNeedles = ['no resolver', 'mpe-mock-db-v1:', 'setupStudentApi', 'setupAiApi', 'setupTeacherApi', 'setupParentApi', 'setupAdminApi', 'resetMockDb', 'mockDbGet', 'mockDbSet', 'mockAi', '模拟测试通过']
const mockFindings = scanNeedles(strictMockNeedles)
for (const n of strictMockNeedles) {
  const hits = mockFindings.filter((x) => x.needle === n)
  check('不含 mock/演示数据特征「' + n + '」', hits.length === 0, hits.map((x) => x.file + ' ×' + x.count + ' «' + x.context.slice(0, 100) + '»').join('; '))
}
const mockFileNames = rels.filter((r) => /(mock|demo|mockAi|registry\.ai)/i.test(r))
check('产物文件名不含 mock/demo 模块名', mockFileNames.length === 0, mockFileNames.join(', '))
// 演示数据特征（软警告→严格）：常见演示人名与模拟文案
const demoDataCandidates = ['马小薯', '马小小', '马妈妈', '王老师', '张校长']
for (const n of demoDataCandidates) {
  const hits = scanNeedles([n])
  check('不含演示数据人名「' + n + '」', hits.length === 0, hits.map((x) => x.file + ' ×' + x.count + ' «' + x.context.slice(0, 100) + '»').join('; '))
}
log('')

// ---------- 7. 真实接口路径 ----------
log('== 五、真实接口路径与请求代码 ==')
check('包含真实登录接口 /v1/auth/login', jsText.includes('/v1/auth/login'), '/v1/auth/login 出现 ' + countOccurrences(jsText, '/v1/auth/login') + ' 次')
check('包含真实会话接口 /v1/auth/me', jsText.includes('/v1/auth/me'), '/v1/auth/me 出现 ' + countOccurrences(jsText, '/v1/auth/me') + ' 次')
const aiPaths = ['/v1/ai/chat', '/v1/admin/ai/config', '/v1/ai/status', '/v1/admin/ai/key/clear', '/v1/admin/ai/test']
const aiHits = aiPaths.filter((p) => jsText.includes(p))
check('包含真实 AI 接口路径（至少一项）', aiHits.length > 0, '命中：' + aiHits.join(', '))
check('包含真实 fetch 请求实现（credentials include）', /credentials\s*:\s*["']include["']/.test(jsText), 'credentials include ' + countOccurrences(jsText, 'include') + ' 次')
check('包含 Idempotency-Key 请求头', /Idempotency-Key/i.test(jsText), 'Idempotency-Key 出现 ' + countOccurrences(jsText, 'Idempotency-Key') + ' 次')
check('不包含 mock 默认提示「no resolver」的兜底分支（真实模式走 fetch）', !jsText.includes('no resolver'), '')
log('')

// ---------- 8. 汇总 ----------
log('== 汇总 ==')
log('检查项：' + (passed + failed) + '，通过：' + passed + '，失败：' + failed)
log(failed === 0 ? 'RESULT: PASS — 正式构建产物不含演示凭据/mock/故障注入，分块且走真实接口' : 'RESULT: FAIL — 发现 ' + failed + ' 项不符合')
const reportFile = path.join(QA_DIR, 'prod-scan.txt')
fs.mkdirSync(QA_DIR, { recursive: true })
fs.writeFileSync(reportFile, lines.join('\n') + '\n')
fs.writeFileSync(path.join(QA_DIR, 'prod-scan.json'), JSON.stringify({ time: new Date().toISOString(), dist: DIST, passed, failed, checks, credentialFindings: credFindings, demoCopyFindings, faultFindings, mockFindings, files: rels }, null, 2))
console.log('\n报告：' + reportFile)
process.exit(failed === 0 ? 0 : 1)

function writeReport() {
  try {
    fs.mkdirSync(QA_DIR, { recursive: true })
    fs.writeFileSync(path.join(QA_DIR, 'prod-scan.txt'), lines.join('\n') + '\n')
  } catch { /* 忽略 */ }
}
