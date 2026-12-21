import { startStaticServer, launchBrowser, sleep, ROOT } from './lib/cdp.mjs'
import fs from 'node:fs'; import path from 'node:path'
const build = process.env.BUILD || path.join(ROOT, 'web/tests/.dist-current/index.html')
const out = path.join(ROOT, 'docs/qa/visual'); fs.mkdirSync(out, { recursive: true })
const server = await startStaticServer(build)
const browser = await launchBrowser({ width: 390, height: 844, mobile: true })
const { page } = browser
const screens = [
  ['student','home'],['student','courses'],['student','homework'],['student','practice'],['student','profile'],
  ['parent','home'],['parent','report'],['parent','fees'],['parent','profile'],
  ['teacher','home'],['teacher','lessons'],['teacher','homework'],['teacher','analytics'],['teacher','profile'],
  ['admin','dashboard'],['admin','users'],['admin','settings']
]
async function shot(name) { await page.screenshot(path.join(out, name + '.png')) }
try {
  await page.goto(server.url, 800); await page.clearStorage()
  await page.goto(server.url + '#/login?role=student', 700); await shot('login-390')
  await page.goto(server.url + '#/', 800); await shot('site-390')
  for (const [role, screen] of screens) {
    await page.eval('sessionStorage.setItem("mpe-authed-role", ' + JSON.stringify(role) + '); location.hash = ' + JSON.stringify('#/' + role + '/' + screen) + '; location.reload()')
    await sleep(1000)
    if (screen === 'home' && role === 'student') { await sleep(400) }
    await shot(role + '-' + screen + '-390')
    const m = await page.evaluate(() => ({ hash: location.hash, h1: (document.querySelector('.page-head h1, h1')?.innerText || '').trim().slice(0, 24), docW: document.documentElement.scrollWidth, vw: innerWidth, pageH: document.querySelector('.page')?.getBoundingClientRect().height, firstBlock: (() => { const p = document.querySelector('.page > div'); if (!p) return null; const c = [...p.children].filter(el => { const r = el.getBoundingClientRect(); return r.height > 0 }); return c.slice(0,3).map(el => ({ tag: el.tagName, cls: String(el.className||'').slice(0,30), top: Math.round(el.getBoundingClientRect().top), h: Math.round(el.getBoundingClientRect().height) })) })() }))
    console.log(role + '/' + screen, JSON.stringify(m))
  }
  await page.setViewport(1440, 900, { mobile: false, touch: false }); await sleep(300)
  for (const [role, screen] of [['student','home'],['parent','home'],['teacher','home'],['admin','dashboard'],['teacher','analytics'],['teacher','lessons'],['student','profile']]) {
    await page.eval('sessionStorage.setItem("mpe-authed-role", ' + JSON.stringify(role) + '); location.hash = ' + JSON.stringify('#/' + role + '/' + screen) + '; location.reload()')
    await sleep(1000); await shot(role + '-' + screen + '-1440')
  }
  await page.eval('sessionStorage.clear(); location.hash = "#/login?role=teacher"; location.reload()'); await sleep(1000); await shot('login-teacher-1440')
  await page.eval('location.hash = "#/"'); await sleep(900); await shot('site-1440')
  console.log('ERRORS', JSON.stringify({ console: page.consoleErrors, page: page.pageErrors }))
} catch(e) { console.error('ERR', e); process.exitCode = 2 } finally { await browser.close(); await server.close() }
