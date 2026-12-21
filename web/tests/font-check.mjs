import { startStaticServer, launchBrowser, sleep, ROOT } from './lib/cdp.mjs'
import path from 'node:path'; import fs from 'node:fs'
const out = path.join(ROOT, 'docs/qa/font-check'); fs.mkdirSync(out, { recursive: true })
const server = await startStaticServer(process.env.BUILD || path.join(ROOT, 'web/tests/.dist-current/index.html'))
const browser = await launchBrowser({ width: 390, height: 844, mobile: true })
const { page } = browser
async function setFontScale(f) { await page.eval("document.documentElement.setAttribute('data-font', " + JSON.stringify(f) + ")"); await sleep(260) }
async function measure() {
  return await page.evaluate(() => {
    const pick = (sel) => { const el = document.querySelector(sel); if (!el) return null; const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return { fs: parseFloat(cs.fontSize), text: (el.innerText || '').trim().slice(0, 20), w: Math.round(r.width), h: Math.round(r.height), over: el.scrollWidth > el.clientWidth + 1, rectRight: Math.round(r.right) } }
    return {
      h1: pick('.page-head h1, h1'), sub: pick('.page-head .sub, .page-head p'), h3: pick('.card-head h3, .card-head h2'), cardText: pick('.card-body p, .card-body .hint, .card-body'), statValue: pick('.stat-value'), btn: pick('.btn-primary, .btn'), bottomLabel: pick('.bottom-nav a span'), topUser: pick('.topbar .user-text b'), tag: pick('.tag'), input: pick('.input'),
      docOverflow: document.documentElement.scrollWidth - innerWidth, bodyOverflow: document.body.scrollWidth - innerWidth
    }
  })
}
try {
  await page.goto(server.url, 800); await page.clearStorage()
  await page.goto(server.url + '#/login?role=student', 700)
  // login screenshot per scale on public page later; first enter workbench
  await page.fill('#login-account', 'STU12345'); await page.fill('#login-password', '123456'); await page.click('.login-submit'); await sleep(700)
  await page.fill('#setup-password', 'NewPass123'); await page.fill('#setup-confirm', 'NewPass123'); await page.click('.setup-submit'); await sleep(1000)
  console.log('route', await page.route())
  const results = {}
  for (const f of ['base','lg','xl']) {
    await setFontScale(f)
    const home = await measure()
    await page.screenshot(path.join(out, 'home-390-' + f + '.png'))
    await page.click('.topbar .user'); await sleep(300)
    const menu = await page.evaluate(() => { const p = document.querySelector('.user-menu-panel')?.getBoundingClientRect(); const sc = document.querySelector('.um-scroll'); const q = (sel) => { const el = document.querySelector(sel); if (!el) return null; const cs = getComputedStyle(el); return { fs: parseFloat(cs.fontSize), text: (el.innerText || '').trim().slice(0, 24), over: el.scrollWidth > el.clientWidth + 1, right: Math.round(el.getBoundingClientRect().right) } }; return { panel: p ? { x:p.x, y:p.y, w:p.width, h:p.height, bottom:p.bottom } : null, scroll: sc ? { top: sc.scrollTop, sh: sc.scrollHeight, ch: sc.clientHeight } : null, title: q('.um-title'), item: q('.um-item-copy b'), itemSmall: q('.um-item-copy small'), secLabel: q('.um-section-head h3'), seg: q('.um-seg button'), logout: q('.um-logout-btn'), switchBtn: q('.um-switch-btn'), overflowX: document.documentElement.scrollWidth - innerWidth } })
    await page.screenshot(path.join(out, 'menu-390-' + f + '.png'))
    await page.eval("document.querySelector('.um-close')?.click()"); await sleep(200)
    results[f] = { home, menu }
  }
  console.log(JSON.stringify(results, null, 2))
  // UI click test: set lg via menu and reload persistence
  await page.click('.topbar .user'); await sleep(250); await page.evaluate(() => [...document.querySelectorAll('.um-seg button')].find(b => b.innerText.trim() === '大')?.click()); await sleep(250)
  console.log('after click lg attr=', await page.eval("document.documentElement.getAttribute('data-font')"), 'font-size=', await page.evaluate(() => getComputedStyle(document.querySelector('.page-head h1, h1')).fontSize))
  await page.reload(800); await sleep(700)
  console.log('after reload attr=', await page.eval("document.documentElement.getAttribute('data-font')"), 'store=', await page.eval("localStorage.getItem('mpe-font')"), 'h1=', await page.evaluate(() => { const e = document.querySelector('.page-head h1, h1'); return e ? getComputedStyle(e).fontSize : null }))
  // login and public page screenshots at xl
  await page.evaluate(() => { localStorage.removeItem('mpe-font'); }); await page.setHash('#/login');
  await page.click('.topbar .user'); await sleep(250);
  // use logout confirm
  await page.click('.um-logout-btn'); await sleep(200); await page.click('.um-confirm-ok'); await sleep(700)
  await setFontScale('xl'); await page.screenshot(path.join(out, 'login-390-xl.png'))
  await setFontScale('base'); await page.setHash('#/'); await sleep(500); await page.screenshot(path.join(out, 'site-390-base.png')); await setFontScale('xl'); await page.screenshot(path.join(out, 'site-390-xl.png'))
  console.log('ERRORS', JSON.stringify({ console: page.consoleErrors, page: page.pageErrors }))
} catch (e) { console.error('ERR', e); try { await page.screenshot(path.join(out, 'err.png')) } catch {} process.exitCode = 2 } finally { await browser.close(); await server.close() }
