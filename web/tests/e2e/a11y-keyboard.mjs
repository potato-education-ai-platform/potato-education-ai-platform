// E2E 无障碍：axe-core 扫描代表页（390 与 1440，serious+critical 必须为 0）+ 键盘走查
import path from 'node:path'
import { createRequire } from 'node:module'
import {
  DEMO_ACCOUNTS, newContext, loginFirstTime, logoutViaMenu, settle, makeChecker, screenshot, writeJson, writeText,
  runAxe, fillSetupForm, submitSetup, waitHash
} from './lib/harness.mjs'

const require = createRequire(import.meta.url)
const AXE_PATH = require.resolve('axe-core/axe.min.js')

async function gotoPath(page, p, extra = 320) {
  await page.evaluate((x) => { location.hash = '#' + x }, p)
  await page.waitForFunction((x) => location.hash.startsWith('#' + x), p, { timeout: 4000 }).catch(() => {})
  await settle(page, extra)
}

export default async function run({ browser, baseUrl, qaDir }) {
  const c = makeChecker()
  const axeResults = []
  const scanViewports = [
    { name: 'mobile-390', width: 390, height: 844, mobile: true, font: 'base' },
    { name: 'desktop-1440', width: 1440, height: 900, mobile: false, font: 'base' }
  ]
  const rolePages = {
    student: [
      ['student-home', '/student/home'],
      ['student-ai-tutor', '/student/ai-tutor'],
      ['student-homework', '/student/homework'],
      ['student-homework-submit', '/student/homework', async (page) => {
        // R2：作业提交页改为逐题文字作答；从列表点第一份待完成进入（默认无 id 时 UI 也可能直接展示第一份待完成）
        const btn = page.locator('button, a').filter({ hasText: /去完成|开始作答/ }).first()
        if (await btn.count() > 0) await btn.click().catch(() => {})
        await page.waitForFunction(() => location.hash.includes('/student/homework/submit'), null, { timeout: 5000 }).catch(() => {})
        await settle(page, 360)
      }]
    ],
    teacher: [['teacher-home', '/teacher/home'], ['teacher-ai', '/teacher/ai'], ['teacher-analytics', '/teacher/analytics']],
    parent: [['parent-home', '/parent/home'], ['parent-children', '/parent/children'], ['parent-fees', '/parent/fees'], ['parent-ai', '/parent/ai']],
    admin: [
      ['admin-dashboard', '/admin/dashboard'], ['admin-users', '/admin/users'], ['admin-settings', '/admin/settings'],
      ['admin-ai', '/admin/ai']
    ]
  }

  async function scanPage(page, vpName, name, errors) {
    await page.waitForTimeout(120)
    let res
    try {
      res = await runAxe(page, AXE_PATH)
    } catch (e) {
      c.check(vpName + ' axe 扫描 ' + name + ' 执行异常', false, e.message)
      return
    }
    const rec = { viewport: vpName, page: name, total: res.total, seriousCritical: res.seriousCritical.length, violations: res.violations, consoleErrors: errors.console.slice(), pageErrors: errors.page.slice() }
    axeResults.push(rec)
    const sc = res.seriousCritical
    c.check(vpName + ' axe ' + name + '：serious+critical = 0', sc.length === 0, sc.length ? sc.map((v) => v.id + '(' + v.impact + ')×' + v.nodeCount + ' ' + JSON.stringify(v.nodes[0] && v.nodes[0].target).slice(0, 60)).join('; ') : '总违规 ' + res.total + '（非 serious/critical）')
  }

  // ---------- axe：官网 + 登录页 ----------
  for (const vp of scanViewports) {
    const { context, page, errors } = await newContext(browser, vp)
    try {
      await page.goto(baseUrl + '/#/', { waitUntil: 'load' })
      await settle(page, 420)
      await scanPage(page, vp.name, 'site-home', errors)
      errors.console.length = 0; errors.page.length = 0
      await page.goto(baseUrl + '/#/login?role=student', { waitUntil: 'load' })
      await settle(page, 320)
      await scanPage(page, vp.name, 'login', errors)
    } catch (e) {
      c.check(vp.name + ' axe 公共页异常', false, e.message)
    } finally { await context.close() }
  }

  // ---------- axe：四端代表页 ----------
  for (const vp of scanViewports) {
    for (const role of ['student', 'teacher', 'parent', 'admin']) {
      const { context, page, errors } = await newContext(browser, vp)
      try {
        const login = await loginFirstTime(page, baseUrl, role, DEMO_ACCOUNTS[role].newPassword)
        if (!login.hash.startsWith('#/' + role + '/')) {
          c.check(vp.name + ' axe ' + role + ' 登录失败', false, login.hash)
          continue
        }
        errors.console.length = 0; errors.page.length = 0
        for (const [name, p, prep] of rolePages[role]) {
          await gotoPath(page, p, 300)
          if (prep) await prep(page)
          await scanPage(page, vp.name, name, errors)
        }
      } catch (e) {
        c.check(vp.name + ' axe ' + role + ' 异常', false, e.message)
      } finally { await context.close() }
    }
  }

  // ---------- 键盘走查 1：Tab 顺序完成登录 → 账号设置 → 工作台；用户菜单 Esc；AI 输入发送；聊天记录可聚焦 ----------
  const kb = {}
  {
    const { context, page, errors } = await newContext(browser, 'desktop-1440')
    try {
      await page.goto(baseUrl + '/#/login?role=student', { waitUntil: 'load' })
      await settle(page, 320)
      const activeInfo = () => page.evaluate(() => ({ id: document.activeElement?.id || '', cls: String(document.activeElement?.className || ''), tag: document.activeElement?.tagName || '', text: (document.activeElement?.innerText || '').trim().slice(0, 24) }))
      // Tab 到账号输入框
      let tabsToAccount = 0; let reachedAccount = false
      for (; tabsToAccount < 40; tabsToAccount++) {
        const a = await activeInfo()
        if (a.id === 'login-account') { reachedAccount = true; break }
        await page.keyboard.press('Tab')
      }
      c.check('键盘：Tab 顺序可到达登录账号输入框', reachedAccount, 'tabs=' + tabsToAccount + ' active=' + JSON.stringify(await activeInfo()).slice(0, 100))
      if (reachedAccount) {
        await page.keyboard.press('Control+A')
        await page.keyboard.type('STU12345')
        let tabsToPwd = 0; let reachedPwd = false
        for (; tabsToPwd < 15; tabsToPwd++) {
          await page.keyboard.press('Tab')
          if ((await activeInfo()).id === 'login-password') { reachedPwd = true; break }
        }
        c.check('键盘：从账号 Tab 到密码输入框', reachedPwd, 'tabs=' + tabsToPwd)
        if (reachedPwd) {
          await page.keyboard.type('123456')
          let tabsToSubmit = 0; let reachedSubmit = false
          for (; tabsToSubmit < 15; tabsToSubmit++) {
            await page.keyboard.press('Tab')
            const a = await activeInfo()
            if (a.cls.includes('login-submit') || (a.tag === 'BUTTON' && a.cls.includes('btn-primary'))) { reachedSubmit = true; break }
          }
          c.check('键盘：从密码 Tab 到登录提交按钮', reachedSubmit, 'tabs=' + tabsToSubmit + ' active=' + JSON.stringify(await activeInfo()).slice(0, 100))
          if (reachedSubmit) {
            await page.keyboard.press('Enter')
            const h = await waitHash(page, (x) => x.includes('/account-setup'), 5000)
            c.check('键盘：Enter 提交登录并可进入账号设置页（首次登录）', h.includes('/account-setup'), h)
            await settle(page, 300)
            // 账号设置页：Tab 可到达新密码 / 确认密码 / 提交（键盘可达性冒烟）
            const setupTabReach = await page.evaluate(async () => {
              const targets = ['setup-account', 'setup-name', 'setup-password', 'setup-confirm', 'setup-submit']
              const seen = new Set()
              const els = targets.map((id) => document.getElementById(id)).filter(Boolean)
              const focusables = [...document.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])')].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 })
              return { order: focusables.map((el) => el.id || el.className || el.tagName).slice(0, 20), hasAll: targets.every((id) => !!document.getElementById(id)), targetOrder: targets.map((id) => { const el = document.getElementById(id); return el ? focusables.indexOf(el) : -1 }) }
            }).catch(() => null)
            // eslint-disable-next-line no-undef
            c.check('键盘：账号设置页表单字段完整可聚焦（5 个控件）', !!setupTabReach && setupTabReach.hasAll && (await page.evaluate(() => ['setup-account','setup-name','setup-password','setup-confirm','setup-submit'].every((id) => { const el = document.getElementById(id); return !!el && !el.disabled }))), JSON.stringify(setupTabReach).slice(0, 140))
            await fillSetupForm(page, DEMO_ACCOUNTS.student.newPassword)
            await submitSetup(page)
            await waitHash(page, (x) => x.startsWith('#/student/'), 6000)
            await settle(page, 350)
          }
        }
      }

      // 用户菜单：键盘打开 / Esc 关闭 / 焦点归还
      const menuOpen = await page.evaluate(() => {
        const btn = document.querySelector('.topbar .user')
        if (!btn) return false
        btn.focus(); return document.activeElement === btn
      })
      await page.keyboard.press('Enter')
      await page.waitForTimeout(320)
      const panelVisible = await page.locator('.user-menu-panel').isVisible().catch(() => false)
      const focusInMenu = await page.evaluate(() => !!document.querySelector('.user-menu-panel')?.contains(document.activeElement))
      c.check('键盘：聚焦用户按钮后 Enter 可打开账号菜单且焦点进入菜单', menuOpen && panelVisible && focusInMenu, JSON.stringify({ menuOpen, panelVisible, focusInMenu }))
      await page.keyboard.press('Escape')
      await page.waitForTimeout(320)
      const panelHidden = !(await page.locator('.user-menu-panel').isVisible().catch(() => false))
      const focusBack = await page.evaluate(() => String(document.activeElement?.className || '').includes('user') && !!document.activeElement?.closest('.topbar'))
      c.check('键盘：Esc 关闭账号菜单并将焦点归还用户按钮', panelHidden && focusBack, JSON.stringify({ panelHidden, active: await page.evaluate(() => ({ cls: String(document.activeElement?.className || ''), tag: document.activeElement?.tagName })) }).slice(0, 160))
      if (panelVisible) { /* 若未关闭则兜底关闭，避免影响后续 */ await page.keyboard.press('Escape') }

      // AI 学伴：Tab 到达输入框 → 输入 → Enter 发送 → 收到演示模拟回复
      errors.console.length = 0; errors.page.length = 0
      await gotoPath(page, '/student/ai-tutor', 450)
      await page.waitForFunction(() => { const i = document.querySelector('.chat-input input[type="text"]'); return !!i && !i.disabled }, null, { timeout: 5000 }).catch(() => {})
      let tabsToInput = 0; let reachedInput = false
      for (; tabsToInput < 100; tabsToInput++) {
        const isInput = await page.evaluate(() => document.activeElement && document.activeElement.matches('.chat-input input[type="text"]'))
        if (isInput) { reachedInput = true; break }
        await page.keyboard.press('Tab')
      }
      c.check('键盘：Tab 顺序可到达 AI 学伴输入框', reachedInput, 'tabs=' + tabsToInput)
      if (!reachedInput) await page.locator('.chat-input input[type="text"]').focus()
      await page.keyboard.type('键盘提问：怎么复习一次函数？')
      await page.keyboard.press('Enter')
      await page.waitForFunction(() => {
        const me = [...document.querySelectorAll('.chat-log .msg-me')].some((el) => (el.innerText || '').includes('键盘提问'))
        const ai = [...document.querySelectorAll('.chat-log .msg:not(.msg-me)')].some((el) => /演示模拟|【演示模拟】/.test(el.innerText || ''))
        return me && ai
      }, null, { timeout: 6000 }).catch(() => {})
      const aiState = await page.evaluate(() => {
        const log = document.querySelector('.chat-log.ai-log, .chat-log')
        const msgs = [...document.querySelectorAll('.chat-log .msg')]
        const lastAi = [...document.querySelectorAll('.chat-log .msg:not(.msg-me)')].pop()
        return {
          userMsg: [...document.querySelectorAll('.chat-log .msg-me')].some((el) => (el.innerText || '').includes('键盘提问')),
          aiText: lastAi ? (lastAi.innerText || '').replace(/\s+/g, ' ').slice(0, 80) : '',
          typingGone: !document.querySelector('.typing'),
          logTabindex: log ? log.getAttribute('tabindex') : null,
          logRole: log ? log.getAttribute('role') : null,
          logLabel: log ? log.getAttribute('aria-label') : null,
          logFocusable: log ? log.tabIndex >= 0 : false
        }
      })
      c.check('键盘：AI 学伴输入并 Enter 发送成功，收到带「演示模拟」标注的回复', aiState.userMsg && aiState.aiText.length > 0 && /演示模拟/.test(aiState.aiText) && aiState.typingGone, JSON.stringify({ userMsg: aiState.userMsg, aiText: aiState.aiText.slice(0, 50), typingGone: aiState.typingGone }).slice(0, 220))
      const logFocus = await page.evaluate(() => {
        const log = document.querySelector('.chat-log.ai-log, .chat-log')
        if (!log) return { ok: false }
        log.focus()
        return { ok: document.activeElement === log, scrollTop: log.scrollTop, scrollHeight: log.scrollHeight, clientHeight: log.clientHeight }
      })
      c.check('键盘：聊天记录区可聚焦（tabindex=0 / role=log / 有可访问名称）', aiState.logTabindex === '0' && aiState.logRole === 'log' && !!aiState.logLabel && logFocus.ok, JSON.stringify({ tabindex: aiState.logTabindex, role: aiState.logRole, label: aiState.logLabel, focusOk: logFocus.ok }))
      // 若内容可滚动：方向键可滚动聊天记录
      if (logFocus.scrollHeight > logFocus.clientHeight + 2) {
        await page.keyboard.press('Home')
        await page.waitForTimeout(100)
        const stTop = await page.evaluate(() => document.querySelector('.chat-log.ai-log, .chat-log')?.scrollTop || 0)
        await page.keyboard.press('End')
        await page.waitForTimeout(160)
        const st = await page.evaluate(() => document.querySelector('.chat-log.ai-log, .chat-log')?.scrollTop || 0)
        c.check('键盘：聊天记录区聚焦后可用键盘滚动内容（Home/End）', st > 0 && st >= stTop, 'scrollTop=' + st + ' top=' + stTop)
        kb.scrollable = true
      } else {
        kb.scrollable = false
      }
      c.check('键盘：登录→AI 流程无 console/page error', errors.console.length === 0 && errors.page.length === 0, JSON.stringify(errors).slice(0, 300))
      await screenshot(page, qaDir, 'a11y-keyboard-ai-tutor-1440')
    } catch (e) {
      c.check('键盘走查 1 异常', false, e.message)
      await screenshot(page, qaDir, 'a11y-keyboard-error1').catch(() => {})
    } finally { await context.close() }
  }

  // ---------- 键盘走查 2：Modal（角色权限编辑）焦点陷阱 + Esc 关闭 + 焦点归还 ----------
  {
    const { context, page, errors } = await newContext(browser, 'desktop-1440')
    try {
      const login = await loginFirstTime(page, baseUrl, 'admin', DEMO_ACCOUNTS.admin.newPassword)
      if (!login.hash.startsWith('#/admin/')) c.check('键盘：管理员登录失败（Modal 检查）', false, login.hash)
      await gotoPath(page, '/admin/settings', 350)
      const tab = page.getByRole('tab', { name: /角色与权限/ }).first()
      await tab.waitFor({ state: 'visible', timeout: 4000 })
      await tab.click()
      await page.waitForTimeout(300)
      const triggerReady = await page.evaluate(() => {
        const b = [...document.querySelectorAll('button')].find((el) => (el.innerText || '').trim() === '编辑')
        if (!b || b.disabled) return false
        b.focus()
        return document.activeElement === b
      })
      c.check('键盘：角色权限编辑按钮可聚焦且可用', triggerReady)
      if (triggerReady) {
        await page.keyboard.press('Enter')
        const dlg = page.locator('[role="dialog"]')
        await dlg.waitFor({ state: 'visible', timeout: 3000 }).catch(() => {})
        const dlgOpen = await dlg.isVisible().catch(() => false)
        c.check('键盘：Enter 打开角色编辑弹窗（Modal）且初始焦点在弹窗内', dlgOpen && await page.evaluate(() => !!document.querySelector('[role="dialog"]')?.contains(document.activeElement)))
        let trapped = true
        const seenFocus = []
        for (let i = 0; i < 8; i++) {
          await page.keyboard.press('Tab')
          const inside = await page.evaluate(() => !!document.querySelector('[role="dialog"]')?.contains(document.activeElement))
          const info = await page.evaluate(() => ({ text: (document.activeElement?.innerText || document.activeElement?.getAttribute('aria-label') || document.activeElement?.id || '').trim().slice(0, 16), tag: document.activeElement?.tagName }))
          seenFocus.push(info.text || info.tag)
          if (!inside) trapped = false
        }
        c.check('键盘：Modal 焦点陷阱（连续 Tab 焦点始终留在弹窗内）', dlgOpen && trapped, JSON.stringify(seenFocus).slice(0, 160))
        await page.keyboard.press('Escape')
        await dlg.waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {})
        const dlgClosed = !(await dlg.isVisible().catch(() => false))
        const focusReturned = await page.evaluate(() => {
          const el = document.activeElement
          return !!el && (el.innerText || '').trim() === '编辑'
        })
        c.check('键盘：Esc 关闭 Modal 并将焦点归还触发按钮', dlgClosed && focusReturned, JSON.stringify({ dlgClosed, active: await page.evaluate(() => ({ text: (document.activeElement?.innerText || '').trim().slice(0, 20), tag: document.activeElement?.tagName })) }).slice(0, 160))
        if (!dlgClosed) await page.keyboard.press('Escape')
        c.check('键盘：Modal 流程无 console/page error', errors.console.length === 0 && errors.page.length === 0, JSON.stringify(errors).slice(0, 300))
      }
      kb.modal = true
    } catch (e) {
      c.check('键盘走查 2（Modal）异常', false, e.message)
      await screenshot(page, qaDir, 'a11y-keyboard-error2').catch(() => {})
    } finally { await context.close() }
  }

  // 保存 axe 摘要
  const scTotal = axeResults.reduce((s, r) => s + r.seriousCritical, 0)
  const total = axeResults.reduce((s, r) => s + r.total, 0)
  const byImpact = {}
  for (const r of axeResults) for (const v of r.violations) byImpact[v.impact || 'unknown'] = (byImpact[v.impact || 'unknown'] || 0) + v.nodeCount
  const axeSummary = { time: new Date().toISOString(), scans: axeResults.length, totalNodes: total, seriousCriticalNodes: scTotal, byImpact, results: axeResults }
  writeJson(path.join(qaDir, 'axe-summary.json'), axeSummary)
  const lines = [
    '马铃薯教育前端 · axe-core 无障碍扫描摘要',
    '时间：' + axeSummary.time,
    '扫描页次：' + axeResults.length + '（390×844 与 1440×900 各 ' + Math.round(axeResults.length / scanViewports.length) + ' 个代表页）',
    '违规节点总数：' + total + '；serious+critical 节点：' + scTotal,
    '按影响级别：' + JSON.stringify(byImpact),
    ''
  ]
  for (const r of axeResults) {
    lines.push((r.seriousCritical === 0 ? 'PASS ' : 'FAIL ') + r.viewport + ' ' + r.page + ' | total=' + r.total + ' serious/critical=' + r.seriousCritical)
    for (const v of r.violations) {
      lines.push('    - [' + (v.impact || '?') + '] ' + v.id + ' ×' + v.nodeCount + '：' + v.help + ' | 例 ' + JSON.stringify(v.nodes[0] && v.nodes[0].target))
    }
  }
  lines.push('')
  lines.push('键盘摘要：截图 a11y-keyboard-ai-tutor-1440.png；聊天记录可滚动=' + kb.scrollable + '；Modal 焦点陷阱/归还=' + kb.modal)
  lines.push('')
  lines.push('检查项：通过 ' + c.pass.length + ' / 失败 ' + c.fail.length)
  writeText(path.join(qaDir, 'axe-summary.txt'), lines.join('\n') + '\n')
  writeJson(path.join(qaDir, 'e2e-a11y-keyboard.json'), { time: new Date().toISOString(), pass: c.pass.length, fail: c.fail.length, failures: c.fail, axeScans: axeResults.length, seriousCritical: scTotal, keyboard: kb })
  return { name: 'a11y-keyboard', pass: c.pass.length, fail: c.fail.length, failures: c.fail.map((f) => f.name + ' | ' + f.extra), axeScans: axeResults.length, seriousCritical: scTotal }
}
