import { startStaticServer, launchBrowser, sleep, ROOT } from './lib/cdp.mjs'
import fs from 'node:fs'
import path from 'node:path'

const build = process.env.BUILD || path.join(ROOT, 'web/tests/.dist-current/index.html')
const outDir = path.join(ROOT, 'docs/qa/smoke')
fs.mkdirSync(outDir, { recursive: true })
const server = await startStaticServer(build)
const browser = await launchBrowser({ width: 390, height: 844, mobile: true })
const { page } = browser
let pass = 0, fail = 0
function check(name, cond, extra = '') { if (cond) { pass++; console.log('PASS', name, extra) } else { fail++; console.log('FAIL', name, extra) } }
async function waitHash(part, ms = 4000) { const start = Date.now(); while (Date.now() - start < ms) { const h = await page.route(); if (h.includes(part)) return h; await sleep(100) } return await page.route() }
async function loginFirst(role, account, pwd, newPwd) {
  await page.goto(server.url + '#/login?role=' + role, 700)
  await page.fill('#login-account', account)
  await page.fill('#login-password', pwd)
  await page.click('.login-submit')
  await sleep(700)
  let h = await page.route()
  if (h.includes('account-setup')) {
    await page.fill('#setup-password', newPwd)
    await page.fill('#setup-confirm', newPwd)
    await page.click('.setup-submit')
    await sleep(900)
    h = await page.route()
  }
  return h
}
async function loginExisting(role, account, pwd) {
  await page.goto(server.url + '#/login?role=' + role, 600)
  await page.fill('#login-account', account)
  await page.fill('#login-password', pwd)
  await page.click('.login-submit')
  await sleep(800)
  return await page.route()
}
try {
  await page.goto(server.url, 700)
  await page.clearStorage()
  // 1 unauthenticated direct route
  await page.goto(server.url + '#/student/home', 700)
  check('未登录直达学生首页被送去登录', (await page.route()).includes('/login?role=student'), await page.route())
  // 2 first login flow
  let h = await loginFirst('student', 'STU12345', '123456', 'NewPass123')
  check('学生首次登录→改密→进入工作台', h.startsWith('#/student/home'), h)
  await sleep(500)
  await page.screenshot(path.join(outDir, '01-student-home.png'))
  // 3 menu open, geometry, scroll
  await page.click('.topbar .user')
  await sleep(350)
  const menu = await page.evaluate(() => {
    const p = document.querySelector('.user-menu-panel'); const sc = document.querySelector('.um-scroll'); const foot = document.querySelector('.um-foot'); const items = [...document.querySelectorAll('.um-scroll button, .um-scroll input, .um-scroll a')]
    if (!p) return { err: 'no panel' }
    const r = p.getBoundingClientRect(); const sr = sc?.getBoundingClientRect(); const fr = foot?.getBoundingClientRect(); const last = items[items.length - 1]?.getBoundingClientRect()
    return { rect: {x:r.x,y:r.y,w:r.width,h:r.height,bottom:r.bottom}, vw: innerWidth, vh: innerHeight, scroll: sc ? { top: sc.scrollTop, ch: sc.clientHeight, sh: sc.scrollHeight, overflowY: getComputedStyle(sc).overflowY } : null, foot: fr ? {top:fr.top,bottom:fr.bottom,h:fr.height} : null, last: last ? {text: items[items.length-1].innerText?.slice(0,20), top:last.top,bottom:last.bottom} : null, htmlClass: document.documentElement.className, shellOverflow: getComputedStyle(document.querySelector('.shell')).overflowY }
  })
  console.log('menu', JSON.stringify(menu))
  check('移动菜单为底部抽屉且完整在视口内', !!menu.rect && menu.rect.bottom <= menu.vh + 1 && menu.rect.y >= 0 && menu.rect.w === menu.vw, JSON.stringify(menu.rect))
  check('菜单主体可滚动/内容未被截断', !!menu.scroll && (menu.scroll.sh <= menu.scroll.ch + 1 || menu.scroll.overflowY === 'auto'), JSON.stringify(menu.scroll))
  check('打开菜单锁定底层滚动', menu.htmlClass.includes('mpe-user-menu-open') && menu.shellOverflow === 'hidden', menu.htmlClass + ' / ' + menu.shellOverflow)
  const shellBefore = await page.evaluate(() => document.querySelector('.shell').scrollTop)
  await page.evaluate(() => { const sc = document.querySelector('.um-scroll'); if (sc) sc.scrollTop = sc.scrollHeight })
  await sleep(200)
  const afterScroll = await page.evaluate(() => { const sc = document.querySelector('.um-scroll'); const last = [...sc.querySelectorAll('button,a,input')].pop(); const lr = last.getBoundingClientRect(); const scEl = document.elementFromPoint(lr.left + lr.width/2, lr.top + lr.height/2); return { top: sc.scrollTop, max: sc.scrollHeight - sc.clientHeight, shell: document.querySelector('.shell').scrollTop, bottomAction: lr.bottom, vh: innerHeight, hit: !!scEl && sc.contains(scEl) } })
  check('菜单滚到底部且不带动背景', afterScroll.top >= Math.min(1, afterScroll.max) && afterScroll.shell === shellBefore && afterScroll.hit, JSON.stringify(afterScroll))
  await page.screenshot(path.join(outDir, '02-menu-open-bottom.png'))
  // 4 switch account confirm -> logout
  await page.evaluate(() => document.querySelector('.um-switch-btn')?.click())
  await sleep(250)
  check('切换账号先显示退出确认', await page.eval("!!document.querySelector('.um-confirm [role=alertdialog], .um-confirm[role=alertdialog]')") || await page.eval("!!document.querySelector('.um-confirm')"))
  await page.screenshot(path.join(outDir, '03-logout-confirm.png'))
  const stillStudent = (await page.route()).includes('student')
  check('确认前仍停留且会话未被清除', stillStudent && (await page.eval("sessionStorage.getItem('mpe-authed-role')")) === 'student')
  await page.click('.um-confirm-ok')
  await sleep(700)
  h = await page.route()
  check('退出后回到登录页且带提示', h.includes('/login') && h.includes('loggedOut=1'), h)
  const st = await page.storage()
  check('退出清空登录态与待设置态', !st.session['mpe-authed-role'] && !st.session['mpe-pending-setup-role'], JSON.stringify(st.session))
  const notice = await page.eval("document.querySelector('.login-notice')?.innerText || ''")
  check('登录页显示退出提示', notice.includes('已退出当前账号'), notice)
  // 5 browser back after logout cannot return
  await page.eval('history.back()')
  await sleep(700)
  h = await page.route()
  check('退出后浏览器后退不能回到工作台', h.startsWith('#/login') && !h.startsWith('#/student/home'), h)
  // 6 student login with new password; cross-role blocked
  h = await loginExisting('student', 'STU12345', 'NewPass123')
  check('新密码可再次登录', h.startsWith('#/student/home'), h)
  await page.setHash('#/teacher/home')
  await sleep(500)
  h = await page.route()
  check('学生登录后访问教师路由被拒回学生首页', h.startsWith('#/student/home'), h)
  // 7 logout and login teacher first time
  await page.click('.topbar .user'); await sleep(250)
  await page.click('.um-logout-btn'); await sleep(200)
  await page.click('.um-confirm-ok'); await sleep(600)
  h = await loginFirst('teacher', 'TEA12345', '12345678', 'TeacherPass123')
  check('教师首次登录→改密→进入教师工作台', h.startsWith('#/teacher/home'), h)
  await sleep(700)
  const teacher = await page.evaluate(() => { const tb = document.querySelector('.topbar')?.getBoundingClientRect(); const h1 = document.querySelector('.page-head h1, h1'); const hr = h1?.getBoundingClientRect(); const page = document.querySelector('.page'); const shell = document.querySelector('.shell'); return { hash: location.hash, topbarBottom: tb?.bottom, h1Top: hr?.top, gap: hr ? hr.top - tb.bottom : null, scrollY, shellTop: shell?.scrollTop, pageTop: page?.getBoundingClientRect().top, pagePadTop: getComputedStyle(page).paddingTop, appClass: document.querySelector('.app')?.className, bodyScrollH: document.body.scrollHeight, h1: h1?.innerText } })
  console.log('teacher', JSON.stringify(teacher))
  check('教师端首屏无异常大白块', teacher.gap !== null && teacher.gap <= 48 && teacher.scrollY === 0 && teacher.shellTop === 0, 'gap=' + teacher.gap)
  await page.screenshot(path.join(outDir, '04-teacher-home.png'))
  // 8 avatar upload
  await page.setHash('#/teacher/profile')
  await sleep(900)
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgQIAH7R1sQAAAABJRU5ErkJggg==', 'base64')
  const file = path.join(outDir, 'test-avatar.png'); fs.writeFileSync(file, png)
  await page.uploadFile('.avatar-file-input', [file])
  await sleep(900)
  const previewVisible = await page.eval("!!document.querySelector('.avatar-preview-dialog')")
  check('头像上传生成预览并可确认', previewVisible, 'preview=' + previewVisible)
  if (previewVisible) {
    await page.screenshot(path.join(outDir, '05-avatar-preview.png'))
    await page.click('.avatar-preview-dialog .btn-primary')
    await sleep(500)
    const stored = await page.storage()
    check('头像保存持久化', !!stored.local['mpe-avatar-v1:teacher'], 'stored=' + !!stored.local['mpe-avatar-v1:teacher'])
    await page.reload(900)
    const after = await page.evaluate(() => { const profImg = document.querySelector('.avatar-editor .user-avatar img'); return { profImg: !!profImg, hash: location.hash } })
    check('刷新后个人中心仍显示图片头像', after.profImg, JSON.stringify(after))
    await page.click('.topbar .user'); await sleep(250)
    const shellImg = await page.eval("!!document.querySelector('.user-menu-panel .user-avatar img')")
    check('用户菜单同步显示图片头像', shellImg)
    await page.screenshot(path.join(outDir, '06-menu-avatar.png'))
    await page.eval("document.querySelector('.um-close')?.click()")
  }
  console.log('ERRORS', JSON.stringify({ console: page.consoleErrors, page: page.pageErrors }))
  check('全程无 console/page error', page.consoleErrors.length === 0 && page.pageErrors.length === 0, JSON.stringify(page.consoleErrors.concat(page.pageErrors)).slice(0, 300))
  console.log('SUMMARY pass=' + pass + ' fail=' + fail)
} catch (e) { console.error('SCRIPT ERROR', e); await page.screenshot(path.join(outDir, 'error.png')).catch(() => {}); process.exitCode = 2 }
finally { await browser.close(); await server.close() }
