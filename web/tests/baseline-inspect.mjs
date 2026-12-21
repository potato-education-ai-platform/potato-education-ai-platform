import { startStaticServer, launchBrowser, sleep, ROOT } from './lib/cdp.mjs'
import path from 'node:path'
const server = await startStaticServer(process.env.BUILD ? path.resolve(process.env.BUILD) : path.join(ROOT, 'deliverable/index.html'))
const browser = await launchBrowser({ width: 390, height: 844, mobile: true })
const { page } = browser
const out = path.join(ROOT, 'docs/qa/baseline')
async function login(role, account, password) {
  await page.goto(server.url + '#/login?role=' + role, 800)
  await page.fill('input[name=account]', account)
  await page.fill('input[name=password]', password)
  await page.click('.login-submit')
  await sleep(700)
  if ((await page.route()).includes('account-setup')) {
    await page.fill('input[name=new-password]', 'NewPass123!')
    await page.fill('input[name=confirm-password]', 'NewPass123!')
    await page.click('.setup-submit')
    await sleep(900)
  }
  await sleep(900)
}
try {
  await page.goto(server.url + '#/login?role=student', 700)
  await page.screenshot(path.join(out, '01-login-390.png'))
  await login('student', 'STU12345', '123456')
  console.log('after login route:', await page.route())
  await page.screenshot(path.join(out, '02-student-home-390.png'))
  const menuInfo = await page.evaluate(async () => {
    const btn = document.querySelector('.topbar .user'); if (!btn) return { err: 'no user btn' }; btn.click()
    await new Promise(r => setTimeout(r, 250))
    const el = document.querySelector('.menu'); if (!el) return { err: 'no menu' }
    const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); const nav = document.querySelector('.bottom-nav')?.getBoundingClientRect()
    const last = [...el.querySelectorAll('button')].pop(); const lr = last?.getBoundingClientRect()
    el.scrollTop = 500; const after = el.scrollTop
    return { rect: {x:r.x,y:r.y,w:r.width,h:r.height,bottom:r.bottom}, viewport: {w:innerWidth,h:innerHeight}, position: cs.position, overflowY: cs.overflowY, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight, scrollTopAfterSet: after, navTop: nav?.top, lastText: last?.innerText?.trim(), lastRect: lr ? {top:lr.top,bottom:lr.bottom}:null, htmlOverflow: getComputedStyle(document.documentElement).overflow }
  })
  console.log('menuInfo', JSON.stringify(menuInfo))
  await page.screenshot(path.join(out, '03-menu-open-390.png'))
  const fontRes = await page.evaluate(async () => {
    const res = {}; const session = document.querySelector('.user');
    for (const f of ['base','lg','xl']) {
      localStorage.setItem('mpe-font', f); document.documentElement.setAttribute('data-font', f)
      await new Promise(r => setTimeout(r, 60))
      const els = ['.page-head h1, h1', '.card-head h3', '.bottom-nav a span', '.topbar .user-text b', '.stat-value'].map(s => document.querySelector(s))
      res[f] = els.map(e => e ? getComputedStyle(e).fontSize : null)
    }
    localStorage.setItem('mpe-font','base'); document.documentElement.removeAttribute('data-font')
    return res
  })
  console.log('fontRes', JSON.stringify(fontRes))
  // 教师端登录
  await page.evaluate(() => { try { document.querySelector('.topbar .user')?.click() } catch {} }); await sleep(150)
  const logoutBtn = await page.evaluate(() => { const buttons = [...document.querySelectorAll('.menu button')]; const b = buttons.find(x => (x.innerText||'').includes('退出登录')); if (!b) return null; b.click(); return true })
  await sleep(600)
  console.log('after logout route:', await page.route())
  await login('teacher', 'TEA12345', '12345678')
  await sleep(1000)
  console.log('after teacher login route:', await page.route())
  const teacherInfo = await page.evaluate(() => {
    const tb = document.querySelector('.topbar')?.getBoundingClientRect(); const shell = document.querySelector('.shell'); const h1 = document.querySelector('.page-head h1, h1'); const hr = h1?.getBoundingClientRect(); const firstChild = document.querySelector('.page > div > *'); const fr = firstChild?.getBoundingClientRect(); const cs = getComputedStyle(document.querySelector('.page') || document.body)
    return { hash: location.hash, topbarBottom: tb?.bottom, h1Top: hr?.top, h1Text: h1?.textContent, firstChildTag: firstChild?.tagName, firstChildClass: firstChild?.className, firstChildTop: fr?.top, firstChildHeight: fr?.height, pagePaddingTop: cs.paddingTop, scrollY: scrollY, shellScrollTop: shell?.scrollTop, innerHeight, bodyScrollHeight: document.body.scrollHeight, htmlScrollHeight: document.documentElement.scrollHeight, appClass: document.querySelector('.app')?.className, pageRect: document.querySelector('.page')?.getBoundingClientRect() }
  })
  console.log('teacherInfo', JSON.stringify(teacherInfo))
  await page.screenshot(path.join(out, '04-teacher-home-390.png'))
  await page.setViewport(1440, 900, { mobile: false, touch: false })
  await sleep(500)
  const teacherDesktop = await page.evaluate(() => { const tb = document.querySelector('.topbar')?.getBoundingClientRect(); const h1 = document.querySelector('.page-head h1, h1'); const hr = h1?.getBoundingClientRect(); const shell = document.querySelector('.shell'); return { hash: location.hash, topbarBottom: tb?.bottom, h1Top: hr?.top, h1Left: hr?.left, h1Rect: hr ? {w:hr.width,h:hr.height} : null, scrollY, shellScrollTop: shell?.scrollTop, pageRect: document.querySelector('.page')?.getBoundingClientRect() } })
  console.log('teacherDesktop', JSON.stringify(teacherDesktop))
  await page.screenshot(path.join(out, '05-teacher-home-1440.png'))
  console.log('errors', JSON.stringify({console:page.consoleErrors, page:page.pageErrors}))
} finally { await browser.close(); await server.close() }
