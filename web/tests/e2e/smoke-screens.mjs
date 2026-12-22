// E2E 全页面冒烟：四端首次登录 → 遍历 SCREENS（含全部 50 屏）+ 官网 + 登录页
// 三档视口：1440x900 / 390x844 / 390x844 + data-font=xl；检查 console/page error、#app 非空、可见标题、横向溢出、金额/日期断行。
import fs from 'node:fs'
import path from 'node:path'
import {
  VIEWPORTS, DEMO_ACCOUNTS, ROLE_HOME, readScreens, newContext, loginFirstTime,
  gotoHashScreen, settle, layoutCheck, wrapCheck, makeChecker, screenshot, writeJson
} from './lib/harness.mjs'

export default async function run({ browser, baseUrl, qaDir }) {
  const c = makeChecker()
  const screens = readScreens()
  const results = []
  c.check('屏清单解析到 50 屏（含 login）', screens.length === 50, screens.length + ' 屏')
  const totalScreens = screens.filter((s) => s.role !== 'public').length
  c.check('四端工作台屏数 = 49（另含登录页共 50）', totalScreens === 49, totalScreens + ' 屏')

  for (const vp of VIEWPORTS) {
    // ---- 公共页：官网首页 / 登录页 ----
    {
      const { context, page, errors } = await newContext(browser, vp)
      try {
        await page.goto(baseUrl + '/#/', { waitUntil: 'load' })
        await settle(page, 420)
        const info = await page.evaluate(() => {
          const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 2 && r.height > 2 && cs.visibility !== 'hidden' && cs.display !== 'none' }
          const h1 = [...document.querySelectorAll('h1')].find((el) => vis(el) && (el.innerText || '').trim())
          const meta = document.querySelector('meta[name="description"]')?.getAttribute('content') || ''
          return { h1: h1 ? h1.innerText.trim() : '', meta, appTextLen: (document.querySelector('#app')?.innerText || '').trim().length }
        })
        const layout = await layoutCheck(page)
        const wrap = await wrapCheck(page)
        c.check(vp.name + ' 官网首页：h1 / 正文 / description 存在', !!info.h1 && info.appTextLen > 100 && info.meta.length > 10, JSON.stringify({ h1: info.h1.slice(0, 18), metaLen: info.meta.length, appTextLen: info.appTextLen }))
        c.check(vp.name + ' 官网首页无横向溢出', !layout.overflow, JSON.stringify(layout.offenders).slice(0, 260))
        c.check(vp.name + ' 官网首页无金额/日期断行', wrap.length === 0, JSON.stringify(wrap).slice(0, 260))
        c.check(vp.name + ' 官网首页无 console/page error', errors.console.length === 0 && errors.page.length === 0, JSON.stringify(errors).slice(0, 300))
        if (vp.name !== 'mobile-390-xl') await screenshot(page, qaDir, 'smoke-' + vp.name + '-site-home')

        errors.console.length = 0; errors.page.length = 0
        await page.goto(baseUrl + '/#/login?role=student', { waitUntil: 'load' })
        await settle(page, 260)
        const loginInfo = await page.evaluate(() => {
          const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 2 && r.height > 2 && cs.visibility !== 'hidden' && cs.display !== 'none' }
          const h1 = [...document.querySelectorAll('h1')].find((el) => vis(el) && (el.innerText || '').trim())
          return { h1: h1 ? h1.innerText.trim() : '', title: document.title, appTextLen: (document.querySelector('#app')?.innerText || '').trim().length }
        })
        const layout2 = await layoutCheck(page)
        const wrap2 = await wrapCheck(page)
        c.check(vp.name + ' 登录页：可见标题与表单', !!loginInfo.h1 && loginInfo.h1.includes('登录') && loginInfo.appTextLen > 60, JSON.stringify(loginInfo).slice(0, 180))
        c.check(vp.name + ' 登录页无横向溢出', !layout2.overflow, JSON.stringify(layout2.offenders).slice(0, 260))
        c.check(vp.name + ' 登录页无金额/日期断行', wrap2.length === 0, JSON.stringify(wrap2).slice(0, 200))
        c.check(vp.name + ' 登录页无 console/page error', errors.console.length === 0 && errors.page.length === 0, JSON.stringify(errors).slice(0, 300))
        if (vp.name !== 'mobile-390-xl') await screenshot(page, qaDir, 'smoke-' + vp.name + '-login')
      } catch (e) {
        c.check(vp.name + ' 公共页（官网/登录）检查异常', false, e.message)
      } finally {
        await context.close()
      }
    }

    // ---- 四端：首次登录 → 遍历全部工作台屏 ----
    for (const role of ['student', 'teacher', 'parent', 'admin']) {
      const { context, page, errors } = await newContext(browser, vp)
      try {
        const login = await loginFirstTime(page, baseUrl, role, DEMO_ACCOUNTS[role].newPassword)
        const home = ROLE_HOME[role]
        c.check(vp.name + ' ' + role + ' 首次登录→强制改密→进入工作台', login.hash.startsWith('#' + home), login.hash)
        c.check(vp.name + ' ' + role + ' 登录阶段无 console/page error', errors.console.length === 0 && errors.page.length === 0, JSON.stringify(errors).slice(0, 300))
        errors.console.length = 0; errors.page.length = 0
        if (vp.font === 'xl') {
          const df = await page.evaluate(() => document.documentElement.getAttribute('data-font'))
          c.check(vp.name + ' ' + role + ' 特大字号 data-font=xl 生效', df === 'xl', 'data-font=' + df)
          if (df !== 'xl') await page.evaluate(() => document.documentElement.setAttribute('data-font', 'xl'))
        }
        await page.waitForTimeout(220)
        const roleScreens = screens.filter((s) => s.role === role)
        for (const s of roleScreens) {
          const beforeC = errors.console.length
          const beforeP = errors.page.length
          await gotoHashScreen(page, s.path)
          await page.waitForTimeout(60)
          const info = await page.evaluate(() => {
            const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 2 && r.height > 2 && cs.visibility !== 'hidden' && cs.display !== 'none' }
            const h1s = [...document.querySelectorAll('h1')].filter((el) => vis(el) && (el.innerText || '').trim())
            const app = document.querySelector('#app')
            return { hash: location.hash, appTextLen: app ? (app.innerText || '').trim().length : 0, h1: h1s[0] ? h1s[0].innerText.trim().replace(/\s+/g, ' ').slice(0, 40) : '', h1Count: h1s.length }
          })
          const layout = await layoutCheck(page)
          const wrap = await wrapCheck(page)
          const newErrs = { console: errors.console.slice(beforeC), page: errors.page.slice(beforeP) }
          const failures = []
          if (!info.hash.startsWith('#' + s.path)) failures.push('hash=' + info.hash)
          if (info.appTextLen < 10) failures.push('app 文本为空')
          if (!info.h1) failures.push('无可见 h1 标题')
          if (layout.overflow) failures.push('横向溢出 ' + (layout.docScrollWidth - layout.innerWidth) + 'px ' + JSON.stringify(layout.offenders).slice(0, 220))
          if (wrap.length) failures.push('金额/日期断行 ' + JSON.stringify(wrap).slice(0, 240))
          if (newErrs.console.length || newErrs.page.length) failures.push('console/page error ' + JSON.stringify(newErrs).slice(0, 280))
          const ok = failures.length === 0
          results.push({ vp: vp.name, role, id: s.id, path: s.path, ok, failures, title: info.h1 })
          if (!ok) {
            c.check(vp.name + ' ' + role + '/' + s.id + '（' + s.path + '）', false, failures.join(' | '))
            await screenshot(page, qaDir, 'fail-' + vp.name + '-' + role + '-' + s.id)
          }
        }
        const roleResults = results.filter((r) => r.vp === vp.name && r.role === role)
        const roleFail = roleResults.filter((r) => !r.ok)
        c.check(vp.name + ' ' + role + ' 全部 ' + roleResults.length + ' 屏通过（无错误/溢出/断行）', roleFail.length === 0, roleFail.length + ' 屏失败：' + roleFail.map((r) => r.id).join(', '))
        if (vp.name !== 'mobile-390-xl') await screenshot(page, qaDir, 'smoke-' + vp.name + '-' + role + '-home')
      } catch (e) {
        c.check(vp.name + ' ' + role + ' 登录/遍历异常', false, e.message)
        await screenshot(page, qaDir, 'fail-' + vp.name + '-' + role + '-exception').catch(() => {})
      } finally {
        await context.close()
      }
    }
  }

  const failedScreens = results.filter((r) => !r.ok)
  writeJson(path.join(qaDir, 'e2e-smoke.json'), { time: new Date().toISOString(), screens: screens.length, results, failed: failedScreens })
  return { name: 'smoke', pass: c.pass.length, fail: c.fail.length, failures: c.fail.map((f) => f.name + ' | ' + f.extra), results }
}
