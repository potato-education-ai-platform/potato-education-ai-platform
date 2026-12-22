// 零依赖浏览器自动化底座：静态服务 + Chrome DevTools Protocol + 常用断言辅助
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// 跨平台 Chromium 定位：优先 CHROME_PATH 环境变量，其次各平台常见安装路径与 Playwright 缓存。
function resolveChrome() {
  const fromEnv = process.env.CHROME_PATH
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv
  const candidates = []
  if (process.platform === 'darwin') {
    candidates.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium')
  } else if (process.platform === 'win32') {
    candidates.push(
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
    )
  } else {
    candidates.push('/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/snap/bin/chromium')
  }
  try {
    const cache = path.join(os.homedir(), '.cache', 'ms-playwright')
    for (const dir of fs.readdirSync(cache)) {
      if (!dir.startsWith('chromium-')) continue
      candidates.push(path.join(cache, dir, 'chrome-linux', 'chrome'), path.join(cache, dir, 'chrome-linux64', 'chrome'))
    }
  } catch (e) { /* 无 Playwright 缓存时忽略 */ }
  for (const c of candidates) { try { if (fs.existsSync(c)) return c } catch (e) { /* 忽略 */ } }
  return fromEnv || candidates[0]
}

export const CHROME = resolveChrome()
export const ROOT = path.resolve(fileURLToPath(new URL('../../..', import.meta.url)))
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export async function startStaticServer(fileOrDir) {
  const abs = path.resolve(fileOrDir)
  const stat = await fsp.stat(abs)
  const file = stat.isDirectory() ? path.join(abs, 'index.html') : abs
  const html = await fsp.readFile(file)
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
    res.end(html)
  })
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
  const port = server.address().port
  return { url: 'http://127.0.0.1:' + port + '/', port, close: () => new Promise((resolve) => server.close(resolve)) }
}

export async function launchBrowser({ width = 1440, height = 900, mobile = false, profilePrefix = 'mpe-cdp' } = {}) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), profilePrefix + '-'))
  const port = 9400 + Math.floor(Math.random() * 1200)
  const child = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', '--no-first-run',
    '--no-default-browser-check', '--disable-extensions', '--mute-audio', '--disable-background-networking',
    '--disable-component-update', '--disable-sync', '--metrics-recording-only',
    '--remote-debugging-port=' + port, '--user-data-dir=' + profile,
    '--window-size=' + width + ',' + height, 'about:blank'
  ], { stdio: 'ignore' })
  let ready = false
  for (let i = 0; i < 120; i++) {
    try { const r = await fetch('http://127.0.0.1:' + port + '/json/version'); if (r.ok) { ready = true; break } } catch {}
    await sleep(150)
  }
  if (!ready) { try { child.kill() } catch {}; throw new Error('Chrome 调试端口未就绪') }
  const target = await (await fetch('http://127.0.0.1:' + port + '/json/new?about:blank', { method: 'PUT' })).json()
  const page = new CdpPage(target.webSocketDebuggerUrl, { width, height, mobile })
  await page.connect()
  return {
    page, chrome: child, profile, port,
    async close() {
      try { await page.send('Browser.close') } catch {}
      try { page.ws.close() } catch {}
      try { child.kill() } catch {}
      for (let i = 0; i < 15; i++) { try { fs.rmSync(profile, { recursive: true, force: true }); break } catch { await sleep(120) } }
    }
  }
}

export class CdpPage {
  constructor(wsUrl, { width, height, mobile, touch = mobile }) {
    this.wsUrl = wsUrl; this.width = width; this.height = height; this.mobile = mobile; this.touch = touch;
    this.ws = null; this.seq = 0; this.pending = new Map(); this.events = []; this.consoleErrors = []; this.pageErrors = [];
  }
  connect() {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl); this.ws = ws
      ws.addEventListener('open', async () => {
        ws.addEventListener('message', (ev) => this._onMessage(ev))
        try {
          await this.send('Page.enable'); await this.send('Runtime.enable'); await this.send('Log.enable')
          await this.send('Emulation.setDeviceMetricsOverride', { width: this.width, height: this.height, deviceScaleFactor: 1, mobile: !!this.mobile })
          if (this.touch) await this.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
          resolve()
        } catch (e) { reject(e) }
      }, { once: true })
      ws.addEventListener('error', reject, { once: true })
    })
  }
  _onMessage(ev) {
    let msg; try { msg = JSON.parse(ev.data) } catch { return }
    if (msg.id) {
      const p = this.pending.get(msg.id); if (!p) return
      this.pending.delete(msg.id)
      msg.error ? p.reject(new Error(p.method + ': ' + JSON.stringify(msg.error))) : p.resolve(msg.result)
      return
    }
    if (msg.method === 'Runtime.exceptionThrown') this.pageErrors.push(msg.params.exceptionDetails?.text || JSON.stringify(msg.params))
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') this.consoleErrors.push((msg.params.args || []).map(a => a.value ?? a.description ?? '').join(' '))
    if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') this.consoleErrors.push(msg.params.entry.text)
    if (msg.method === 'Page.javascriptDialogOpening') { this.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {}) }
    this.events.push(msg)
  }
  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++this.seq; this.pending.set(id, { resolve, reject, method })
      try { this.ws.send(JSON.stringify({ id, method, params })) } catch (e) { this.pending.delete(id); reject(e) }
    })
  }
  async setViewport(width, height, { mobile = width < 600, touch = mobile } = {}) {
    this.width = width; this.height = height; this.mobile = mobile
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: mobile })
    await this.send('Emulation.setTouchEmulationEnabled', { enabled: !!touch, maxTouchPoints: touch ? 5 : 1 })
  }
  async goto(url, waitMs = 900) {
    await this.send('Page.navigate', { url }); await sleep(waitMs); await this.waitReady()
  }
  async reload(waitMs = 800) { await this.send('Page.reload', { ignoreCache: true }); await sleep(waitMs); await this.waitReady() }
  async waitReady(timeoutMs = 4000) {
    const start = Date.now()
    while (Date.now() - start < timeoutMs) {
      try { const r = await this.evaluate("document.readyState === 'complete' && !!document.querySelector('#app')"); if (r) return true } catch {}
      await sleep(80)
    }
    return false
  }
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true })
    if (r.exceptionDetails) throw new Error('Eval 失败: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text || JSON.stringify(r.exceptionDetails)))
    return r.result.value
  }
  async evaluate(fn, ...args) {
    const src = '(' + fn.toString() + ').apply(null, ' + JSON.stringify(args) + ')'
    return this.eval(src)
  }
  async waitFor(expression, { timeout = 5000, interval = 100, label = '' } = {}) {
    const start = Date.now(); let last
    while (Date.now() - start < timeout) {
      try { const v = typeof expression === 'function' ? await this.evaluate(expression) : await this.eval(expression); if (v) return v; last = v } catch (e) { last = e.message }
      await sleep(interval)
    }
    throw new Error('waitFor 超时' + (label ? ' [' + label + ']' : '') + ' last=' + JSON.stringify(last))
  }
  async waitForText(text, options = {}) {
    return this.waitFor((t) => document.body && document.body.innerText.includes(t), text, { label: text, ...options }).catch(async () => {
      // 重新以字符串形式执行，兼容 evaluate 仅接受无参函数的情况
      const escaped = JSON.stringify(text)
      return this.waitFor('document.body && document.body.innerText.includes(' + escaped + ')', { label: text, ...options })
    })
  }
  async click(selector) {
    const pos = await this.eval("(() => { const el = document.querySelector(" + JSON.stringify(selector) + "); if (!el) return null; el.scrollIntoView({block:'center', inline:'center', behavior:'instant'}); const r = el.getBoundingClientRect(); return {x: r.left + r.width/2, y: r.top + r.height/2, w: r.width, h: r.height}; })()")
    if (!pos) throw new Error('click: 未找到元素 ' + selector)
    if (pos.w === 0 || pos.h === 0) throw new Error('click: 元素不可见 ' + selector)
    await this.clickAt(pos.x, pos.y)
    await sleep(140)
    return pos
  }
  async clickAt(x, y, options = {}) {
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: options.button || 'left', clickCount: 1 })
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: options.button || 'left', clickCount: 1 })
  }
  async clickText(text, selector = 'button, a, [role=button], [role=menuitem]') {
    const pos = await this.eval("(() => { const nodes = [...document.querySelectorAll(" + JSON.stringify(selector) + ")]; const el = nodes.find(n => (n.innerText || n.textContent || '').trim().includes(" + JSON.stringify(text) + ")); if (!el) return null; el.scrollIntoView({block:'center', inline:'center', behavior:'instant'}); const r = el.getBoundingClientRect(); return {x: r.left + r.width/2, y: r.top + r.height/2, w: r.width, h: r.height}; })()")
    if (!pos) throw new Error('clickText: 未找到文本按钮 ' + text)
    await this.clickAt(pos.x, pos.y); await sleep(160); return pos
  }
  async fill(selector, value) {
    const ok = await this.eval("(() => { const el = document.querySelector(" + JSON.stringify(selector) + "); if (!el) return false; const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set; if (setter) setter.call(el, " + JSON.stringify(value) + "); else el.value = " + JSON.stringify(value) + "; el.dispatchEvent(new Event('input', {bubbles:true})); el.dispatchEvent(new Event('change', {bubbles:true})); return true; })()")
    if (!ok) throw new Error('fill: 未找到输入框 ' + selector)
    await sleep(60)
  }
  async press(key) {
    const map = { Enter: 13, Escape: 27, Tab: 9, Space: 32, ArrowDown: 40, ArrowUp: 38, ArrowLeft: 37, ArrowRight: 39, Home: 36, End: 35, Backspace: 8 }
    const code = map[key] || (key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0)
    const base = { key, code: key === ' ' ? 'Space' : key, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code }
    if (key === 'Tab') { await this.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, modifiers: 0 }); await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }) }
    else { await this.send('Input.dispatchKeyEvent', { type: 'keyDown', ...base, text: key === 'Enter' ? '\r' : undefined }); await this.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base }) }
    await sleep(120)
  }
  async enterText(text) { await this.send('Input.insertText', { text }); await sleep(100) }
  async uploadFile(selector, files) {
    const doc = await this.send('DOM.getDocument', { depth: -1, pierce: true })
    const q = await this.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector })
    if (!q.nodeId) throw new Error('uploadFile: 未找到 ' + selector)
    await this.send('DOM.setFileInputFiles', { nodeId: q.nodeId, files: files.map(f => path.resolve(f)) })
    await sleep(300)
  }
  async route() { return this.eval('location.hash') }
  async setHash(hash) { await this.eval('location.hash = ' + JSON.stringify(hash)); await sleep(450) }
  async screenshot(file, { fullPage = false } = {}) {
    const opts = { format: 'png', fromSurface: true }
    if (fullPage) { const m = await this.send('Page.getLayoutMetrics'); const s = m.cssContentSize || m.contentSize; opts.clip = { x: 0, y: 0, width: Math.ceil(s.width), height: Math.ceil(Math.min(s.height, 6000)), scale: 1 }; opts.captureBeyondViewport = true }
    const shot = await this.send('Page.captureScreenshot', opts)
    await fsp.mkdir(path.dirname(path.resolve(file)), { recursive: true })
    await fsp.writeFile(path.resolve(file), Buffer.from(shot.data, 'base64'))
    return path.resolve(file)
  }
  async clearStorage() { await this.eval('try { localStorage.clear(); sessionStorage.clear() } catch (e) {}') }
  async storage() { return this.eval('JSON.stringify({local: {...localStorage}, session: {...sessionStorage}}).replace(/data:image[^"}]+/g, m => m.slice(0, 40) + "…")').then(JSON.parse) }
  clearErrors() { this.consoleErrors.length = 0; this.pageErrors.length = 0 }
}
