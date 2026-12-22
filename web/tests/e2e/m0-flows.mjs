// E2E M0 界面验收：M0-1 幂等（三连切换 + 连点提交）/ M0-2 绑定孩子全流程 / M0-3 首次改密
import path from 'node:path'
import {
  DEMO_ACCOUNTS, newContext, loginFirstTime, logoutViaMenu, fillLoginForm, submitLogin,
  waitHash, settle, makeChecker, screenshot, writeJson, fillSetupForm, submitSetup
} from './lib/harness.mjs'

const BUILTIN = ['123456', '12345678', '1234567', 'admin12345']

async function gotoPath(page, p) {
  await page.evaluate((x) => { location.hash = '#' + x }, p)
  await page.waitForFunction((x) => location.hash.startsWith('#' + x), p, { timeout: 4000 }).catch(() => {})
  await settle(page, 220)
}

export default async function run({ browser, baseUrl, qaDir }) {
  const c = makeChecker()
  const details = {}

  // ===================== M0-1：管理端禁用/启用三连 + 连点提交 =====================
  {
    const { context, page, errors } = await newContext(browser, 'desktop-1440')
    try {
      const login = await loginFirstTime(page, baseUrl, 'admin', DEMO_ACCOUNTS.admin.newPassword)
      c.check('M0-1 管理员首次登录进入工作台', login.hash.startsWith('#/admin/'), login.hash)
      await gotoPath(page, '/admin/users')
      const row = page.locator('tbody tr').first()
      await row.waitFor({ state: 'visible', timeout: 4000 }).catch(() => {})
      const readRow = async () => {
        const text = await row.innerText().catch(() => '')
        const btnText = (await row.locator('.ops button').last().innerText().catch(() => '')).trim()
        const disabled = await row.locator('.ops button').last().isDisabled().catch(() => false)
        return { text, btnText, disabled }
      }
      const readStored = async () => await page.evaluate(() => {
        try { const raw = localStorage.getItem('mpe-mock-db-v1:admin.users'); return raw ? JSON.parse(raw) : null } catch (e) { return null }
      })
      const seq = [
        { op: '禁用', statusText: '已禁用', stored: 'disabled' },
        { op: '启用', statusText: '正常', stored: 'ok' },
        { op: '禁用', statusText: '已禁用', stored: 'disabled' }
      ]
      let prevState = await readRow()
      c.check('M0-1 初始首行状态为正常且按钮为「禁用」', prevState.text.includes('正常') && prevState.btnText === '禁用', JSON.stringify(prevState).slice(0, 120))
      for (let i = 0; i < seq.length; i++) {
        const step = seq[i]
        const before = await readRow()
        const btn = row.locator('.ops button').last()
        await btn.click()
        const dialog = page.locator('[role="alertdialog"]')
        await dialog.waitFor({ state: 'visible', timeout: 2500 }).catch(() => {})
        c.check('M0-1 第 ' + (i + 1) + ' 次「' + step.op + '」先弹出二次确认', await dialog.isVisible().catch(() => false))
        const confirmBtn = dialog.locator('button', { hasText: /^确认$/ }).first()
        await confirmBtn.click()
        await dialog.waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {})
        await page.waitForFunction((expected) => {
          const tr = document.querySelector('tbody tr'); if (!tr) return false
          return (tr.innerText || '').includes(expected)
        }, step.statusText, { timeout: 4000 }).catch(() => {})
        await page.waitForTimeout(120)
        const after = await readRow()
        const stored = await readStored()
        const storedStatus = stored && stored.list && stored.list[0] ? stored.list[0].status : null
        const ok = after.text.includes(step.statusText) && storedStatus === step.stored && !after.disabled
        c.check('M0-1 第 ' + (i + 1) + ' 次点击「' + step.op + '」生效（UI + mockDb 均更新）', ok, JSON.stringify({ btnBefore: before.btnText, after: after.text.replace(/\s+/g, ' ').slice(0, 60), btnAfter: after.btnText, storedStatus }).slice(0, 200))
        c.check('M0-1 第 ' + (i + 1) + ' 次操作后按钮恢复可用', !after.disabled, 'disabled=' + after.disabled)
      }
      // 刷新后持久化仍为已禁用（证明第三次操作真正执行 resolver，而非复用旧缓存结果）
      await page.reload({ waitUntil: 'load' })
      await settle(page, 600)
      const afterReload = await readRow()
      c.check('M0-1 三次切换后刷新：状态仍为已禁用（第三次操作已持久化）', afterReload.text.includes('已禁用'), afterReload.text.replace(/\s+/g, ' ').slice(0, 100))
      c.check('M0-1 切换流程无 console/page error', errors.console.length === 0 && errors.page.length === 0, JSON.stringify(errors).slice(0, 300))

      // ---- 连点提交只执行一次：新增用户 ----
      errors.console.length = 0; errors.page.length = 0
      const beforeUsers = await readStored()
      const beforeCount = beforeUsers && beforeUsers.list ? beforeUsers.list.length : 0
      await page.getByRole('button', { name: /新增用户/ }).first().click()
      const addDialog = page.locator('[role="dialog"]').filter({ hasText: '新增用户' }).first()
      await addDialog.waitFor({ state: 'visible', timeout: 3000 })
      await page.fill('#ua-name', '连点测试同学')
      await page.fill('#ua-phone', '13800001111')
      const dbl = await page.evaluate(async () => {
        const dlg = [...document.querySelectorAll('[role="dialog"]')].find((el) => (el.innerText || '').includes('新增用户'))
        if (!dlg) return { err: 'no dialog' }
        const btn = [...dlg.querySelectorAll('button')].find((el) => (el.innerText || '').trim() === '创建账号')
        if (!btn) return { err: 'no button' }
        // 同步连点两次（模拟连点）：第一次点击后 Vue 在同一帧内尚未完成 DOM 更新，需等一个渲染周期再检查禁用/加载态
        btn.click()
        btn.click()
        await new Promise((resolve) => setTimeout(resolve, 40))
        const disabledAfterFirst = btn.disabled === true || /正在创建/.test(btn.innerText || '')
        return { disabledAfterFirst }
      })
      c.check('M0-1 连点提交：首次点击后按钮同步禁用/进入 loading', dbl.disabledAfterFirst === true, JSON.stringify(dbl))
      await page.waitForFunction(() => !document.querySelector('[role="dialog"]'), null, { timeout: 5000 }).catch(() => {})
      await page.waitForTimeout(350)
      const afterUsers = await readStored()
      const list = afterUsers && afterUsers.list ? afterUsers.list : []
      const nameCountStored = list.filter((u) => u.name === '连点测试同学').length
      const nameCountUi = await page.evaluate(() => {
        const count = (document.body.innerText.match(/连点测试同学/g) || []).length
        return count
      })
      c.check('M0-1 连点两次「创建账号」：mockDb 只新增 1 条用户', nameCountStored === 1 && list.length === beforeCount + 1, JSON.stringify({ beforeCount, after: list.length, nameCountStored }).slice(0, 160))
      c.check('M0-1 连点后 UI 列表只出现一条新用户', nameCountUi === 1, 'ui count=' + nameCountUi)
      await screenshot(page, qaDir, 'm0-1-admin-users-after-add')
    } catch (e) {
      c.check('M0-1 流程异常', false, e.message)
      await screenshot(page, qaDir, 'm0-1-error').catch(() => {})
    } finally { await context.close() }
  }

  // ===================== M0-2：家长绑定孩子全流程 =====================
  {
    const { context, page, errors } = await newContext(browser, 'mobile-390')
    try {
      const login = await loginFirstTime(page, baseUrl, 'parent', DEMO_ACCOUNTS.parent.newPassword)
      c.check('M0-2 家长首次登录进入工作台', login.hash.startsWith('#/parent/'), login.hash)
      await gotoPath(page, '/parent/children')
      const topText = async () => (await page.locator('.topbar').innerText().catch(() => '')).replace(/\s+/g, ' ').trim()
      const topBefore = await topText()
      const bodyBefore = await page.locator('body').innerText()
      c.check('M0-2 初始顶栏与页面显示当前孩子马小薯', topBefore.includes('马小薯') && bodyBefore.includes('当前正在查看'), topBefore.slice(0, 80))

      // 打开绑定弹窗
      await page.getByRole('button', { name: /绑定新孩子/ }).first().click()
      const dlg = page.locator('[role="dialog"]').filter({ hasText: '绑定新孩子' }).first()
      await dlg.waitFor({ state: 'visible', timeout: 3000 })
      await page.fill('#cd-bind-no', '20269901')

      // 1) 未获取校验码直接提交 → 拒绝
      await dlg.getByRole('button', { name: /^绑定$/ }).click()
      await page.waitForTimeout(200)
      const err1 = await page.locator('#cd-bind-code-err').innerText().catch(() => '')
      c.check('M0-2 未获取验证码提交被拒（字段级提示）', /请先获取校验码|请先获取验证码/.test(err1), err1)
      c.check('M0-2 被拒后弹窗仍停留且未进入待确认', (await dlg.isVisible()) && !(await page.locator('#cv-pending-title').isVisible().catch(() => false)))

      // 2) 获取本地校验码 → 显示 6 位码 + 倒计时；格式/错误码被拒
      await dlg.getByRole('button', { name: /获取校验码/ }).click()
      await page.waitForFunction(() => {
        const el = document.querySelector('#cd-bind-code-hint')
        return !!(el && /\d{6}/.test(el.innerText || ''))
      }, null, { timeout: 4000 }).catch(() => {})
      const hint = await page.locator('#cd-bind-code-hint').innerText().catch(() => '')
      const issuedCode = (hint.match(/\d{6}/) || [''])[0]
      const codeBtnText = await dlg.locator('.input-group button').innerText().catch(() => '')
      c.check('M0-2 获取校验码后显示 6 位本地校验码与倒计时', issuedCode.length === 6 && /本地校验码/.test(hint) && /\d+\s*秒后可重发/.test(codeBtnText), JSON.stringify({ hint: hint.slice(0, 60), codeBtnText }))
      await page.fill('#cd-bind-code', '12345')
      await dlg.getByRole('button', { name: /^绑定$/ }).click()
      await page.waitForTimeout(180)
      const err2 = await page.locator('#cd-bind-code-err').innerText().catch(() => '')
      c.check('M0-2 5 位非法验证码被字段级拒绝', err2.includes('6 位'), err2)
      await page.fill('#cd-bind-code', 'abcdef')
      await dlg.getByRole('button', { name: /^绑定$/ }).click()
      await page.waitForTimeout(180)
      const err3 = await page.locator('#cd-bind-code-err').innerText().catch(() => '')
      c.check('M0-2 非数字验证码被字段级拒绝', err3.includes('6 位'), err3)
      const wrongCode = issuedCode === '000000' ? '111111' : '000000'
      await page.fill('#cd-bind-code', wrongCode)
      await dlg.getByRole('button', { name: /^绑定$/ }).click()
      await page.waitForTimeout(220)
      const errWrong = await page.locator('#cd-bind-code-err').innerText().catch(() => '')
      c.check('M0-2 错误 6 位校验码被拒绝', /不正确/.test(errWrong), errWrong)
      c.check('M0-2 非法验证码均未生成待确认孩子', !(await page.locator('#cv-pending-title').isVisible().catch(() => false)))

      // 3) 正确 6 位校验码 → 绑定成功进入待确认分组
      await page.fill('#cd-bind-code', issuedCode)
      await dlg.getByRole('button', { name: /^绑定$/ }).click()
      await page.waitForFunction(() => !document.querySelector('[role="dialog"]'), null, { timeout: 5000 }).catch(() => {})
      await settle(page, 350)
      const pendingVisible = await page.locator('#cv-pending-title').isVisible().catch(() => false)
      const pendingCardText = pendingVisible ? await page.locator('.pending-card').innerText() : ''
      const pendingButtons = await page.locator('.pending-row button').count().catch(() => 0)
      const topAfter = await topText()
      const bodyAfter = await page.locator('body').innerText()
      c.check('M0-2 正确校验码绑定成功：显示「待学校确认」条目', pendingVisible && pendingCardText.includes('待学校确认') && pendingCardText.includes('20269901'), pendingCardText.replace(/\s+/g, ' ').slice(0, 140))
      c.check('M0-2 待确认条目不可切换（无切换按钮）', pendingButtons === 0, 'buttons=' + pendingButtons)
      c.check('M0-2 绑定后当前孩子与顶栏不变（仍为马小薯）', topAfter === topBefore && bodyAfter.includes('当前正在查看：马小薯') && !/当前正在查看：新孩子/.test(bodyAfter), JSON.stringify({ topBefore: topBefore.slice(0, 40), topAfter: topAfter.slice(0, 40) }).slice(0, 160))
      const storedPending = await page.evaluate(() => {
        try { return JSON.parse(localStorage.getItem('mpe-pending-children-v1') || '[]') } catch (e) { return [] }
      })
      c.check('M0-2 待确认孩子持久化到 mpe-pending-children-v1（status=pending）', storedPending.some((p) => p.studentNo === '20269901' && p.status === 'pending'), JSON.stringify(storedPending).slice(0, 180))
      c.check('M0-2 mpe-child 仍指向有效 c1', (await page.evaluate(() => localStorage.getItem('mpe-child'))) === 'c1', await page.evaluate(() => localStorage.getItem('mpe-child')))
      await screenshot(page, qaDir, 'm0-2-pending-child-mobile')

      // 4) 刷新后 pending 仍在且当前孩子一致
      await page.reload({ waitUntil: 'load' })
      await settle(page, 500)
      const pendingAfterReload = await page.locator('#cv-pending-title').isVisible().catch(() => false)
      const topReload = await topText()
      const bodyReload = await page.locator('body').innerText()
      c.check('M0-2 刷新后待确认孩子仍在且仍不可切换', pendingAfterReload && (await page.locator('.pending-row button').count()) === 0 && bodyReload.includes('20269901'))
      c.check('M0-2 刷新后当前孩子与顶栏仍一致（马小薯）', topReload === topBefore && bodyReload.includes('当前正在查看：马小薯'), topReload.slice(0, 80))

      // 5) 注入无效 mpe-child 后续清理、显示空态、不回退 c1
      await page.evaluate(() => localStorage.setItem('mpe-child', 'bogus'))
      await page.reload({ waitUntil: 'load' })
      await settle(page, 600)
      const keyAfter = await page.evaluate(() => localStorage.getItem('mpe-child'))
      const bodyBogus = await page.locator('body').innerText()
      const topBogus = await topText()
      const emptyVisible = bodyBogus.includes('还没有已确认的孩子')
      c.check('M0-2 启动清理无效 mpe-child 键', keyAfter === null, 'mpe-child=' + keyAfter)
      c.check('M0-2 无效 childId 显示空态且不回退显示马小薯数据', emptyVisible && !bodyBogus.includes('当前正在查看：马小薯') && !topBogus.includes('马小薯'), JSON.stringify({ emptyVisible, top: topBogus.slice(0, 60), hasChildName: bodyBogus.includes('马小薯') }).slice(0, 200))
      c.check('M0-2 空态不渲染孩子专属权限/监护人数据（无「学习时间与权限管理」）', !bodyBogus.includes('学习时间与权限管理') && !bodyBogus.includes('家庭共同监护人'))
      await screenshot(page, qaDir, 'm0-2-invalid-child-empty-mobile')
      c.check('M0-2 流程无 console/page error', errors.console.length === 0 && errors.page.length === 0, JSON.stringify(errors).slice(0, 300))
      details.m0_2 = { topBefore, pendingText: pendingCardText.slice(0, 120) }
    } catch (e) {
      c.check('M0-2 流程异常', false, e.message)
      await screenshot(page, qaDir, 'm0-2-error').catch(() => {})
    } finally { await context.close() }
  }

  // ===================== M0-3：首次改密拒绝初始密码 + 改密后旧密码失效 =====================
  {
    const { context, page, errors } = await newContext(browser, 'desktop-1440')
    try {
      await page.goto(baseUrl + '/#/login?role=student', { waitUntil: 'load' })
      await page.waitForTimeout(250)
      await fillLoginForm(page, DEMO_ACCOUNTS.student.account, DEMO_ACCOUNTS.student.password)
      await submitLogin(page)
      const h1 = await waitHash(page, (x) => x.includes('/account-setup'), 6000)
      await settle(page, 320)
      c.check('M0-3 初始密码登录后强制进入账号设置页', h1.includes('/account-setup') && h1.includes('first=1') && (await page.locator('#setup-title').innerText()).includes('首次登录设置密码'), h1)
      c.check('M0-3 进入设置页时未写入登录态/本地账号', (await page.evaluate(() => sessionStorage.getItem('mpe-authed-role'))) === null && (await page.evaluate(() => localStorage.getItem('mpe-local-account-v1:student'))) === null)

      for (const bad of BUILTIN) {
        await fillSetupForm(page, bad)
        await submitSetup(page)
        await page.waitForTimeout(380)
        const hashNow = await page.evaluate(() => location.hash)
        const errText = await page.locator('#setup-password-error').innerText().catch(() => '')
        const ariaInvalid = await page.locator('#setup-password').getAttribute('aria-invalid')
        const saved = await page.evaluate(() => localStorage.getItem('mpe-local-account-v1:student'))
        const errOk = errText.includes('初始密码') && ariaInvalid === 'true' && hashNow.includes('/account-setup') && saved === null
        c.check('M0-3 新密码=' + bad + '（内置初始密码）被字段级拒绝、停留且不保存', errOk, JSON.stringify({ hash: hashNow.slice(0, 40), err: errText.slice(0, 50), ariaInvalid, saved: !!saved }).slice(0, 200))
      }
      await screenshot(page, qaDir, 'm0-3-setup-reject-builtin')

      // 合法新密码
      const NEW_PW = DEMO_ACCOUNTS.student.newPassword
      await fillSetupForm(page, NEW_PW)
      await submitSetup(page)
      const h2 = await waitHash(page, (x) => x.startsWith('#/student/'), 7000)
      c.check('M0-3 合法新密码保存成功并进入学生工作台', h2.startsWith('#/student/'), h2)
      await settle(page, 250)
      const stored = await page.evaluate(() => localStorage.getItem('mpe-local-account-v1:student'))
      c.check('M0-3 新密码保存为摘要（不含明文）且登录态已写入', !!stored && !stored.includes(NEW_PW) && /passwordHash/.test(stored) && (await page.evaluate(() => sessionStorage.getItem('mpe-authed-role'))) === 'student')

      // 退出
      const logoutHash = await logoutViaMenu(page)
      c.check('M0-3 退出登录回到登录页', logoutHash.startsWith('#/login'), logoutHash)

      // 旧初始密码登录失败
      await fillLoginForm(page, DEMO_ACCOUNTS.student.account, '123456')
      await submitLogin(page)
      await page.waitForTimeout(650)
      const hOld = await page.evaluate(() => location.hash)
      const stillLoginRole = await page.evaluate(() => sessionStorage.getItem('mpe-authed-role'))
      const formErr = await page.locator('#login-password-error, #login-account-error, .login-error, #login-form-status').first().innerText().catch(() => '')
      c.check('M0-3 改密后旧初始密码登录失败且停留在登录页', hOld.startsWith('#/login') && stillLoginRole === null && (formErr.includes('密码') || formErr.includes('不正确')), JSON.stringify({ hOld, formErr: formErr.slice(0, 60) }).slice(0, 200))

      // 新密码登录成功
      await fillLoginForm(page, DEMO_ACCOUNTS.student.account, NEW_PW)
      await submitLogin(page)
      const hNew = await waitHash(page, (x) => x.startsWith('#/student/'), 6000)
      c.check('M0-3 新密码重新登录成功进入学生工作台', hNew.startsWith('#/student/'), hNew)
      c.check('M0-3 流程无 console/page error', errors.console.length === 0 && errors.page.length === 0, JSON.stringify(errors).slice(0, 300))
    } catch (e) {
      c.check('M0-3 流程异常', false, e.message)
      await screenshot(page, qaDir, 'm0-3-error').catch(() => {})
    } finally { await context.close() }
  }

  writeJson(path.join(qaDir, 'e2e-m0.json'), { time: new Date().toISOString(), pass: c.pass.length, fail: c.fail.length, failures: c.fail, details })
  return { name: 'm0', pass: c.pass.length, fail: c.fail.length, failures: c.fail.map((f) => f.name + ' | ' + f.extra) }
}
