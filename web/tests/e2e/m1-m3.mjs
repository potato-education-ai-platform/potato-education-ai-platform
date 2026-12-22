// E2E M1 体验修复 + M3 AI 配置与各端 AI 入口
import path from 'node:path'
import {
  DEMO_ACCOUNTS, newContext, loginFirstTime, logoutViaMenu, fillLoginForm, submitLogin,
  waitHash, settle, makeChecker, screenshot, writeJson
} from './lib/harness.mjs'

const CTX_DATE_RE = /202[0-5]-\d{2}-\d{2}/
const AI_KEY_PLAIN = 'sk-e2e-secret-key-123456wxyz'

async function gotoPath(page, p, extra = 260) {
  await page.evaluate((x) => { location.hash = '#' + x }, p)
  await page.waitForFunction((x) => location.hash.startsWith('#' + x), p, { timeout: 4000 }).catch(() => {})
  await settle(page, extra)
}
async function bodyText(page) {
  return await page.locator('body').innerText().catch(() => '')
}
async function waitButtonIdle(page, label, timeout = 5000) {
  try {
    await page.waitForFunction((l) => {
      const b = [...document.querySelectorAll('button')].find((el) => (el.innerText || '').trim() === l)
      return !!b && !b.disabled
    }, label, { timeout })
    return true
  } catch (e) { return false }
}
async function storageDump(page) {
  return await page.evaluate(() => {
    const out = []
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); out.push(k + '=' + localStorage.getItem(k)) }
    for (let i = 0; i < sessionStorage.length; i++) { const k = sessionStorage.key(i); out.push('S:' + k + '=' + sessionStorage.getItem(k)) }
    return out.join('\n')
  })
}
async function mockAiCfg(page) {
  return await page.evaluate(() => {
    try { const raw = localStorage.getItem('mpe-mock-db-v1:ai.config'); return raw ? JSON.parse(raw) : null } catch (e) { return null }
  })
}
async function openSettingsAiTab(page) {
  await gotoPath(page, '/admin/settings', 300)
  const tab = page.getByRole('tab', { name: /AI 服务配置/ }).first()
  await tab.waitFor({ state: 'visible', timeout: 4000 })
  await tab.click()
  await page.waitForSelector('#ai-base-url', { state: 'visible', timeout: 5000 })
  await page.waitForTimeout(250)
}

export default async function run({ browser, baseUrl, qaDir }) {
  const c = makeChecker()
  const details = {}

  // ===================== M1：登录字段级校验 / 帮助面板收起 / 官网滚动 / meta / 日期 =====================
  {
    const { context, page, errors } = await newContext(browser, 'mobile-390')
    try {
      // 官网：meta description + 「看看平台能做什么」滚动到角色入口
      await page.goto(baseUrl + '/#/', { waitUntil: 'load' })
      await settle(page, 420)
      const meta = await page.evaluate(() => document.querySelector('meta[name="description"]')?.getAttribute('content') || '')
      c.check('M1-7 首页存在 meta description（非空）', meta.trim().length >= 20, 'len=' + meta.trim().length + ' «' + meta.slice(0, 40) + '»')
      const rolesBefore = await page.evaluate(() => { const r = document.getElementById('roles')?.getBoundingClientRect(); return r ? { top: Math.round(r.top), vh: innerHeight, scrollY: Math.round(scrollY) } : null })
      c.check('M1-6 初始角色入口区在首屏之外可滚动到', !!rolesBefore && rolesBefore.top > 200, JSON.stringify(rolesBefore))
      const btn = page.getByRole('button', { name: /看看平台能做什么/ }).first()
      await btn.click()
      let rolesAfter = null
      for (let i = 0; i < 25; i++) {
        await page.waitForTimeout(120)
        rolesAfter = await page.evaluate(() => { const r = document.getElementById('roles')?.getBoundingClientRect(); return r ? { top: Math.round(r.top), vh: innerHeight, scrollY: Math.round(scrollY) } : null })
        if (rolesAfter && rolesAfter.top < rolesAfter.vh * 0.5 && rolesAfter.top > -160) break
      }
      c.check('M1-6 点击「看看平台能做什么」滚动到角色入口区（#roles 进入视口上部）', !!rolesAfter && rolesAfter.top < rolesAfter.vh * 0.5 && rolesAfter.top > -160 && rolesAfter.scrollY > 120, JSON.stringify(rolesAfter))
      await screenshot(page, qaDir, 'm1-site-roles-scroll-mobile')

      // 登录：只缺密码 → 仅密码字段 aria-invalid
      await page.goto(baseUrl + '/#/login?role=student', { waitUntil: 'load' })
      await settle(page, 300)
      await page.fill('#login-account', 'STU12345')
      await page.locator('.login-submit').click()
      await page.waitForTimeout(250)
      const accInvalid = await page.locator('#login-account').getAttribute('aria-invalid')
      const pwdInvalid = await page.locator('#login-password').getAttribute('aria-invalid')
      const pwdErr = await page.locator('#login-password-error').innerText().catch(() => '')
      const accErrCount = await page.locator('#login-account-error').count()
      const activeId = await page.evaluate(() => document.activeElement && document.activeElement.id)
      c.check('M1-4 只缺密码时仅密码字段 aria-invalid=true，账号不标红', pwdInvalid === 'true' && accInvalid !== 'true' && accErrCount === 0, JSON.stringify({ pwdInvalid, accInvalid, accErrCount, pwdErr: pwdErr.slice(0, 30), activeId }).slice(0, 220))
      c.check('M1-4 密码字段下方显示中文错误并聚焦密码输入框', pwdErr.includes('请输入登录密码') && activeId === 'login-password', JSON.stringify({ pwdErr, activeId }))
      await screenshot(page, qaDir, 'm1-login-password-field-error-mobile')

      // 切换角色帮助面板收起
      await page.locator('button[aria-controls="login-recovery-panel"]').click()
      await page.waitForTimeout(160)
      const panelOpen = await page.locator('#login-recovery-panel').isVisible().catch(() => false)
      await page.locator('#login-tab-teacher').click()
      await page.waitForTimeout(320)
      const panelAfter = await page.locator('#login-recovery-panel').isVisible().catch(() => false)
      const expanded = await page.locator('button[aria-controls="login-recovery-panel"]').getAttribute('aria-expanded')
      const hashNow = await page.evaluate(() => location.hash)
      c.check('M1-5 切换角色后帮助面板收起（aria-expanded=false、面板隐藏）', panelOpen && !panelAfter && expanded === 'false', JSON.stringify({ panelOpen, panelAfter, expanded, hashNow }).slice(0, 180))
      c.check('M1-5 切换角色更新 query.role=teacher', hashNow.includes('role=teacher'), hashNow)
      c.check('M1 登录/官网阶段无 console/page error', errors.console.length === 0 && errors.page.length === 0, JSON.stringify(errors).slice(0, 300))

      // 教师首页日期 = 当天（cnDate + 星期）
      errors.console.length = 0; errors.page.length = 0
      const loginT = await loginFirstTime(page, baseUrl, 'teacher', DEMO_ACCOUNTS.teacher.newPassword)
      c.check('M1 教师首次登录进入工作台', loginT.hash.startsWith('#/teacher/'), loginT.hash)
      await page.waitForTimeout(350)
      const dateExpect = await page.evaluate(() => {
        const d = new Date(); const wd = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()]
        return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + wd
      })
      const teacherBody = await bodyText(page)
      c.check('M1-8 教师首页日期与当天一致（含 ' + dateExpect + '）', teacherBody.includes(dateExpect), teacherBody.replace(/\s+/g, ' ').slice(0, 100))
      c.check('M1-8 教师首页不含写死的旧年份日期', !CTX_DATE_RE.test(teacherBody), (teacherBody.match(CTX_DATE_RE) || [''])[0])
      c.check('M1 教师首页无 console/page error', errors.console.length === 0 && errors.page.length === 0, JSON.stringify(errors).slice(0, 300))
    } catch (e) {
      c.check('M1 流程异常', false, e.message)
      await screenshot(page, qaDir, 'm1-error').catch(() => {})
    } finally { await context.close() }
  }

  // 学生作业日期：截止日相对今天（含「今天」+ 相对月日，无过期写死日期）
  {
    const { context, page, errors } = await newContext(browser, 'desktop-1440')
    try {
      const loginS = await loginFirstTime(page, baseUrl, 'student', DEMO_ACCOUNTS.student.newPassword)
      c.check('M1 学生首次登录进入工作台', loginS.hash.startsWith('#/student/'), loginS.hash)
      await gotoPath(page, '/student/homework', 320)
      const expected = await page.evaluate(() => {
        const fmt = (n) => { const d = new Date(); d.setDate(d.getDate() + n); const p = (x) => (x < 10 ? '0' : '') + x; return p(d.getMonth() + 1) + '-' + p(d.getDate()) }
        return { offsets: [-4, -3, -2, -1, 1, 2].map(fmt), today: fmt(0) }
      })
      const hwBody = await bodyText(page)
      const hit = expected.offsets.filter((x) => hwBody.includes(x))
      c.check('M1-8 学生作业页截止/发布日期按当天推算（含「今天」且含相对月日）', hwBody.includes('今天') && hit.length >= 2, JSON.stringify({ hit, expected: expected.offsets }).slice(0, 200))
      c.check('M1-8 学生作业页不含写死的旧年份日期', !CTX_DATE_RE.test(hwBody), (hwBody.match(CTX_DATE_RE) || [''])[0])
      c.check('M1 学生作业页无 console/page error', errors.console.length === 0 && errors.page.length === 0, JSON.stringify(errors).slice(0, 300))
      await screenshot(page, qaDir, 'm1-student-homework-dates')
    } catch (e) {
      c.check('M1 学生日期检查异常', false, e.message)
    } finally { await context.close() }
  }

  // ===================== M3：系统设置（无 AI 配置页签）+ 各端 AI 入口可用 =====================
  {
    const { context, page, errors } = await newContext(browser, 'desktop-1440')
    try {
      const loginA = await loginFirstTime(page, baseUrl, 'admin', DEMO_ACCOUNTS.admin.newPassword)
      c.check('M3 管理员首次登录进入工作台', loginA.hash.startsWith('#/admin/'), loginA.hash)
      errors.console.length = 0; errors.page.length = 0
      await gotoPath(page, '/admin/settings', 320)
      const settingsText = await bodyText(page)
      const tabTexts = await page.locator('[role="tab"]').allInnerTexts().catch(() => [])
      c.check('M3 系统设置不再包含 AI 服务配置页签', !settingsText.includes('AI 服务配置') && !tabTexts.some((t) => /AI/.test(t)), JSON.stringify(tabTexts).slice(0, 160))
      c.check('M3 系统设置无演示模拟/密钥内存等说明', !/演示模拟|仅保存在本页内存|API Key/.test(settingsText), settingsText.replace(/\s+/g, ' ').slice(0, 140))
      const nameInput = page.locator('#st-name')
      if (await nameInput.count()) {
        const before = await nameInput.inputValue()
        const newName = '马铃薯实验中学'
        await nameInput.fill(newName)
        await page.getByRole('button', { name: /保存配置/ }).first().click()
        await page.waitForTimeout(500)
        await page.reload({ waitUntil: 'load' }); await settle(page, 500)
        const after = await page.locator('#st-name').inputValue().catch(() => '')
        c.check('M3 学校基础信息保存后刷新仍在', after === newName, JSON.stringify({ before, after }))
      } else {
        c.check('M3 学校基础信息表单存在', false, '缺少 #st-name')
      }
      c.check('M3 设置页无 console/page error', errors.console.length === 0 && errors.page.length === 0, JSON.stringify(errors).slice(0, 300))

      // 管理端 AI 页：模拟可用，带模拟标注
      errors.console.length = 0; errors.page.length = 0
      await gotoPath(page, '/admin/ai', 500)
      const adminAiBody = await bodyText(page)
      c.check('M3 管理端 AI 助手可用并带模拟标注', adminAiBody.includes('AI 运营助手') && /演示模拟|AI 模拟/.test(adminAiBody) && !adminAiBody.includes('没能加载出来'), adminAiBody.replace(/\s+/g, ' ').slice(0, 140))
      const chatInput = page.locator('.chat-input input').first()
      if (await chatInput.count()) {
        await chatInput.fill('本周运营情况怎么样？')
        await page.locator('.chat-input button[type="submit"]').click()
        await page.waitForFunction(() => [...document.querySelectorAll('.chat-log .msg')].some((el) => /演示模拟|AI 模拟/.test(el.innerText || '') && !el.classList.contains('msg-me')), null, { timeout: 6000 }).catch(() => {})
        const chatLog = await page.locator('.chat-log').innerText().catch(() => '')
        c.check('M3 管理端 AI 发送后收到模拟回复标注', /演示模拟|AI 模拟/.test(chatLog) && chatLog.length > 10, chatLog.replace(/\s+/g, ' ').slice(0, 140))
      }
      c.check('M3 管理端 AI 页无 console/page error', errors.console.length === 0 && errors.page.length === 0, JSON.stringify(errors).slice(0, 300))

      const logoutHash = await logoutViaMenu(page)
      c.check('M3 管理员退出登录', logoutHash.startsWith('#/login'), logoutHash)
      const rolePages = [['student', '/student/ai-tutor', '学生'], ['teacher', '/teacher/ai', '教师'], ['parent', '/parent/ai', '家长']]
      const roleSummary = {}
      for (const [role, p, label] of rolePages) {
        const rl = await loginFirstTime(page, baseUrl, role, DEMO_ACCOUNTS[role].newPassword)
        if (!rl.hash.startsWith('#/' + role + '/')) {
          c.check('M3 ' + label + '端首登失败，无法检查 AI 入口', false, rl.hash)
          continue
        }
        errors.console.length = 0; errors.page.length = 0
        await gotoPath(page, p, 550)
        await page.waitForTimeout(300)
        const txt = await bodyText(page)
        const ok = /演示模拟|AI 模拟/.test(txt) && !/没能加载出来/.test(txt) && errors.console.length === 0 && errors.page.length === 0
        c.check('M3 ' + label + '端 AI 页（' + p + '）可用并带模拟标注，无 console/page error', ok, JSON.stringify({ snippet: txt.replace(/\s+/g, ' ').slice(0, 110), errors }).slice(0, 240))
        roleSummary[role] = { ok, errors: errors.console.length + errors.page.length }
        if (role === 'student') await screenshot(page, qaDir, 'm3-student-ai-available-mobile')
        await logoutViaMenu(page)
      }
      details.roles = roleSummary
    } catch (e) {
      c.check('M3 流程异常', false, e.message)
      await screenshot(page, qaDir, 'm3-error').catch(() => {})
    } finally { await context.close() }
  }

  writeJson(path.join(qaDir, 'e2e-m1-m3.json'), { time: new Date().toISOString(), pass: c.pass.length, fail: c.fail.length, failures: c.fail, details })
  return { name: 'm1-m3', pass: c.pass.length, fail: c.fail.length, failures: c.fail.map((f) => f.name + ' | ' + f.extra) }
}
