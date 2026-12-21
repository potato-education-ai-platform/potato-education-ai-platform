import { startStaticServer, launchBrowser, sleep, ROOT } from './lib/cdp.mjs'
import fs from 'node:fs'; import path from 'node:path'
const build = process.env.BUILD || path.join(ROOT, 'web/tests/.dist-current/index.html')
const outDir = path.join(ROOT, 'docs/qa/mobile-audit'); fs.mkdirSync(outDir, { recursive: true })
const ROUTES = {
  student: ['home','courses','courses/detail','classroom','live','homework','homework/submit','practice','ai-tutor','growth','explore','community','tools','schedule','portfolio','messages','profile'],
  teacher: ['home','classes','lessons','homework','analytics','question-bank','live','community','messages','profile','ai'],
  parent: ['home','report','schedule','portfolio','messages','fees','health','safety','education','ai','profile','children'],
  admin: ['dashboard','users','teachers','classes','courses','review','finance','ai','settings']
}
const server = await startStaticServer(build)
const browser = await launchBrowser({ width: 390, height: 844, mobile: true })
const { page } = browser
async function setHashAndWait(hash) { await page.eval('location.hash = ' + JSON.stringify(hash)); await sleep(760) }
async function enterRole(role) {
  const first = '#/' + role + '/' + ROUTES[role][0]
  await page.eval('sessionStorage.setItem("mpe-authed-role", ' + JSON.stringify(role) + '); localStorage.setItem("mpe-font", ' + JSON.stringify(process.env.FONT || 'base') + '); location.hash = ' + JSON.stringify(first) + '; location.reload()')
  await sleep(1050)
}
async function audit() {
  return await page.evaluate(async () => {
    const wait = (ms) => new Promise(r => setTimeout(r, ms))
    const vis = (el) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' }
    const clipped = (el) => { let p = el.parentElement; while (p && p !== document.body && p !== document.documentElement) { const ox = getComputedStyle(p).overflowX; if (ox === 'auto' || ox === 'scroll' || ox === 'hidden' || ox === 'clip') return true; p = p.parentElement } return false }
    const offenders = []
    for (const el of document.querySelectorAll('body *')) {
      if (!vis(el) || el.closest('.um-layer, .menu, .search-suggest, .toast-wrap, .dialog, .overlay-backdrop')) continue
      const r = el.getBoundingClientRect()
      if ((r.right > innerWidth + 1.5 || r.left < -1.5) && !clipped(el)) {
        const cs = getComputedStyle(el); if (cs.position === 'fixed') continue
        offenders.push({ tag: el.tagName.toLowerCase(), cls: String(el.className || '').slice(0, 60), text: (el.innerText || '').trim().slice(0, 28), left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width) })
        if (offenders.length >= 8) break
      }
    }
    const nav = document.querySelector('.bottom-nav')?.getBoundingClientRect()
    const topbar = document.querySelector('.topbar')?.getBoundingClientRect()
    const findCovered = () => {
      const covered = []
      const top = topbar ? topbar.bottom : 0; const bottom = nav ? nav.top : innerHeight
      const sels = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [role=button]'
      for (const el of document.querySelectorAll(sels)) {
        if (!vis(el) || el.closest('.bottom-nav, .topbar, .sidebar, .um-layer, .menu, .search, .toast-wrap, .dialog')) continue
        const r = el.getBoundingClientRect(); const cx = r.left + r.width / 2; const cy = r.top + r.height / 2
        if (cx < 1 || cx > innerWidth - 1 || cy < top + 1 || cy > bottom - 1) continue
        const hit = document.elementFromPoint(cx, cy); if (!hit) continue
        if (hit === el || el.contains(hit) || hit.contains(el)) continue
        if (hit.closest('.bottom-nav, .topbar')) covered.push({ tag: el.tagName.toLowerCase(), cls: String(el.className || '').slice(0, 48), text: (el.innerText || '').trim().slice(0, 24), by: hit.closest('.bottom-nav') ? 'bottom-nav' : 'topbar', y: Math.round(cy) })
        if (covered.length >= 6) break
      }
      return covered
    }
    const coveredTop = findCovered()
    const shell = document.querySelector('.shell')
    if (shell) { shell.scrollTop = shell.scrollHeight; await wait(120) }
    const coveredBottom = findCovered()
    const scrollInfo = shell ? { max: shell.scrollHeight - shell.clientHeight, top: shell.scrollTop } : null
    const page = document.querySelector('.page'); const last = page ? page.lastElementChild?.getBoundingClientRect() : null
    const shellRect = shell?.getBoundingClientRect()
    const gapAtBottom = last && shellRect ? Math.round(shellRect.bottom - last.bottom) : null
    if (shell) shell.scrollTop = 0
    return { rootOverflow: document.documentElement.scrollWidth - innerWidth, bodyOverflow: document.body.scrollWidth - innerWidth, offenders, coveredTop, coveredBottom, nav: nav ? { top: Math.round(nav.top), height: Math.round(nav.height) } : null, scrollInfo, gapAtBottom, h1: (document.querySelector('.page-head h1, h1')?.innerText || '').trim().slice(0, 30) }
  })
}
const report = []
try {
  await page.goto(server.url, 800)
  const vpList = process.env.VPS ? process.env.VPS.split(',').map(s => s.split('x').map(Number)) : [[360,800],[390,844],[430,932]]
  for (const vp of vpList) {
    await page.setViewport(vp[0], vp[1], { mobile: true }); await sleep(250)
    for (const role of Object.keys(ROUTES)) {
      await enterRole(role)
      for (const sp of ROUTES[role]) {
        await setHashAndWait('#/' + role + '/' + sp)
        const r = await audit()
        const bad = r.rootOverflow > 1 || r.bodyOverflow > 1 || r.offenders.length > 0 || r.coveredTop.length > 0 || r.coveredBottom.length > 0 || (r.gapAtBottom !== null && r.gapAtBottom < -1)
        report.push({ vp: vp[0] + 'x' + vp[1], role, screen: sp, ...r, bad })
        if (bad) console.log('BAD', vp[0], role + '/' + sp, JSON.stringify({ root: r.rootOverflow, body: r.bodyOverflow, offenders: r.offenders.slice(0,3), ct: r.coveredTop.slice(0,2), cb: r.coveredBottom.slice(0,2), gapBottom: r.gapAtBottom, h1: r.h1 }))
      }
    }
  }
  fs.writeFileSync(path.join(outDir, 'audit-' + (process.env.VPS || 'all') + '.json'), JSON.stringify(report, null, 2))
  console.log('TOTAL', report.length, 'BAD', report.filter(r => r.bad).length, 'horizontalOverflow', report.filter(r => r.rootOverflow > 1 || r.bodyOverflow > 1).length)
} catch (e) { console.error('ERR', e); process.exitCode = 2 } finally { await browser.close(); await server.close() }
