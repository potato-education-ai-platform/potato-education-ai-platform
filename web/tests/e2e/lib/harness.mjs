// E2E 共用底座：Chromium 定位、静态 HTTP 服务、演示构建、登录/导航助手、三档视口布局检查。
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

export const WEB_ROOT = path.resolve(fileURLToPath(new URL('../../..', import.meta.url)))
export const REPO_ROOT = path.resolve(WEB_ROOT, '..')

export const VIEWPORTS = [
  { name: 'desktop-1440', width: 1440, height: 900, mobile: false, font: 'base', label: '桌面 1440×900' },
  { name: 'mobile-390', width: 390, height: 844, mobile: true, font: 'base', label: '手机 390×844' },
  { name: 'mobile-390-xl', width: 390, height: 844, mobile: true, font: 'xl', label: '手机 390×844 特大字号' }
]

export const DEMO_ACCOUNTS = {
  student: { account: 'STU12345', password: '123456', newPassword: 'Stu@Pass2026' },
  teacher: { account: 'TEA12345', password: '12345678', newPassword: 'Tea@Pass2026' },
  parent: { account: 'PAR12345', password: '1234567', newPassword: 'Par@Pass2026' },
  admin: { account: 'admin', password: 'admin12345', newPassword: 'Adm@Pass2026' }
}

export const ROLE_HOME = {
  student: '/student/home', teacher: '/teacher/home', parent: '/parent/home', admin: '/admin/dashboard'
}

// 证据目录：优先 QA_OUT；否则若工作区 docs/release 存在则写工作区（在 /tmp 副本运行时也落回工作区），最后退回副本旁 docs。
export function resolveQaDir() {
  if (process.env.QA_OUT) return path.resolve(process.env.QA_OUT)
  const workspaceDocs = '/sdcard/potatoedu/frontend/docs/release'
  if (fs.existsSync(workspaceDocs)) return path.join(workspaceDocs, 'qa')
  return path.resolve(WEB_ROOT, '../docs/release/qa')
}

export function ensureDir(dir) { fs.mkdirSync(dir, { recursive: true }); return dir }

// 从单一来源 src/data/screens.ts 解析屏清单（不写死 50 条；屏数变化自动跟随）。
export function readScreens() {
  const source = fs.readFileSync(path.join(WEB_ROOT, 'src/data/screens.ts'), 'utf8')
  const re = /\{\s*id:\s*'([^']+)',\s*path:\s*'([^']+)',\s*role:\s*'([^']+)',\s*title:\s*'([^']+)'/g
  const out = []
  let m
  while ((m = re.exec(source))) out.push({ id: m[1], path: m[2], role: m[3], title: m[4] })
  return out
}

// 跨平台 Chromium：CHROME_PATH 优先，其次 /usr/bin/chromium、常见安装位置与 Playwright 缓存。
export function resolveChromium() {
  const candidates = []
  if (process.env.CHROME_PATH) candidates.push(process.env.CHROME_PATH)
  if (process.platform === 'darwin') {
    candidates.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium')
  } else if (process.platform === 'win32') {
    candidates.push('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe')
  } else {
    candidates.push('/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/snap/bin/chromium')
  }
  try {
    const cache = path.join(os.homedir(), '.cache', 'ms-playwright')
    for (const dir of fs.readdirSync(cache)) {
      if (!dir.startsWith('chromium-')) continue
      candidates.push(path.join(cache, dir, 'chrome-linux', 'chrome'), path.join(cache, dir, 'chrome-linux64', 'chrome'))
    }
  } catch { /* 没有缓存时忽略 */ }
  for (const c of candidates) { try { if (fs.existsSync(c)) return c } catch { /* 忽略 */ } }
  throw new Error('未找到 Chromium/Chrome：请设置 CHROME_PATH 环境变量（默认尝试 /usr/bin/chromium）')
}

export function demoDistDir() {
  return process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(WEB_ROOT, 'dist')
}

// 演示模式构建：测试脚本自行构建（/tmp 副本中）；E2E_SKIP_BUILD=1 且已有 dist/index.html 时可跳过。
export function ensureDemoDist() {
  const dist = demoDistDir()
  const hasDist = fs.existsSync(path.join(dist, 'index.html'))
  if (process.env.E2E_SKIP_BUILD === '1' && hasDist) return dist
  const viteBin = path.join(WEB_ROOT, 'node_modules', '.bin', 'vite')
  if (!fs.existsSync(viteBin)) throw new Error('未找到 vite（node_modules/.bin/vite），请先在当前副本安装依赖')
  const args = ['build', '--mode', 'demo']
  if (process.env.E2E_DIST) args.push('--outDir', dist)
  console.log('[e2e] 构建演示模式：vite ' + args.join(' '))
  const res = spawnSync(viteBin, args, { cwd: WEB_ROOT, stdio: 'inherit', env: process.env })
  if (res.status !== 0) throw new Error('演示模式构建失败，退出码 ' + res.status)
  if (!fs.existsSync(path.join(dist, 'index.html'))) throw new Error('演示构建完成但缺少 ' + path.join(dist, 'index.html'))
  return dist
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.map': 'application/json', '.txt': 'text/plain; charset=utf-8'
}

// 静态 HTTP 服务：指向构建产物目录（SPA 回退到 index.html；/favicon.ico 返回 204 避免假 console error）。
export async function startStaticServer(rawDir) {
  const root = path.resolve(rawDir)
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1')
      if (url.pathname === '/favicon.ico') { res.writeHead(204); res.end(); return }
      let rel = decodeURIComponent(url.pathname)
      if (rel === '/' || rel === '') rel = '/index.html'
      const abs = path.resolve(root, '.' + rel)
      if (!abs.startsWith(root + path.sep) && abs !== root) { res.writeHead(403); res.end('forbidden'); return }
      let file = abs
      let st = null
      try { st = await fsp.stat(file) } catch { /* 找不到 */ }
      if (!st || st.isDirectory()) file = path.join(root, 'index.html')
      const data = await fsp.readFile(file)
      res.writeHead(200, {
        'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'cache-control': 'no-store'
      })
      res.end(data)
    } catch (e) {
      res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' })
      res.end('server error: ' + (e && e.message))
    }
  })
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
  const port = server.address().port
  return { url: 'http://127.0.0.1:' + port, port, close: () => new Promise((resolve) => server.close(resolve)) }
}

export async function launchBrowser() {
  const executablePath = resolveChromium()
  const browser = await chromium.launch({
    executablePath, headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--mute-audio', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update', '--disable-sync']
  })
  return browser
}

// 新建隔离上下文（全新 localStorage/sessionStorage），收集 console error 与 pageerror。
export async function newContext(browser, vp, opts = {}) {
  const vpDef = typeof vp === 'string' ? VIEWPORTS.find((v) => v.name === vp) : vp
  if (!vpDef) throw new Error('未知视口：' + vp)
  const context = await browser.newContext({
    viewport: { width: vpDef.width, height: vpDef.height },
    isMobile: !!vpDef.mobile, hasTouch: !!vpDef.mobile, deviceScaleFactor: 1,
    locale: 'zh-CN', timezoneId: 'Asia/Shanghai', reducedMotion: 'no-preference'
  })
  const font = opts.font !== undefined ? opts.font : vpDef.font
  const fast = opts.fast !== undefined ? opts.fast : true
  await context.addInitScript(({ font, fast }) => {
    window.__MPE_FAST__ = fast
    try {
      if (font && font !== 'base') localStorage.setItem('mpe-font', font)
      else localStorage.removeItem('mpe-font')
    } catch (e) { /* 忽略 */ }
  }, { font, fast })
  const page = await context.newPage()
  const errors = { console: [], page: [] }
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return
    const text = msg.text()
    if (/favicon\.ico/.test(text)) return
    errors.console.push(text)
  })
  page.on('pageerror', (err) => { errors.page.push(String(err && err.stack || err)) })
  return { context, page, errors, vp: { ...vpDef, font } }
}

export function makeChecker() {
  const pass = []
  const fail = []
  function check(name, cond, extra) {
    if (cond) { pass.push({ name, extra }); console.log('PASS ' + name + (extra !== undefined && extra !== '' ? ' | ' + String(extra).slice(0, 240) : '')) }
    else { fail.push({ name, extra: extra === undefined ? '' : String(extra) }); console.log('FAIL ' + name + (extra !== undefined && extra !== '' ? ' | ' + String(extra).slice(0, 400) : '')) }
    return !!cond
  }
  return { check, pass, fail, result: () => ({ pass: pass.length, fail: fail.length, name: '' }) }
}

export async function waitHash(page, predicate, timeout = 8000) {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    const h = await page.evaluate(() => location.hash).catch(() => '')
    if (typeof predicate === 'string' ? h.startsWith(predicate) : predicate(h)) return h
    await page.waitForTimeout(80)
  }
  return await page.evaluate(() => location.hash).catch(() => '')
}

// 等待页面主体稳定：无可见骨架屏、useAsync 快速模式请求已落位。
export async function settle(page, extraMs = 180) {
  await page.waitForTimeout(extraMs)
  try {
    await page.waitForFunction(() => {
      const sk = [...document.querySelectorAll('.skeleton')].filter((el) => {
        const r = el.getBoundingClientRect(); const cs = getComputedStyle(el)
        return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'
      })
      return sk.length === 0
    }, null, { timeout: 5000 })
  } catch { /* 持续骨架屏交给具体断言记录 */ }
  await page.waitForTimeout(80)
}

async function firstVisible(page, selectors, timeout = 6000) {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    for (const sel of selectors) {
      const loc = page.locator(sel).first()
      try { if (await loc.count() > 0 && await loc.isVisible()) return loc } catch { /* 继续 */ }
    }
    await page.waitForTimeout(80)
  }
  return null
}

// 填写登录表单（保留 label/role 兜底，兼容 id 变更）。
export async function fillLoginForm(page, account, password) {
  const acc = await firstVisible(page, ['#login-account', 'input[name="account"]', 'input[autocomplete="username"]', 'input[type="text"]'])
  if (!acc) throw new Error('未找到登录账号输入框')
  await acc.fill(account)
  const pwd = await firstVisible(page, ['#login-password', 'input[name="password"]', 'input[autocomplete="current-password"]', 'input[type="password"]'])
  if (!pwd) throw new Error('未找到登录密码输入框')
  await pwd.fill(password)
}

export async function submitLogin(page) {
  const btn = await firstVisible(page, ['.login-submit', '.login-form button[type="submit"]', 'button[type="submit"]'], 1500)
  if (btn) await btn.click()
  else await page.keyboard.press('Enter')
}

export async function fillSetupForm(page, newPassword) {
  const pwd = await firstVisible(page, ['#setup-password', 'input[name="new-password"]', 'input[autocomplete="new-password"]'])
  if (!pwd) throw new Error('未找到首次设置密码输入框')
  await pwd.fill(newPassword)
  const confirm = await firstVisible(page, ['#setup-confirm', 'input[name="confirm-password"]', 'input[autocomplete="new-password"] >> nth=1'])
  if (!confirm) throw new Error('未找到确认密码输入框')
  await confirm.fill(newPassword)
}

export async function submitSetup(page) {
  const btn = await firstVisible(page, ['.setup-submit', '.setup-form button[type="submit"]', 'button[type="submit"]'], 1500)
  if (btn) await btn.click()
  else await page.keyboard.press('Enter')
}

// 四端首次登录：初始密码 → 强制进入账号设置 → 设置新密码 → 进入对应工作台。
export async function loginFirstTime(page, baseUrl, role, newPassword, accountInfo = {}) {
  const info = { ...DEMO_ACCOUNTS[role], ...accountInfo }
  const pwd = newPassword || info.newPassword
  await page.goto(baseUrl + '/#/login?role=' + role, { waitUntil: 'load' })
  await page.waitForTimeout(150)
  await fillLoginForm(page, info.account, info.password)
  await submitLogin(page)
  let h = await waitHash(page, (x) => x.includes('/account-setup') || x.startsWith('#/' + role + '/'), 8000)
  if (h.includes('/account-setup')) {
    await settle(page, 200)
    await fillSetupForm(page, pwd)
    await submitSetup(page)
    h = await waitHash(page, (x) => x.startsWith('#/' + role + '/'), 8000)
  }
  return { hash: h, password: pwd }
}

// 已有自定义密码的再次登录。
export async function loginExisting(page, baseUrl, role, account, password) {
  await page.goto(baseUrl + '/#/login?role=' + role, { waitUntil: 'load' })
  await page.waitForTimeout(150)
  await fillLoginForm(page, account, password)
  await submitLogin(page)
  return await waitHash(page, (x) => !x.startsWith('#/login') && !x.startsWith('#/account-setup'), 6000)
}

// 打开右上角账号菜单并退出登录（若出现二次确认则确认）。返回退出后的 hash。
export async function logoutViaMenu(page) {
  const trigger = await firstVisible(page, ['.topbar .user', '.topbar button[aria-haspopup="dialog"]', 'button[aria-label^="打开账号菜单"]'], 3000)
  if (!trigger) throw new Error('未找到账号菜单按钮')
  await trigger.click()
  await page.waitForTimeout(220)
  const menu = await firstVisible(page, ['.user-menu-panel', '.um-layer', '[role="dialog"]'], 2500)
  if (!menu) throw new Error('账号菜单未打开')
  let logoutBtn = await firstVisible(page, ['.um-logout-btn', '.um-foot .um-logout-btn'], 1200)
  if (!logoutBtn) {
    const byText = page.locator('.user-menu-panel button', { hasText: '退出登录' }).first()
    if (await byText.count() > 0) logoutBtn = byText
  }
  if (!logoutBtn) throw new Error('未找到退出登录按钮')
  await logoutBtn.click()
  await page.waitForTimeout(250)
  const confirm = await firstVisible(page, ['.um-confirm-ok', '.um-confirm button.btn-danger-solid', '.um-confirm button.btn-primary', '[role="alertdialog"] button.btn-primary'], 1200)
  if (confirm) { await confirm.click(); await page.waitForTimeout(450) }
  return await waitHash(page, '#/login', 6000)
}

// 通过 hash 打开一屏（SPA 内导航，不刷新）并等待稳定。
export async function gotoHashScreen(page, screenPath) {
  await page.evaluate((p) => { location.hash = '#' + p }, screenPath)
  await page.waitForFunction((p) => location.hash.startsWith('#' + p), screenPath, { timeout: 4000 }).catch(() => {})
  // 先等骨架屏消失或可见 h1 出现（上限 ~700ms），再做布局/断行检查，避免在加载骨架阶段取样。
  const start = Date.now()
  while (Date.now() - start < 700) {
    const ready = await page.evaluate(() => {
      const vis = (el) => {
        const r = el.getBoundingClientRect(); const cs = getComputedStyle(el)
        return r.width > 2 && r.height > 2 && cs.visibility !== 'hidden' && cs.display !== 'none'
      }
      const skeleton = [...document.querySelectorAll('.skeleton')].some(vis)
      const h1 = [...document.querySelectorAll('h1')].some((el) => vis(el) && (el.innerText || '').trim())
      return !skeleton && h1
    }).catch(() => false)
    if (ready) break
    await page.waitForTimeout(60)
  }
  await page.waitForTimeout(110)
}

// 整页横向溢出检查：documentElement.scrollWidth <= innerWidth + 1。
export async function layoutCheck(page) {
  return await page.evaluate(() => {
    const vw = window.innerWidth
    const doc = document.documentElement
    const offenders = []
    const clipped = (el) => {
      let p = el.parentElement
      while (p && p !== document.body && p !== document.documentElement) {
        const ox = getComputedStyle(p).overflowX
        if (ox === 'auto' || ox === 'scroll' || ox === 'hidden' || ox === 'clip') return true
        p = p.parentElement
      }
      return false
    }
    if (doc.scrollWidth > vw + 1) {
      for (const el of document.querySelectorAll('body *')) {
        const cs = getComputedStyle(el)
        if (cs.display === 'none' || cs.visibility === 'hidden') continue
        if (el.closest('.um-layer, .dialog, .toast-wrap, .overlay-backdrop, .menu, .search-suggest')) continue
        const r = el.getBoundingClientRect()
        if (r.width > 0 && r.height > 0 && (r.right > vw + 1.5 || r.left < -1.5) && !clipped(el) && cs.position !== 'fixed') {
          offenders.push({ tag: el.tagName.toLowerCase(), cls: String(el.className || '').slice(0, 80), text: (el.innerText || '').trim().slice(0, 24), left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width) })
          if (offenders.length >= 6) break
        }
      }
    }
    return { innerWidth: vw, docScrollWidth: doc.scrollWidth, bodyScrollWidth: document.body.scrollWidth, overflow: doc.scrollWidth > vw + 1, offenders }
  })
}

// 金额 / 日期异常断行检查：文本节点按垂直区间重叠聚类成行（大号数字 + 小号单位的基线差算同一行），
// 只有真正上下不重叠的多个行才判为断行；只评估自身直接承载金额/日期文本且字号统一的节点。
export async function wrapCheck(page) {
  return await page.evaluate(() => {
    const out = []
    const moneyFull = /^[¥￥]?\s?[\d,]+(?:\.\d+)?\s*(?:元|万元|万|%|分)?$/
    const moneyPart = /[¥￥]\s?[\d,]+(?:\.\d+)?|\d[\d,]*(?:\.\d+)?\s*(?:元|万元)/
    const dateFull = /^(?:\d{4}-\d{2}-\d{2}|\d{1,2}-\d{2}|\d{1,2}\/\d{1,2}|\d{2}:\d{2}(?::\d{2})?|\d{1,2}月\d{1,2}日)(?:\s*(?:-|~|至|—)\s*(?:\d{1,2}-\d{2}|\d{2}:\d{2}(?::\d{2})?|\d{1,2}月\d{1,2}日))?$/
    const sels = '.stat-value, .stat, .num, td, .cell-sub, .cell-num, .tl-time, .tl-row, .item-meta, .meta, .amount, .price, .money, .fee, .tag, .msg-day, .bar-labels, .lc-labels, span, b, strong, small, p, div'
    const isVisible = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 1 && r.height > 1 && cs.display !== 'none' && cs.visibility !== 'hidden' }
    const moneyLike = (s) => moneyFull.test(s) || (moneyPart.test(s) && s.replace(/[¥￥\d,.\s元万元%分]/g, '').length <= 3)
    const dateLike = (s) => dateFull.test(s)
    const inlineDisplays = new Set(['inline', 'inline-block', 'inline-flex'])
    for (const el of document.querySelectorAll(sels)) {
      if (!isVisible(el)) continue
      if (el.closest('script, style, .um-layer, .dialog, .toast-wrap, svg, [aria-hidden="true"]')) continue
      const text = (el.innerText || '').trim().replace(/\s+/g, ' ')
      if (!text || text.length > 28) continue
      const isMoney = moneyLike(text)
      const isDate = dateLike(text)
      if (!isMoney && !isDate) continue
      // 只检查自身直接承载金额/日期文本的节点；容器（直接文本是标签/标题）交给对应子节点评估
      const directText = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => n.textContent.trim()).join(' ').replace(/\s+/g, ' ')
      if (!directText || directText.length > 28) continue
      const childWithText = [...el.children].filter((c) => (c.innerText || '').trim())
      const childTextLen = childWithText.reduce((s, c) => s + (c.innerText || '').trim().length, 0)
      const directAnchor = moneyLike(directText) || dateLike(directText) || /^[¥￥]$/.test(directText)
      if (!directAnchor) continue
      if (childTextLen > 0 && !/^[¥￥]$/.test(directText) && childTextLen > 4) continue
      // 跳过包含块级/异布局子元素的容器（字号/布局不统一的混排由子元素各自评估）
      let mixedLayout = false
      for (const ch of childWithText) { if (!inlineDisplays.has(getComputedStyle(ch).display)) { mixedLayout = true; break } }
      if (mixedLayout) continue
      // 收集文本节点的行框矩形，按垂直区间重叠聚类成行
      const rects = []
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      let node
      while ((node = walker.nextNode())) {
        if (!node.textContent || !node.textContent.trim()) continue
        const range = document.createRange()
        range.selectNodeContents(node)
        for (const r of range.getClientRects()) {
          if (r.width > 0.5 && r.height > 0.5) rects.push({ top: r.top, bottom: r.bottom, height: r.height })
        }
      }
      if (!rects.length) continue
      rects.sort((a, b) => a.top - b.top)
      const bands = []
      for (const r of rects) {
        let merged = false
        for (const b of bands) {
          const overlap = Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top)
          const minH = Math.min(r.height, b.height)
          // 垂直区间重叠或顶部相差小于较小高度的一半 → 同一行（大号数字 + 小号单位/基线差）
          if (overlap > 0 || Math.abs(r.top - b.top) < minH / 2) {
            b.top = Math.min(b.top, r.top); b.bottom = Math.max(b.bottom, r.bottom); b.height = b.bottom - b.top
            merged = true
            break
          }
        }
        if (!merged) bands.push({ top: r.top, bottom: r.bottom, height: r.height })
      }
      if (bands.length > 1) out.push({ text, cls: String(el.className || '').slice(0, 60), tag: el.tagName.toLowerCase(), lines: bands.length })
    }
    return out.slice(0, 20)
  })
}

// axe-core 注入与扫描（serious + critical 必须为 0）。axePath 由调用方 createRequire 解析。
export async function runAxe(page, axePath) {
  await page.addScriptTag({ path: axePath })
  await page.waitForFunction(() => typeof window.axe !== 'undefined', null, { timeout: 5000 })
  return await page.evaluate(async () => {
    const result = await window.axe.run(document, {
      resultTypes: ['violations'],
      reporter: 'v2',
      rules: {
        // 区域需要 lang、页面需标题等均已覆盖；不跳过任何 AA 规则
      }
    })
    const summarize = (v) => ({
      id: v.id, impact: v.impact, help: v.help, helpUrl: v.helpUrl,
      nodes: (v.nodes || []).slice(0, 4).map((n) => ({ target: n.target, html: String(n.html || '').slice(0, 160), summary: String(n.failureSummary || '').slice(0, 200) })),
      nodeCount: (v.nodes || []).length
    })
    const violations = (result.violations || []).map(summarize)
    return {
      violations,
      seriousCritical: violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
      total: violations.length,
      url: location.href
    }
  })
}

export async function screenshot(page, qaDir, name, opts = {}) {
  const dir = ensureDir(path.join(qaDir, 'screenshots'))
  const file = path.join(dir, name.endsWith('.png') ? name : name + '.png')
  await page.screenshot({ path: file, ...opts }).catch(() => {})
  return file
}

export function writeText(file, text) { ensureDir(path.dirname(file)); fs.writeFileSync(file, text) }
export function writeJson(file, data) { ensureDir(path.dirname(file)); fs.writeFileSync(file, JSON.stringify(data, null, 2)) }
