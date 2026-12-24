// E2E 整改项回归：D-21 未验证访问阻断 / D-23 未知路由 404 / 学生首页数据一致（D-03、D-04）
// / 教师首页欢迎语与卡片一致（D-18）/ 教师显示名同步（D-20）/ favicon 200（D-09）/
// 账号设置预填（D-19）与可选的学生显示名同步。
import path from 'node:path'
import {
  DEMO_ACCOUNTS, newContext, loginFirstTime, settle, waitHash, gotoHashScreen,
  makeChecker, screenshot, writeJson
} from './lib/harness.mjs'

async function openUserMenu(page) {
  const trigger = page.locator('.topbar .user').first()
  await trigger.waitFor({ state: 'visible', timeout: 4000 })
  await trigger.click()
  await page.locator('#user-menu-panel').waitFor({ state: 'visible', timeout: 3000 })
  await page.waitForTimeout(120)
}

async function closeUserMenu(page) {
  await page.keyboard.press('Escape')
  await page.locator('#user-menu-panel').waitFor({ state: 'hidden', timeout: 2000 }).catch(() => {})
}

async function goHash(page, hash) {
  await page.evaluate((h) => { location.hash = h }, hash)
  await page.waitForFunction((h) => location.hash.startsWith(h), hash, { timeout: 4000 }).catch(() => {})
}

function errText(errors) {
  return JSON.stringify({ console: errors.console.slice(0, 5), page: errors.page.slice(0, 3) }).slice(0, 500)
}

function checkNoErrors(c, label, errors) {
  c.check(label + '：无 console error / pageerror', errors.console.length === 0 && errors.page.length === 0, errText(errors))
}

export default async function run({ browser, baseUrl, qaDir }) {
  const c = makeChecker()
  const details = {}

  // ===================== A. D-21：未验证访问 account-setup 的阻断页 =====================
  for (const q of [
    { role: 'student', query: '?role=student&first=1' },
    { role: 'teacher', query: '?role=teacher&from=account' }
  ]) {
    const { context, page, errors } = await newContext(browser, 'desktop-1440')
    try {
      await page.goto(baseUrl + '/#/account-setup' + q.query, { waitUntil: 'load' })
      await settle(page, 350)
      const state = await page.evaluate(() => {
        const body = document.body
        const text = (body.innerText || '').trim()
        const links = [...document.querySelectorAll('.setup-back, .setup-blocked-btn')].map((el) => ({
          cls: String(el.className || ''),
          text: (el.innerText || '').trim(),
          href: el.getAttribute('href') || ''
        }))
        return {
          hash: location.hash,
          h1: (document.querySelector('#setup-title')?.innerText || '').trim(),
          text,
          formCount: document.querySelectorAll('.setup-form, #setup-account, #setup-password').length,
          inputCount: document.querySelectorAll('.setup-card input').length,
          links
        }
      })
      details['A_' + q.role] = state
      c.check('D-21 ' + q.role + ' 未验证访问停留 account-setup（不重定向登录页）', state.hash.startsWith('#/account-setup'), state.hash)
      c.check('D-21 ' + q.role + ' 页面显示「需要先验证身份」', state.h1.includes('需要先验证身份') && state.text.includes('需要先验证身份'), state.h1)
      c.check('D-21 ' + q.role + ' 不渲染表单 / 输入框', state.formCount === 0 && state.inputCount === 0, JSON.stringify({ formCount: state.formCount, inputCount: state.inputCount }))
      c.check('D-21 ' + q.role + ' 页面文字不声称已验证', !state.text.includes('已验证') && !state.text.includes('已通过初始密码验证'), state.text.slice(0, 160))
      const linkOk = state.links.length === 2 && state.links.every((l) =>
        l.text.includes('返回登录') && l.href.includes('#/login') && l.href.includes('role=' + q.role))
      c.check('D-21 ' + q.role + ' 顶部返回链接与阻断按钮均为「返回登录」并带角色', linkOk, JSON.stringify(state.links).slice(0, 400))
      checkNoErrors(c, 'D-21 ' + q.role, errors)
    } catch (e) {
      c.check('D-21 ' + q.role + ' 场景异常', false, e.message)
      await screenshot(page, qaDir, 'fail-report-fixes-D21-' + q.role).catch(() => {})
    } finally { await context.close() }
  }

  // ===================== B. D-23：未知路由 404（未登录 / 已登录） =====================
  {
    const { context, page, errors } = await newContext(browser, 'desktop-1440')
    try {
      await page.goto(baseUrl + '/#/not-exist-page', { waitUntil: 'load' })
      await page.waitForFunction(() => (document.body.innerText || '').includes('没有找到这个页面'), null, { timeout: 6000 }).catch(() => {})
      await settle(page, 250)
      const state = await page.evaluate(() => {
        const links = [...document.querySelectorAll('.nf-actions a')].map((el) => ({ text: (el.innerText || '').trim(), href: el.getAttribute('href') || '' }))
        return { hash: location.hash, text: (document.body.innerText || '').trim(), title: document.title, links }
      })
      details.B_unlogged = state
      c.check('D-23 未登录访问未知路由 hash 保持 #/not-exist-page', state.hash.startsWith('#/not-exist-page'), state.hash)
      c.check('D-23 未登录 404 页显示「没有找到这个页面」', state.text.includes('没有找到这个页面'), state.title)
      const homeLink = state.links.find((l) => l.text.includes('返回官网首页'))
      const loginLink = state.links.find((l) => l.text.includes('去登录'))
      c.check('D-23 未登录 404 页有「返回官网首页」(href #/) 与「去登录」', !!homeLink && homeLink.href === '#/' && !!loginLink && loginLink.href.includes('#/login'), JSON.stringify(state.links))
      checkNoErrors(c, 'D-23 未登录', errors)
    } catch (e) {
      c.check('D-23 未登录 404 场景异常', false, e.message)
      await screenshot(page, qaDir, 'fail-report-fixes-D23-unlogged').catch(() => {})
    } finally { await context.close() }
  }
  {
    const { context, page, errors } = await newContext(browser, 'desktop-1440')
    try {
      const login = await loginFirstTime(page, baseUrl, 'student', DEMO_ACCOUNTS.student.newPassword)
      c.check('D-23 已登录 404 前学生登录成功', login.hash.startsWith('#/student/'), login.hash)
      errors.console.length = 0; errors.page.length = 0
      await goHash(page, '#/not-exist-page')
      await page.waitForFunction(() => (document.querySelector('#nf-title')?.innerText || '').includes('没有找到这个页面'), null, { timeout: 5000 }).catch(() => {})
      await settle(page, 200)
      const state = await page.evaluate(() => {
        const links = [...document.querySelectorAll('.nf-actions a')].map((el) => ({ text: (el.innerText || '').trim(), href: el.getAttribute('href') || '' }))
        return {
          hash: location.hash,
          text: (document.body.innerText || '').trim(),
          links,
          authed: sessionStorage.getItem('mpe-authed-role'),
          roleNote: (document.querySelector('.nf-role')?.innerText || '').trim()
        }
      })
      const workLink = state.links.find((l) => l.text.includes('返回工作台'))
      c.check('D-23 已登录 404 页显示 404 文案与「返回工作台」', state.hash.startsWith('#/not-exist-page') && state.text.includes('没有找到这个页面') && !!workLink && workLink.href === '#/student/home', JSON.stringify({ hash: state.hash, links: state.links }).slice(0, 300))
      c.check('D-23 已登录访问 404 保留 mpe-authed-role=student', state.authed === 'student', String(state.authed))
      c.check('D-23 已登录 404 页不显示「去登录」', !state.links.some((l) => l.text.includes('去登录')), JSON.stringify(state.links))
      await page.locator('.nf-primary').click()
      const backHash = await waitHash(page, '#/student/home', 5000)
      await settle(page, 280)
      const back = await page.evaluate(() => ({
        hash: location.hash,
        authed: sessionStorage.getItem('mpe-authed-role'),
        h1: (document.querySelector('.page-head h1')?.innerText || '').trim(),
        hasStreak: !!document.querySelector('.streak-tag')
      }))
      details.B_logged = { ...state, back }
      c.check('D-23 从 404 返回学生首页正常加载且登录态保留', backHash.startsWith('#/student/home') && back.authed === 'student' && back.h1.length > 0 && back.hasStreak, JSON.stringify(back))
      checkNoErrors(c, 'D-23 已登录', errors)
    } catch (e) {
      c.check('D-23 已登录 404 场景异常', false, e.message)
      await screenshot(page, qaDir, 'fail-report-fixes-D23-logged').catch(() => {})
    } finally { await context.close() }
  }

  // ===================== C. D-03 / D-04：学生首页数据一致 =====================
  {
    const { context, page, errors } = await newContext(browser, 'desktop-1440')
    try {
      const login = await loginFirstTime(page, baseUrl, 'student', DEMO_ACCOUNTS.student.newPassword)
      c.check('D-03/D-04 学生首次登录进入首页', login.hash.startsWith('#/student/'), login.hash)
      await settle(page, 320)
      const state = await page.evaluate(() => {
        const vis = (el) => {
          const r = el.getBoundingClientRect(); const cs = getComputedStyle(el)
          return r.width > 2 && r.height > 2 && cs.visibility !== 'hidden' && cs.display !== 'none'
        }
        const num = (text) => { const m = String(text || '').match(/\d+(?:\.\d+)?/); return m ? Number(m[0]) : null }
        const streakText = (document.querySelector('.streak-tag')?.innerText || '').replace(/\s+/g, ' ').trim()
        const metrics = [...document.querySelectorAll('.metric')].map((m) => ({
          label: (m.querySelector('.metric-label')?.innerText || '').trim(),
          value: (m.querySelector('.metric-value')?.innerText || '').replace(/\s+/g, ' ').trim()
        }))
        const streakMetric = metrics.find((m) => m.label === '连续学习') || null
        const planSub = (document.querySelector('.day-plan .panel-sub')?.innerText || '').replace(/\s+/g, ' ').trim()
        const planMatch = planSub.match(/今天有\s*(\d+)\s*节课/)
        const courseTitle = (document.querySelector('#home-course-title')?.innerText || '').trim()
        const emptyH3 = [...document.querySelectorAll('h3')].filter((el) => vis(el) && !(el.innerText || '').trim()).map((el) => el.outerHTML.slice(0, 120))
        const accName = (el) => {
          const labelledby = el.getAttribute('aria-labelledby') || ''
          const byIds = labelledby.split(/\s+/).filter(Boolean).map((id) => document.getElementById(id)?.innerText || '').join(' ').trim()
          return ((el.getAttribute('aria-label') || '').trim() || byIds || (el.innerText || '').trim() || (el.getAttribute('title') || '').trim())
        }
        const unnamedButtons = [...document.querySelectorAll('button')].filter((el) => vis(el) && !accName(el)).map((el) => el.outerHTML.slice(0, 160))
        return {
          streakText,
          streakDays: num(streakText),
          streakMetric,
          streakMetricDays: streakMetric ? num(streakMetric.value) : null,
          planSub,
          planN: planMatch ? Number(planMatch[1]) : null,
          planItems: document.querySelectorAll('.plan-list .plan-item').length,
          courseTitle,
          emptyH3,
          unnamedButtons,
          authAccountSession: sessionStorage.getItem('mpe-auth-account'),
          authAccountLocal: localStorage.getItem('mpe-auth-account'),
          authHint: localStorage.getItem('mpe-auth-hint'),
          authed: sessionStorage.getItem('mpe-authed-role')
        }
      })
      details.C = state
      c.check('D-04 连续学习徽章与指标卡均存在且数字一致', state.streakDays !== null && state.streakMetricDays !== null && state.streakDays === state.streakMetricDays, JSON.stringify({ streakText: state.streakText, streakMetric: state.streakMetric, parsed: [state.streakDays, state.streakMetricDays] }))
      c.check('D-04 连续学习为演示数据非空值', (state.streakDays || 0) > 0 && (state.streakMetricDays || 0) > 0, String(state.streakDays))
      c.check('D-03 今日课表副标题 N 与 .plan-item 条数一致且非空', state.planN !== null && state.planN > 0 && state.planN === state.planItems, JSON.stringify({ planSub: state.planSub, planN: state.planN, planItems: state.planItems }))
      c.check('D-03 今日课程标题 #home-course-title 非空且无空 h3', state.courseTitle.length > 0 && state.emptyH3.length === 0, JSON.stringify({ courseTitle: state.courseTitle, emptyH3: state.emptyH3 }))
      c.check('D-03 首页无无名称按钮', state.unnamedButtons.length === 0, JSON.stringify(state.unnamedButtons).slice(0, 400))
      c.check('D-04 登录账号仅写入 sessionStorage、hint 写入 localStorage', state.authed === 'student' && state.authAccountSession === DEMO_ACCOUNTS.student.account && state.authAccountLocal === null && state.authHint === '1', JSON.stringify({ authed: state.authed, accountSession: state.authAccountSession, accountLocal: state.authAccountLocal, hint: state.authHint }))
      checkNoErrors(c, 'D-03/D-04 学生首页', errors)
    } catch (e) {
      c.check('D-03/D-04 学生首页场景异常', false, e.message)
      await screenshot(page, qaDir, 'fail-report-fixes-student-home').catch(() => {})
    } finally { await context.close() }
  }

  // ===================== D. D-18：教师首页欢迎语与卡片一致 =====================
  {
    const { context, page, errors } = await newContext(browser, 'desktop-1440')
    try {
      const login = await loginFirstTime(page, baseUrl, 'teacher', DEMO_ACCOUNTS.teacher.newPassword)
      c.check('D-18 教师首次登录进入首页', login.hash.startsWith('#/teacher/'), login.hash)
      await settle(page, 300)
      await page.waitForFunction(() => {
        const sub = document.querySelector('.page-head .sub')?.innerText || ''
        return /今天有\s*\d+\s*节授课安排/.test(sub) && document.querySelectorAll('.tl-item').length > 0
      }, null, { timeout: 5000 }).catch(() => {})
      const state = await page.evaluate(() => {
        const welcome = (document.querySelector('.page-head .sub')?.innerText || '').replace(/\s+/g, ' ').trim()
        const m = welcome.match(/今天有\s*(\d+)\s*节授课安排[，,]\s*(\d+)\s*份作业待批改/)
        const stats = [...document.querySelectorAll('.stat')].map((s) => ({
          label: (s.querySelector('.stat-label')?.innerText || '').trim(),
          value: (s.querySelector('.stat-value')?.innerText || '').replace(/\s+/g, ' ').trim()
        }))
        const pending = stats.find((s) => s.label === '待批改作业') || null
        const pendingMatch = pending ? pending.value.match(/\d+/) : null
        return {
          welcome,
          welcomeN: m ? Number(m[1]) : null,
          welcomeM: m ? Number(m[2]) : null,
          tlItems: document.querySelectorAll('.tl-item').length,
          stats,
          pending,
          pendingM: pendingMatch ? Number(pendingMatch[0]) : null
        }
      })
      details.D_loaded = state
      c.check('D-18 教师欢迎语格式可解析', state.welcomeN !== null && state.welcomeM !== null, state.welcome)
      c.check('D-18 欢迎语 N 等于今日课表 .tl-item 条数', state.welcomeN !== null && state.welcomeN === state.tlItems && state.tlItems > 0, JSON.stringify({ welcomeN: state.welcomeN, tlItems: state.tlItems }))
      c.check('D-18 欢迎语 M 等于「待批改作业」统计卡数字', state.welcomeM !== null && state.pendingM !== null && state.welcomeM === state.pendingM, JSON.stringify({ welcomeM: state.welcomeM, pending: state.pending }))
      checkNoErrors(c, 'D-18 教师首页有数据', errors)
    } catch (e) {
      c.check('D-18 教师首页有数据场景异常', false, e.message)
      await screenshot(page, qaDir, 'fail-report-fixes-teacher-home').catch(() => {})
    } finally { await context.close() }
  }
  {
    const { context, page, errors } = await newContext(browser, 'desktop-1440')
    try {
      await page.addInitScript(() => { window.__MPE_STATE__ = 'empty' })
      const login = await loginFirstTime(page, baseUrl, 'teacher', DEMO_ACCOUNTS.teacher.newPassword)
      c.check('D-18 空态教师登录进入首页', login.hash.startsWith('#/teacher/'), login.hash)
      await settle(page, 320)
      await page.waitForFunction(() => {
        const sub = document.querySelector('.page-head .sub')?.innerText || ''
        return /今天有\s*0\s*节授课安排/.test(sub)
      }, null, { timeout: 5000 }).catch(() => {})
      const state = await page.evaluate(() => {
        const welcome = (document.querySelector('.page-head .sub')?.innerText || '').replace(/\s+/g, ' ').trim()
        const m = welcome.match(/今天有\s*(\d+)\s*节授课安排[，,]\s*(\d+)\s*份作业待批改/)
        const emptyVisible = [...document.querySelectorAll('.empty')].some((el) => {
          const r = el.getBoundingClientRect(); const cs = getComputedStyle(el)
          return r.width > 2 && r.height > 2 && cs.display !== 'none' && cs.visibility !== 'hidden'
        })
        const emptyText = [...document.querySelectorAll('.empty')].map((el) => (el.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean)
        return {
          hash: location.hash,
          welcome,
          welcomeN: m ? Number(m[1]) : null,
          welcomeM: m ? Number(m[2]) : null,
          tlItems: document.querySelectorAll('.tl-item').length,
          emptyVisible,
          emptyText
        }
      })
      details.D_empty = state
      c.check('D-18 空态首页欢迎语显示「0 节授课安排」', state.welcomeN === 0 && state.welcome.includes('0 节授课安排'), state.welcome)
      c.check('D-18 空态课表区域显示空态且无 .tl-item', state.tlItems === 0 && state.emptyVisible && state.emptyText.some((t) => t.includes('今天没有授课安排')), JSON.stringify({ tlItems: state.tlItems, emptyText: state.emptyText.slice(0, 2) }).slice(0, 400))
      checkNoErrors(c, 'D-18 教师首页空态', errors)
    } catch (e) {
      details.D_empty = { error: e.message }
      c.check('D-18 空态钩子登录/渲染异常（记录真实结果）', false, e.message)
      await screenshot(page, qaDir, 'fail-report-fixes-teacher-home-empty').catch(() => {})
    } finally { await context.close() }
  }

  // ===================== E. D-20：教师显示名保存后同步右上角（不刷新 + 刷新后保留） =====================
  {
    const { context, page, errors } = await newContext(browser, 'desktop-1440')
    const NEW_NAME = '王老师测试'
    try {
      const login = await loginFirstTime(page, baseUrl, 'teacher', DEMO_ACCOUNTS.teacher.newPassword)
      c.check('D-20 教师登录成功', login.hash.startsWith('#/teacher/'), login.hash)
      await gotoHashScreen(page, '/teacher/profile')
      await settle(page, 280)
      await page.locator('#pf-name').waitFor({ state: 'visible', timeout: 5000 })
      await page.fill('#pf-name', NEW_NAME)
      const saveBtn = page.locator('.profile-pane button.btn-primary').filter({ hasText: '保存' }).first()
      await saveBtn.click()
      await page.waitForFunction(() => {
        const toast = [...document.querySelectorAll('.toast')].some((el) => (el.innerText || '').includes('资料已保存'))
        const btn = [...document.querySelectorAll('.profile-pane button')].find((el) => (el.innerText || '').includes('保存'))
        return toast || (!!btn && !btn.disabled && !/保存中/.test(btn.innerText || ''))
      }, null, { timeout: 6000 }).catch(() => {})
      await page.waitForTimeout(180)
      await page.waitForFunction((n) => (document.querySelector('.topbar .user')?.innerText || '').includes(n), NEW_NAME, { timeout: 3000 }).catch(() => {})
      await page.waitForFunction((n) => (document.querySelector('.card-tint h2')?.innerText || '').trim() === n, NEW_NAME, { timeout: 3000 }).catch(() => {})
      const beforeReload = await page.evaluate(() => ({
        topbar: (document.querySelector('.topbar .user')?.innerText || '').replace(/\s+/g, ' ').trim(),
        cardTitle: (document.querySelector('.card-tint h2')?.innerText || '').trim(),
        profileName: (document.querySelector('.profile-pane #pf-name')?.value || '').trim(),
        toast: [...document.querySelectorAll('.toast')].map((el) => (el.innerText || '').trim()).filter(Boolean)
      }))
      c.check('D-20 保存后右上角 .topbar .user 即时显示新显示名', beforeReload.topbar.includes(NEW_NAME), JSON.stringify(beforeReload))
      c.check('D-20 保存后资料卡主标题 .card-tint h2 同步为新显示名', beforeReload.cardTitle === NEW_NAME, JSON.stringify({ cardTitle: beforeReload.cardTitle, expected: NEW_NAME }))
      await openUserMenu(page)
      const menuName = await page.evaluate(() => (document.querySelector('.um-account-copy strong')?.innerText || '').trim())
      c.check('D-20 账号菜单 .um-account-copy strong 显示新显示名', menuName === NEW_NAME, menuName)
      await closeUserMenu(page)
      await page.reload({ waitUntil: 'load' })
      await settle(page, 350)
      await page.locator('.topbar .user').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {})
      await page.waitForFunction((n) => (document.querySelector('.topbar .user')?.innerText || '').includes(n), NEW_NAME, { timeout: 4000 }).catch(() => {})
      const afterReload = await page.evaluate(() => ({
        topbar: (document.querySelector('.topbar .user')?.innerText || '').replace(/\s+/g, ' ').trim(),
        stored: localStorage.getItem('mpe-display-names-v1')
      }))
      details.E = { beforeReload, menuName, afterReload }
      c.check('D-20 刷新后右上角仍显示新显示名', afterReload.topbar.includes(NEW_NAME), JSON.stringify(afterReload).slice(0, 300))
      checkNoErrors(c, 'D-20 教师显示名', errors)
    } catch (e) {
      c.check('D-20 场景异常', false, e.message)
      await screenshot(page, qaDir, 'fail-report-fixes-D20').catch(() => {})
    } finally { await context.close() }
  }

  // ===================== F. D-09：favicon 200 与登录页 console =====================
  {
    const { context, page, errors } = await newContext(browser, 'desktop-1440')
    try {
      const svgRes = await context.request.get(baseUrl + '/favicon.svg')
      const svgHeaders = svgRes.headers()
      const svgBody = await svgRes.body()
      const svgCt = (svgHeaders['content-type'] || '').toLowerCase()
      c.check('D-09 /favicon.svg 返回 200 且为真实 SVG', svgRes.status() === 200 && svgCt.includes('image/svg+xml') && svgBody.length > 0, JSON.stringify({ status: svgRes.status(), contentType: svgCt, bytes: svgBody.length }))
      const icoRes = await context.request.get(baseUrl + '/favicon.ico')
      const icoHeaders = icoRes.headers()
      const icoBody = await icoRes.body()
      const icoCt = (icoHeaders['content-type'] || '').toLowerCase()
      c.check('D-09 /favicon.ico 返回 200 且为真实 ICO', icoRes.status() === 200 && /image\/(x-icon|vnd\.microsoft\.icon)/.test(icoCt) && icoBody.length > 0, JSON.stringify({ status: icoRes.status(), contentType: icoCt, bytes: icoBody.length }))
      await page.goto(baseUrl + '/#/login?role=student', { waitUntil: 'load' })
      await settle(page, 300)
      const loginInfo = await page.evaluate(() => ({
        h1: (document.querySelector('h1')?.innerText || '').trim(),
        faviconLinks: [...document.querySelectorAll('link[rel~="icon"]')].map((el) => (el.getAttribute('href') || '').slice(0, 40))
      }))
      const faviconOrAuthErrors = errors.console.filter((t) => /favicon|404|401|unauthorized/i.test(t))
      details.F = { svg: { status: svgRes.status(), contentType: svgCt, bytes: svgBody.length }, ico: { status: icoRes.status(), contentType: icoCt, bytes: icoBody.length }, loginInfo, faviconOrAuthErrors }
      c.check('D-09 登录页打开后无 console error（无 favicon 404 / 无 401）', errors.console.length === 0 && faviconOrAuthErrors.length === 0 && errors.page.length === 0, JSON.stringify({ faviconOrAuthErrors, console: errors.console.slice(0, 5), page: errors.page.slice(0, 2) }).slice(0, 500))
    } catch (e) {
      c.check('D-09 favicon / 登录页 console 场景异常', false, e.message)
      await screenshot(page, qaDir, 'fail-report-fixes-D09').catch(() => {})
    } finally { await context.close() }
  }

  // ===================== G. D-19：演示模式账号设置预填 + 学生显示名同步 =====================
  {
    const { context, page, errors } = await newContext(browser, 'desktop-1440')
    try {
      const login = await loginFirstTime(page, baseUrl, 'teacher', DEMO_ACCOUNTS.teacher.newPassword)
      c.check('D-19 教师登录成功', login.hash.startsWith('#/teacher/'), login.hash)
      await settle(page, 280)
      await openUserMenu(page)
      await page.locator('#user-menu-panel .um-item').filter({ hasText: '账号设置' }).first().click()
      const hash = await waitHash(page, (h) => h.includes('/account-setup') && h.includes('from=account'), 5000)
      await settle(page, 350)
      await page.waitForFunction((expected) => {
        const el = document.querySelector('#setup-account')
        return !!el && el.value === expected
      }, DEMO_ACCOUNTS.teacher.account, { timeout: 5000 }).catch(() => {})
      const state = await page.evaluate(() => {
        const el = document.querySelector('#setup-account')
        const form = document.querySelector('.setup-form')
        const vis = (node) => {
          if (!node) return false
          const r = node.getBoundingClientRect(); const cs = getComputedStyle(node)
          return r.width > 2 && r.height > 2 && cs.display !== 'none' && cs.visibility !== 'hidden'
        }
        return {
          hash: location.hash,
          value: el ? el.value : null,
          disabled: el ? el.disabled : null,
          inputVisible: vis(el),
          formVisible: vis(form),
          title: (document.querySelector('#setup-title')?.innerText || '').trim(),
          cardText: (document.querySelector('.setup-card')?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 180)
        }
      })
      details.G = state
      c.check('D-19 账号设置页 hash 带 role=teacher 与 from=account', state.hash.includes('/account-setup') && state.hash.includes('role=teacher') && state.hash.includes('from=account'), state.hash)
      c.check('D-19 演示模式 #setup-account 预填教师账号且可编辑', state.value === DEMO_ACCOUNTS.teacher.account && state.disabled === false && state.inputVisible, JSON.stringify({ value: state.value, disabled: state.disabled, visible: state.inputVisible }))
      c.check('D-19 账号设置表单可见且不是首次设密页', state.formVisible && state.title.includes('账号与安全设置'), JSON.stringify({ title: state.title, formVisible: state.formVisible }))
      checkNoErrors(c, 'D-19 账号设置预填', errors)
    } catch (e) {
      c.check('D-19 账号设置预填场景异常', false, e.message)
      await screenshot(page, qaDir, 'fail-report-fixes-D19').catch(() => {})
    } finally { await context.close() }
  }
  {
    const { context, page, errors } = await newContext(browser, 'desktop-1440')
    const NEW_NAME = '马小薯测试'
    try {
      const login = await loginFirstTime(page, baseUrl, 'student', DEMO_ACCOUNTS.student.newPassword)
      c.check('学生显示名同步：学生登录成功', login.hash.startsWith('#/student/'), login.hash)
      await gotoHashScreen(page, '/student/profile')
      await settle(page, 280)
      await page.locator('#pf-name').waitFor({ state: 'visible', timeout: 5000 })
      await page.fill('#pf-name', NEW_NAME)
      await page.locator('.card-body button.btn-primary').filter({ hasText: '保存修改' }).first().click()
      await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some((el) => (el.innerText || '').includes('资料修改已保存')), null, { timeout: 6000 }).catch(() => {})
      await page.waitForTimeout(150)
      await page.waitForFunction((n) => (document.querySelector('.topbar .user')?.innerText || '').includes(n), NEW_NAME, { timeout: 3000 }).catch(() => {})
      const topbar = await page.evaluate(() => (document.querySelector('.topbar .user')?.innerText || '').replace(/\s+/g, ' ').trim())
      details.G_student = { topbar, newName: NEW_NAME }
      c.check('学生显示名保存后右上角即时同步', topbar.includes(NEW_NAME), topbar)
      checkNoErrors(c, '学生显示名同步', errors)
    } catch (e) {
      c.check('学生显示名同步场景异常', false, e.message)
      await screenshot(page, qaDir, 'fail-report-fixes-student-name').catch(() => {})
    } finally { await context.close() }
  }

  const result = { pass: c.pass.length, fail: c.fail.length, failures: c.fail.map((f) => f.name + ' | ' + f.extra) }
  writeJson(path.join(qaDir, 'e2e-report-fixes.json'), { time: new Date().toISOString(), ...result, details })
  return result
}
