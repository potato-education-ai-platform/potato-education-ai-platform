// 清理收尾功能回归：学生 / 教师 / 管理 / 家长新本地能力 + 刷新持久化 + 50 屏占位词扫描
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  DEMO_ACCOUNTS, newContext, loginFirstTime, settle, makeChecker, writeJson, readScreens, gotoHashScreen
} from './lib/harness.mjs'
// D-05：禁用占位词规则与 admin-ai 的“演示模式”窄豁免统一由 cleanup-rules.mjs 提供。
import { findForbiddenPlaceholder } from './lib/cleanup-rules.mjs'

const PNG_1x1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=', 'base64')
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mpe-cleanup-'))
const PNG_PATH = path.join(TMP, 'e2e-1x1.png')
fs.writeFileSync(PNG_PATH, PNG_1x1)

async function hashTo(page, p, wait = 350) {
  await page.evaluate((x) => { location.hash = '#' + x }, p)
  await page.waitForFunction((x) => location.hash.startsWith('#' + x.split('?')[0]), p, { timeout: 4000 }).catch(() => {})
  await settle(page, wait)
}
function dialog(page, text) {
  return page.locator('[role="dialog"]').filter({ hasText: text }).first()
}
async function waitDialogClosed(page, text, timeout = 5000) {
  await page.locator('[role="dialog"]').filter({ hasText: text }).first().waitFor({ state: 'hidden', timeout }).catch(() => {})
}
async function grabDownload(page, clickFn, timeout = 6000) {
  const [dl] = await Promise.all([
    page.waitForEvent('download', { timeout }),
    clickFn()
  ])
  return dl ? dl.suggestedFilename() : ''
}
function ctxOpts(vp = 'desktop-1440') { return vp }

export default async function run({ browser, baseUrl, qaDir }) {
  const c = makeChecker()
  const details = {}

  // ============================== 学生端 ==============================
  {
    const { context, page, errors } = await newContext(browser, ctxOpts())
    page.setDefaultTimeout(6000)
    try {
      const login = await loginFirstTime(page, baseUrl, 'student', DEMO_ACCOUNTS.student.newPassword)
      c.check('学生登录进入工作台', login.hash.startsWith('#/student/'), login.hash)

      // 1) 练习中心：答完全部题 → 得分/解析 → 关闭 → 最近记录出现且刷新仍在
      await hashTo(page, '/student/practice', 500)
      await page.locator('.mode-card').first().click()
      const pdlg = page.locator('[role="dialog"]').first()
      await pdlg.waitFor({ state: 'visible', timeout: 4000 })
      const modeTitle = (await pdlg.locator('.tag-info').first().innerText().catch(() => '')).trim()
      const headText = await pdlg.innerText()
      const totalM = headText.match(/第\s*1\s*\/\s*(\d+)\s*题/)
      const total = totalM ? Math.max(1, parseInt(totalM[1], 10)) : 3
      for (let i = 0; i < total; i++) {
        await pdlg.locator('.practice-opt').first().click()
        if (i < total - 1) await pdlg.getByRole('button', { name: '下一题' }).click()
        else await pdlg.locator('#practice-submit-btn').click()
        await page.waitForTimeout(120)
      }
      await page.locator('#practice-report').waitFor({ state: 'visible', timeout: 4000 }).catch(() => {})
      const reportText = await pdlg.innerText().catch(() => '')
      c.check('练习：答完全部题后显示得分与解析', reportText.includes('练习完成') && /答对\s*\d+\s*\/\s*\d+\s*题/.test(reportText) && reportText.includes('解析'), reportText.replace(/\s+/g, ' ').slice(0, 120))
      await pdlg.getByRole('button', { name: '完成' }).click()
      await waitDialogClosed(page, '练习')
      await settle(page, 250)
      const bodyPractice = await page.locator('body').innerText()
      c.check('练习：关闭后最近练习记录出现', bodyPractice.includes(modeTitle || '练习') && /答对\s*\d+\s*\/\s*\d+\s*题/.test(bodyPractice) && !/还没有练习记录/.test(bodyPractice), bodyPractice.match(/最近练习记录.{0,80}/s)?.[0]?.replace(/\s+/g, ' '))
      await page.reload({ waitUntil: 'load' }); await settle(page, 500)
      const bodyPractice2 = await page.locator('body').innerText()
      c.check('练习：刷新后最近练习记录仍在', bodyPractice2.includes('最近练习记录') && /\(?答对|答对\s*\d+\s*\/\s*\d+\s*题|分（答对/.test(bodyPractice2), bodyPractice2.match(/最近练习记录.{0,100}/s)?.[0]?.replace(/\s+/g, ' '))

      // 2) 学习工具：计算器 12×8=96；单词本添加后刷新仍在
      await hashTo(page, '/student/tools', 450)
      await page.locator('.card', { hasText: '科学计算器' }).getByRole('button', { name: /打开工具/ }).first().click()
      await page.locator('#tool-calc-display').waitFor({ state: 'visible', timeout: 3000 })
      for (const k of ['1', '2', '×', '8', '=']) {
        await page.locator('.calc-key', { hasText: new RegExp('^' + k + '$') }).first().click()
      }
      const calcText = await page.locator('#tool-calc-display').innerText().catch(() => '')
      c.check('工具：计算器 12×8 得 96', /96/.test(calcText), calcText.replace(/\s+/g, ' ').slice(0, 80))
      await page.getByRole('button', { name: '完成' }).click().catch(() => {})
      await page.locator('#tool-calc-display').waitFor({ state: 'hidden', timeout: 2000 }).catch(() => {})
      await page.locator('.card', { hasText: '英语单词本' }).getByRole('button', { name: /打开工具/ }).first().click()
      await page.fill('#tool-word-input', 'focus')
      await page.fill('#tool-meaning-input', '专注')
      await page.getByRole('button', { name: /加入单词本/ }).click()
      await page.waitForTimeout(250)
      c.check('工具：单词本添加 focus/专注', (await page.locator('body').innerText()).includes('focus') && (await page.locator('body').innerText()).includes('专注'))
      await page.reload({ waitUntil: 'load' }); await settle(page, 500)
      await page.locator('.card', { hasText: '英语单词本' }).getByRole('button', { name: /打开工具/ }).first().click()
      await settle(page, 200)
      const wordBody = await page.locator('body').innerText()
      c.check('工具：单词本刷新后仍在', /focus/.test(wordBody) && /专注/.test(wordBody), wordBody.match(/focus.{0,40}/)?.[0])

      // 3) 直播课堂：白板 canvas 出现/清除/关闭；小窗切换 class 并可还原
      await hashTo(page, '/student/live', 500)
      await page.getByRole('button', { name: '白板笔' }).click()
      const wb = page.locator('.wb-canvas')
      await wb.waitFor({ state: 'visible', timeout: 3000 })
      const wbBox = await wb.boundingBox()
      if (wbBox) {
        await page.mouse.move(wbBox.x + wbBox.width * 0.3, wbBox.y + wbBox.height * 0.4)
        await page.mouse.down()
        await page.mouse.move(wbBox.x + wbBox.width * 0.6, wbBox.y + wbBox.height * 0.5, { steps: 4 })
        await page.mouse.up()
      }
      const wbHasInk = await page.evaluate(() => {
        const c = document.querySelector('.wb-canvas')
        if (!c) return false
        const ctx = c.getContext('2d')
        if (!ctx) return false
        const data = ctx.getImageData(0, 0, c.width, c.height).data
        for (let i = 3; i < data.length; i += 4) if (data[i] !== 0) return true
        return false
      })
      await page.getByRole('button', { name: '清除' }).click()
      const wbCleared = await page.evaluate(() => {
        const c = document.querySelector('.wb-canvas')
        if (!c) return true
        const ctx = c.getContext('2d')
        if (!ctx) return true
        const data = ctx.getImageData(0, 0, c.width, c.height).data
        for (let i = 3; i < data.length; i += 4) if (data[i] !== 0) return false
        return true
      })
      c.check('学生直播：白板 canvas 可书写并清除', wbHasInk && wbCleared, JSON.stringify({ wbHasInk, wbCleared }))
      await page.getByRole('button', { name: '关闭白板' }).click()
      c.check('学生直播：白板可关闭', (await page.locator('.wb-canvas').count()) === 0)
      await page.getByRole('button', { name: '小窗模式' }).click()
      const miniOn = await page.locator('.layout-main-side.is-live-mini').count() > 0 && await page.locator('.player.is-mini').count() > 0
      await page.getByRole('button', { name: '退出小窗模式' }).click()
      const miniOff = (await page.locator('.layout-main-side.is-live-mini').count()) === 0
      c.check('学生直播：小窗模式 class 切换并可还原', miniOn && miniOff, JSON.stringify({ miniOn, miniOff }))

      // 4) 在线课堂 / 课程详情 / 成长档案 下载触发 download 事件
      await hashTo(page, '/student/classroom', 450)
      await page.getByRole('tab', { name: /课件下载/ }).first().click().catch(() => {})
      await settle(page, 250)
      const dl1 = await grabDownload(page, async () => {
        await page.locator('[aria-label^="下载课件："]').first().click()
      })
      c.check('在线课堂：下载课件触发 download', /.html?$/.test(dl1), dl1)
      await hashTo(page, '/student/courses/detail?id=c1', 500)
      await page.getByRole('tab', { name: /学习资料/ }).first().click().catch(() => {})
      await settle(page, 250)
      const dl2 = await grabDownload(page, async () => {
        await page.locator('[aria-label^="下载资料："]').first().click()
      })
      c.check('课程详情：下载资料触发 download', /.html?$/.test(dl2), dl2)
      await hashTo(page, '/student/portfolio', 450)
      const dl3 = await grabDownload(page, async () => {
        await page.getByRole('button', { name: /下载电子档案/ }).first().click()
      })
      c.check('学生成长档案：下载触发 download', /.html?$/.test(dl3), dl3)

      // 5) AI 学伴：选择图片 → 发送 → 用户气泡 img 缩略图 → AI 消息带「演示模拟回复」；刷新仍在
      await hashTo(page, '/student/ai-tutor', 500)
      await page.locator('.ai-file-input').setInputFiles(PNG_PATH)
      await settle(page, 350)
      const preSend = await page.locator('.chat-input').innerText().catch(() => '')
      await page.locator('.chat-input button[type="submit"]').click()
      await page.waitForFunction(() => {
        const me = document.querySelector('.chat-log .msg-me img')
        const ai = [...document.querySelectorAll('.chat-log .msg:not(.msg-me)')].some((el) => /演示模拟回复/.test(el.innerText || ''))
        return !!me && ai
      }, null, { timeout: 8000 }).catch(() => {})
      const meImg = await page.locator('.chat-log .msg-me img').count()
      const aiSim = await page.locator('.chat-log .msg:not(.msg-me) .msg-sim', { hasText: '演示模拟回复' }).count()
      c.check('AI 学伴：发送图片后用户气泡显示缩略图且 AI 回复带「演示模拟回复」', meImg > 0 && aiSim > 0, JSON.stringify({ meImg, aiSim, preSend: preSend.slice(0, 40) }))
      await page.reload({ waitUntil: 'load' }); await settle(page, 650)
      const meImgAfter = await page.locator('.chat-log .msg-me img').count()
      const aiSimAfter = await page.locator('.chat-log .msg:not(.msg-me) .msg-sim', { hasText: '演示模拟回复' }).count()
      c.check('AI 学伴：刷新后图片消息与模拟回复仍在', meImgAfter > 0 && aiSimAfter > 0, JSON.stringify({ meImgAfter, aiSimAfter }))

      c.check('学生端流程无 console/page error', errors.console.length === 0 && errors.page.length === 0, JSON.stringify(errors).slice(0, 300))
    } catch (e) {
      c.check('学生端流程异常', false, e.message)
    } finally { await context.close() }
  }

  // ============================== 教师端 ==============================
  {
    const { context, page, errors } = await newContext(browser, ctxOpts())
    page.setDefaultTimeout(6000)
    try {
      const login = await loginFirstTime(page, baseUrl, 'teacher', DEMO_ACCOUNTS.teacher.newPassword)
      c.check('教师登录进入工作台', login.hash.startsWith('#/teacher/'), login.hash)

      // 1) 教研社区：评论计数 +1 且刷新仍在；附件预览 + 下载
      await hashTo(page, '/teacher/community', 500)
      const cmtBtn = page.locator('button[title^="查看评论并参与讨论"]').first()
      const titleBefore = await cmtBtn.getAttribute('title') || ''
      const beforeCount = parseInt((titleBefore.match(/（(\d+)\s*条）/) || [])[1] || '0', 10)
      const attachBtn = page.locator('button.post-attach').first()
      const hasAttach = await attachBtn.count()
      if (hasAttach) {
        await attachBtn.click()
        const adlg = dialog(page, '附件')
        await adlg.waitFor({ state: 'visible', timeout: 3000 })
        const dlAttach = await grabDownload(page, async () => { await adlg.getByRole('button', { name: /下载附件/ }).click() })
        c.check('教师社区：附件预览弹窗 + 下载触发 download', /.html?$/.test(dlAttach), dlAttach)
        await adlg.getByRole('button', { name: '关闭' }).click().catch(() => { page.keyboard.press('Escape') })
        await settle(page, 250)
      } else {
        c.check('教师社区：存在附件预览入口', false, '未找到 button.post-attach')
      }
      await cmtBtn.click()
      const cdlg = dialog(page, '教研讨论')
      await cdlg.waitFor({ state: 'visible', timeout: 3000 })
      const uniqueComment = 'E2E 教研评论 ' + Date.now().toString(36)
      await page.fill('#community-comment-input', uniqueComment)
      await cdlg.getByRole('button', { name: '发表评论' }).click()
      await settle(page, 300)
      const dlgText = await cdlg.innerText()
      const afterCountMatch = dlgText.match(/共\s*(\d+)\s*条讨论/)
      const afterCount = afterCountMatch ? parseInt(afterCountMatch[1], 10) : -1
      c.check('教师社区：发表评论后计数 +1 并显示评论', dlgText.includes(uniqueComment) && afterCount === beforeCount + 1, JSON.stringify({ beforeCount, afterCount }))
      await cdlg.getByRole('button', { name: '关闭' }).click().catch(() => { page.keyboard.press('Escape') })
      await page.reload({ waitUntil: 'load' }); await settle(page, 550)
      await page.locator('button[title^="查看评论并参与讨论"]').first().click()
      await settle(page, 300)
      const dlgText2 = await dialog(page, '教研讨论').innerText()
      const titleAfterReload = await page.locator('button[title^="查看评论并参与讨论"]').first().getAttribute('title') || ''
      const afterReloadCount = parseInt((titleAfterReload.match(/（(\d+)\s*条）/) || [])[1] || '0', 10)
      c.check('教师社区：刷新后评论与计数仍在', dlgText2.includes(uniqueComment) && afterReloadCount === beforeCount + 1, JSON.stringify({ afterReloadCount, beforeCount }))
      await page.keyboard.press('Escape').catch(() => {})

      // 2) 家校消息：表情插入、图片/文件附件发送 → 附件气泡 → 刷新仍在
      await hashTo(page, '/teacher/messages', 550)
      await page.locator('[aria-label="表情"]').first().click()
      await page.locator('.emoji-btn').first().click()
      const emojiVal = await page.locator('input[aria-label="输入消息"]').inputValue()
      c.check('教师消息：表情面板点选插入输入框', emojiVal.length > 0, emojiVal)
      const imgInput = page.locator('.chat-tools input[type="file"]').nth(0)
      const fileInput = page.locator('.chat-tools input[type="file"]').nth(1)
      await imgInput.setInputFiles(PNG_PATH)
      await settle(page, 450)
      await fileInput.setInputFiles({ name: 'e2e作业说明.txt', mimeType: 'text/plain', buffer: Buffer.from('cleanup e2e file') })
      await settle(page, 250)
      const pendingText = await page.locator('.pending-attach').innerText().catch(() => '')
      c.check('教师消息：图片与文件进入待发送附件预览', /待发送图片/.test(pendingText) && /e2e作业说明\.txt/.test(pendingText), pendingText.replace(/\s+/g, ' ').slice(0, 80))
      await page.locator('.chat-input button[type="submit"]').click()
      await page.waitForFunction(() => {
        const img = document.querySelector('.chat-log .msg-me .msg-image')
        const f = [...document.querySelectorAll('.chat-log .msg-me .msg-file-name')].some((el) => (el.innerText || '').includes('e2e作业说明.txt'))
        return !!img && f
      }, null, { timeout: 6000 }).catch(() => {})
      const sentImg = await page.locator('.chat-log .msg-me .msg-image').count()
      const sentFile = await page.locator('.chat-log .msg-me .msg-file-name', { hasText: 'e2e作业说明.txt' }).count()
      c.check('教师消息：发送后气泡显示图片缩略图与文件卡片', sentImg > 0 && sentFile > 0, JSON.stringify({ sentImg, sentFile }))
      await page.reload({ waitUntil: 'load' }); await settle(page, 700)
      const reloadImg = await page.locator('.chat-log .msg-me .msg-image').count()
      const reloadFile = await page.locator('.chat-log .msg-me .msg-file-name', { hasText: 'e2e作业说明.txt' }).count()
      c.check('教师消息：刷新后附件气泡仍在', reloadImg > 0 && reloadFile > 0, JSON.stringify({ reloadImg, reloadFile }))

      // 3) 备课中心：预览 + 备课编辑保存 → 刷新仍在
      await hashTo(page, '/teacher/lessons', 550)
      const firstCard = page.locator('.lesson-row').first()
      await firstCard.getByRole('button', { name: '进入备课' }).click()
      const prepDlg = dialog(page, '备课')
      await prepDlg.waitFor({ state: 'visible', timeout: 3000 })
      const prepText = 'E2E 教学目标 ' + Date.now().toString(36)
      await page.fill('#tn-prep-objectives', prepText)
      await page.fill('#tn-prep-keypoints', 'E2E 教学重难点')
      await page.fill('#tn-prep-process', 'E2E 教学流程：导入 → 探究 → 练习')
      await prepDlg.getByRole('button', { name: /保存备课/ }).click()
      await waitDialogClosed(page, '备课')
      await settle(page, 300)
      c.check('教师备课：保存后卡片显示已备课', /已备课/.test(await page.locator('.lesson-row').first().innerText()))
      await page.locator('.lesson-row').first().getByRole('button', { name: /预览/ }).first().click()
      await settle(page, 250)
      const previewText = await dialog(page, '').filter({ hasText: '教学目标' }).first().innerText().catch(() => '')
      c.check('教师备课：预览弹窗展示已保存的教学目标', previewText.includes(prepText), previewText.replace(/\s+/g, ' ').slice(0, 90))
      await page.keyboard.press('Escape')
      await page.reload({ waitUntil: 'load' }); await settle(page, 600)
      const cardAfter = await page.locator('.lesson-row').first().innerText()
      await page.locator('.lesson-row').first().getByRole('button', { name: /预览/ }).first().click()
      await settle(page, 250)
      const previewAfter = await page.locator('[role="dialog"]').filter({ hasText: '教学目标' }).first().innerText().catch(() => '')
      c.check('教师备课：刷新后已备课标记与预览内容仍在', /已备课/.test(cardAfter) && previewAfter.includes(prepText), JSON.stringify({ marked: /已备课/.test(cardAfter), preview: previewAfter.includes(prepText) }))
      await page.keyboard.press('Escape')

      // 4) 教师直播：上传课件 + 排课记录持久化
      await hashTo(page, '/teacher/live', 600)
      await page.locator('input[type="file"]').first().setInputFiles({ name: 'e2e-一次函数课件.pptx', mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', buffer: Buffer.from('pptx') })
      await settle(page, 300)
      c.check('教师直播：上传课件进入已上传列表', /e2e-一次函数课件\.pptx/.test(await page.locator('body').innerText()))
      await page.getByRole('button', { name: /课程安排/ }).first().click()
      const planDlg = dialog(page, '课程安排')
      await planDlg.waitFor({ state: 'visible', timeout: 3000 })
      await page.fill('#live-plan-time', '15:30')
      const planTopic = 'E2E 一次函数专题复习 ' + Date.now().toString(36)
      await page.fill('#live-plan-topic', planTopic)
      await planDlg.getByRole('button', { name: /保存排课/ }).click()
      await waitDialogClosed(page, '课程安排')
      await settle(page, 250)
      c.check('教师直播：排课保存后展示在页面', (await page.locator('body').innerText()).includes(planTopic))
      await page.reload({ waitUntil: 'load' }); await settle(page, 700)
      const liveAfter = await page.locator('body').innerText()
      c.check('教师直播：刷新后已上传课件与排课仍在', liveAfter.includes('e2e-一次函数课件.pptx') && liveAfter.includes(planTopic), JSON.stringify({ cw: liveAfter.includes('e2e-一次函数课件.pptx'), plan: liveAfter.includes(planTopic) }))

      c.check('教师端流程无 console/page error', errors.console.length === 0 && errors.page.length === 0, JSON.stringify(errors).slice(0, 300))
    } catch (e) {
      c.check('教师端流程异常', false, e.message)
    } finally { await context.close() }
  }

  // ============================== 管理端 ==============================
  {
    const { context, page, errors } = await newContext(browser, ctxOpts())
    page.setDefaultTimeout(6000)
    try {
      const login = await loginFirstTime(page, baseUrl, 'admin', DEMO_ACCOUNTS.admin.newPassword)
      c.check('管理员登录进入工作台', login.hash.startsWith('#/admin/'), login.hash)

      // 1) 教师管理：排课 / 考核弹窗保存 → 行内记录 → 刷新仍在
      await hashTo(page, '/admin/teachers', 550)
      await page.getByRole('button', { name: '排课' }).first().click()
      const sdlg = dialog(page, '排课')
      await sdlg.waitFor({ state: 'visible', timeout: 3000 })
      const schCourse = 'E2E 排课课程 ' + Date.now().toString(36)
      await page.fill('#ts-time', '14:00')
      await page.fill('#ts-klass', '七年级2班')
      await page.fill('#ts-course', schCourse)
      await sdlg.getByRole('button', { name: /保存排课/ }).click()
      await waitDialogClosed(page, '排课')
      await settle(page, 250)
      const afterSch = await page.locator('body').innerText()
      c.check('管理教师：排课保存后行内出现最近排课记录', afterSch.includes('最近排课') && afterSch.includes(schCourse), afterSch.match(/最近排课.{0,70}/)?.[0]?.replace(/\s+/g, ' '))
      await page.getByRole('button', { name: '考核' }).first().click()
      const adlg2 = dialog(page, '考核')
      await adlg2.waitFor({ state: 'visible', timeout: 3000 })
      const aprScore = '优秀-E2E-' + Date.now().toString(36).slice(-4)
      await page.fill('#ta2-period', '2026 秋季学期')
      await page.fill('#ta2-item', '教学质量')
      await page.fill('#ta2-score', aprScore)
      await page.fill('#ta2-comment', 'E2E 考核评语：课堂扎实，继续跟进分层练习。')
      await adlg2.getByRole('button', { name: /保存考核/ }).click()
      await waitDialogClosed(page, '考核')
      await settle(page, 250)
      const afterApr = await page.locator('body').innerText()
      c.check('管理教师：考核保存后行内出现最近考核记录', afterApr.includes('最近考核') && afterApr.includes(aprScore), afterApr.match(/最近考核.{0,70}/)?.[0]?.replace(/\s+/g, ' '))
      await page.reload({ waitUntil: 'load' }); await settle(page, 650)
      const afterReload = await page.locator('body').innerText()
      c.check('管理教师：刷新后排课与考核记录仍在', afterReload.includes(schCourse) && afterReload.includes(aprScore))

      // 2) 用户管理：CSV 真实导入并持久化
      await hashTo(page, '/admin/users', 550)
      await page.getByRole('button', { name: /批量导入/ }).first().click()
      const idlg = dialog(page, '批量导入')
      await idlg.waitFor({ state: 'visible', timeout: 3000 })
      const csv = '姓名,角色,年级班级,手机号\nE2E导入学生,学生,七年级 2 班,13800009999\n错误行,学生,不存在班级,123\n'
      await idlg.locator('input[type="file"]').setInputFiles({ name: 'e2e-users.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'utf8') })
      await idlg.getByRole('button', { name: /开始导入/ }).click()
      await waitDialogClosed(page, '批量导入')
      await settle(page, 350)
      c.check('管理用户：CSV 导入后列表出现新用户', (await page.locator('body').innerText()).includes('E2E导入学生'))
      await page.reload({ waitUntil: 'load' }); await settle(page, 650)
      c.check('管理用户：刷新后导入用户仍在', (await page.locator('body').innerText()).includes('E2E导入学生'))

      // 3) 真实导出下载：用户 / 教师 / 对账单 / 运营报表
      await hashTo(page, '/admin/teachers', 500)
      const dlT = await grabDownload(page, async () => { await page.getByRole('button', { name: /导出/ }).first().click() })
      c.check('管理教师：导出名单触发 CSV 下载', /\.csv$/.test(dlT), dlT)
      await hashTo(page, '/admin/finance', 500)
      const dlF = await grabDownload(page, async () => { await page.getByRole('button', { name: /导出对账单/ }).first().click() })
      c.check('管理财务：导出对账单触发 CSV 下载', /\.csv$/.test(dlF), dlF)
      await hashTo(page, '/admin/dashboard', 550)
      const dlD = await grabDownload(page, async () => { await page.getByRole('button', { name: /导出报表/ }).first().click() })
      c.check('管理大盘：导出报表触发 CSV 下载', /\.csv$/.test(dlD), dlD)

      c.check('管理端流程无 console/page error', errors.console.length === 0 && errors.page.length === 0, JSON.stringify(errors).slice(0, 300))
    } catch (e) {
      c.check('管理端流程异常', false, e.message)
    } finally { await context.close() }
  }

  // ============================== 家长端 ==============================
  {
    const { context, page, errors } = await newContext(browser, ctxOpts())
    page.setDefaultTimeout(6000)
    try {
      const login = await loginFirstTime(page, baseUrl, 'parent', DEMO_ACCOUNTS.parent.newPassword)
      c.check('家长登录进入工作台', login.hash.startsWith('#/parent/'), login.hash)

      // 1) 孩子管理：编辑资料 / 邀请新成员 / 验证码不匹配被拒与匹配成功
      await hashTo(page, '/parent/children', 550)
      const topBefore = (await page.locator('body').innerText()).match(/当前正在查看：([^\s]+)/)?.[1] || ''
      await page.getByRole('button', { name: /编辑资料/ }).first().click()
      const edlg = dialog(page, '编辑孩子资料')
      await edlg.waitFor({ state: 'visible', timeout: 3000 })
      await page.fill('#cd-edit-name', '马小薯E2E')
      await edlg.getByRole('button', { name: /保存资料/ }).click()
      await waitDialogClosed(page, '编辑孩子资料')
      await settle(page, 350)
      c.check('家长孩子管理：编辑资料保存后显示新姓名', (await page.locator('body').innerText()).includes('马小薯E2E'))
      await page.reload({ waitUntil: 'load' }); await settle(page, 600)
      c.check('家长孩子管理：刷新后孩子姓名修改仍在', (await page.locator('body').innerText()).includes('马小薯E2E'))

      await page.getByRole('button', { name: /邀请新成员/ }).first().click()
      const idlg = dialog(page, '邀请新成员')
      await idlg.waitFor({ state: 'visible', timeout: 3000 })
      await page.fill('#cd-inv-phone', '13812345678')
      await idlg.getByRole('button', { name: /生成邀请/ }).click()
      await waitDialogClosed(page, '邀请新成员')
      await settle(page, 300)
      const afterInvite = await page.locator('body').innerText()
      c.check('家长孩子管理：邀请新成员生成待接受记录', afterInvite.includes('待接受的邀请') && afterInvite.includes('138****5678'), afterInvite.match(/待接受的邀请.{0,80}/s)?.[0]?.replace(/\s+/g, ' '))
      await page.reload({ waitUntil: 'load' }); await settle(page, 600)
      c.check('家长孩子管理：刷新后待接受邀请仍在', (await page.locator('body').innerText()).includes('138****5678'))

      // 绑定新孩子：本地校验码不匹配被拒 → 匹配成功进入待学校确认
      const topBeforeBind = (await page.locator('body').innerText()).match(/当前正在查看：([^\s]+)/)?.[1] || ''
      await page.getByRole('button', { name: /绑定新孩子/ }).first().click()
      const bdlg = dialog(page, '绑定新孩子')
      await bdlg.waitFor({ state: 'visible', timeout: 3000 })
      await page.fill('#cd-bind-no', '20269903')
      await bdlg.getByRole('button', { name: /获取校验码/ }).click()
      await page.waitForFunction(() => {
        const el = document.querySelector('#cd-bind-code-hint')
        return !!(el && /\d{6}/.test(el.innerText || ''))
      }, null, { timeout: 4000 }).catch(() => {})
      const hint = await page.locator('#cd-bind-code-hint').innerText().catch(() => '')
      const issued = (hint.match(/\d{6}/) || [''])[0]
      const wrong = issued === '000000' ? '111111' : '000000'
      await page.fill('#cd-bind-code', wrong)
      await bdlg.getByRole('button', { name: /^绑定$/ }).click()
      await settle(page, 250)
      const codeErr = await page.locator('#cd-bind-code-err').innerText().catch(() => '')
      c.check('家长绑定：错误校验码被字段级拒绝', /不正确/.test(codeErr), codeErr)
      await page.fill('#cd-bind-code', issued)
      await bdlg.getByRole('button', { name: /^绑定$/ }).click()
      await waitDialogClosed(page, '绑定新孩子', 6000)
      await settle(page, 400)
      const pendingVisible = await page.locator('#cv-pending-title').isVisible().catch(() => false)
      const pendingText = pendingVisible ? await page.locator('.pending-card').innerText() : ''
      const topAfter = (await page.locator('body').innerText()).match(/当前正在查看：([^\s]+)/)?.[1] || ''
      c.check('家长绑定：正确校验码绑定成功进入待学校确认且当前孩子不变', issued.length === 6 && pendingVisible && pendingText.includes('20269903') && topAfter === topBeforeBind, JSON.stringify({ issued, pendingVisible, topAfter, topBeforeBind }))

      // 2) 教育专栏：打开文章阅读
      await hashTo(page, '/parent/education', 550)
      await page.locator('button[aria-label^="查看详情："]').first().click()
      await settle(page, 300)
      const artDlg = page.locator('[role="dialog"]').filter({ hasText: '阅读' }).first()
      const artOpen = await artDlg.isVisible().catch(() => false)
      c.check('家长教育：点击文章打开阅读弹窗', artOpen && (await artDlg.innerText()).length > 60, (await artDlg.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 80))
      await page.keyboard.press('Escape')

      // 3) 缴费状态变化 + 发票下载
      await hashTo(page, '/parent/fees', 550)
      await page.getByRole('button', { name: /立即缴费/ }).first().click()
      const payDlg = dialog(page, '缴费')
      await payDlg.waitFor({ state: 'visible', timeout: 3000 })
      await payDlg.getByRole('button', { name: /确认支付/ }).click()
      await page.waitForTimeout(300)
      const confirmDlg = page.locator('[role="alertdialog"]')
      await confirmDlg.waitFor({ state: 'visible', timeout: 3000 })
      await confirmDlg.getByRole('button', { name: '确认' }).click()
      await waitDialogClosed(page, '缴费', 6000)
      await settle(page, 500)
      const feesAfter = await page.locator('body').innerText()
      c.check('家长缴费：确认支付后订单状态更新为已支付', /已支付/.test(feesAfter) && !/缴费失败/.test(feesAfter), feesAfter.match(/已支付|待支付/g)?.slice(0, 4).join(','))
      await page.getByRole('button', { name: /下载发票/ }).first().waitFor({ state: 'visible', timeout: 4000 })
      const dlInv = await grabDownload(page, async () => {
        await page.getByRole('button', { name: /下载发票/ }).first().click()
      })
      c.check('家长缴费：下载电子发票触发 download', /\.html?$/.test(dlInv), dlInv)

      // 4) 家校消息：表情插入 + 图片附件发送 → 刷新仍在
      await hashTo(page, '/parent/messages', 550)
      await page.locator('[aria-label="打开表情面板"]').first().click()
      await page.locator('.emoji-btn').first().click()
      const msgVal = await page.locator('input[aria-label="输入消息"]').inputValue()
      c.check('家长消息：表情面板点选插入输入框', msgVal.length > 0, msgVal)
      await page.locator('.chat-tools input[type="file"]').first().setInputFiles(PNG_PATH)
      await settle(page, 500)
      const pmsgText = 'E2E 家长消息 ' + Date.now().toString(36)
      await page.fill('input[aria-label="输入消息"]', pmsgText)
      await page.locator('.chat-input button[type="submit"]').click()
      await page.waitForFunction(() => [...document.querySelectorAll('.chat-log .msg-me')].some((el) => (el.innerText || '').includes('E2E 家长消息') || !!el.querySelector('img')), null, { timeout: 6000 }).catch(() => {})
      const msgSent = await page.locator('.chat-log .msg-me').count()
      await page.reload({ waitUntil: 'load' }); await settle(page, 650)
      const msgAfter = await page.locator('.chat-log').innerText().catch(() => '')
      const imgAfter = await page.locator('.chat-log .msg-att-img, .chat-log .msg-me img').count()
      c.check('家长消息：发送后刷新消息与图片仍在', msgSent > 0 && msgAfter.includes(pmsgText) && imgAfter > 0, JSON.stringify({ msgSent, imgAfter, hasText: msgAfter.includes(pmsgText) }))

      // 5) 成长档案 / 学情报告 下载
      await hashTo(page, '/parent/portfolio', 550)
      const dlPf = await grabDownload(page, async () => { await page.getByRole('button', { name: /下载电子档案/ }).first().click() })
      c.check('家长成长档案：下载触发 download', /\.html?$/.test(dlPf), dlPf)
      await hashTo(page, '/parent/report', 550)
      const dlRp = await grabDownload(page, async () => { await page.getByRole('button', { name: /导出报告/ }).first().click() })
      c.check('家长学情报告：导出触发 download', /\.html?$/.test(dlRp), dlRp)

      // 6) 个人中心：手机号保存 + 意见反馈提交后展示并持久化
      await hashTo(page, '/parent/profile', 550)
      await page.getByRole('button', { name: /编辑资料/ }).first().click()
      const pedlg = dialog(page, '编辑资料')
      await pedlg.waitFor({ state: 'visible', timeout: 3000 })
      await page.fill('#pp-edit-phone', '13800008888')
      await pedlg.getByRole('button', { name: /保存/ }).first().click()
      await waitDialogClosed(page, '编辑资料')
      await settle(page, 350)
      await page.reload({ waitUntil: 'load' }); await settle(page, 600)
      await page.getByRole('button', { name: /编辑资料/ }).first().click()
      await settle(page, 250)
      const phoneHint = await page.locator('#pp-edit-phone-hint').innerText().catch(() => '')
      c.check('家长个人中心：手机号保存后刷新仍在', /138\*{4}8888|13800008888/.test(phoneHint), phoneHint.slice(0, 50))
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: /帮助与反馈/ }).first().click()
      const fdlg = dialog(page, '帮助与反馈')
      await fdlg.waitFor({ state: 'visible', timeout: 3000 })
      const fbText = 'E2E 反馈：希望增加作业提醒 ' + Date.now().toString(36)
      await page.fill('#pp-fb-content', fbText)
      await fdlg.getByRole('button', { name: /提交反馈/ }).click()
      await settle(page, 350)
      const fdlgText = await fdlg.innerText().catch(() => '')
      c.check('家长个人中心：意见反馈提交后展示在反馈记录中', fdlgText.includes(fbText) && /我的反馈记录/.test(fdlgText), fdlgText.match(/我的反馈记录.{0,60}/s)?.[0]?.replace(/\s+/g, ' '))
      await page.keyboard.press('Escape')

      c.check('家长端流程无 console/page error', errors.console.length === 0 && errors.page.length === 0, JSON.stringify(errors).slice(0, 300))
    } catch (e) {
      c.check('家长端流程异常', false, e.message)
    } finally { await context.close() }
  }

  // ============================== 50 屏占位词 DOM 扫描 ==============================
  // D-05：仅 admin-ai 屏的“演示模式”标签按窄豁免放行（见 lib/cleanup-rules.mjs）；
  // 登录页不传 screen 保持严格扫描，其它屏仍用完整禁用词表。
  {
    const screens = readScreens()
    const roles = ['student', 'teacher', 'parent', 'admin']
    const hits = []
    let scanned = 0
    // 公共登录页（未登录 context）
    {
      const pub = await newContext(browser, ctxOpts())
      try {
        await pub.page.goto(baseUrl + '/#/login', { waitUntil: 'load' })
        await settle(pub.page, 200)
        const t = await pub.page.locator('body').innerText()
        const word = findForbiddenPlaceholder(t)
        if (word) hits.push({ id: 'login', path: '/login', word })
        scanned++
      } catch (e) { hits.push({ role: 'public', error: e.message }) } finally { await pub.context.close() }
    }
    for (const role of roles) {
      const { context, page } = await newContext(browser, ctxOpts())
      page.setDefaultTimeout(5000)
      try {
        await loginFirstTime(page, baseUrl, role, DEMO_ACCOUNTS[role].newPassword)
        for (const s of screens.filter((x) => x.role === role)) {
          await gotoHashScreen(page, s.path).catch(() => {})
          await settle(page, 120)
          const info = await page.evaluate(() => ({
            text: (document.body && document.body.innerText) || '',
            badNodes: document.querySelectorAll('.upcoming-badge, .is-todo, .todo-flag').length
          }))
          scanned++
          const word = findForbiddenPlaceholder(info.text, s)
          if (word || info.badNodes > 0) hits.push({ id: s.id, path: s.path, word, badNodes: info.badNodes })
        }
      } catch (e) {
        hits.push({ role, error: e.message })
      } finally { await context.close() }
    }
    details.scannedScreens = scanned
    c.check('50 屏可见文本无禁用占位词 / 无 todo 徽标（扫描 ' + screens.length + ' 屏）', scanned === screens.length && hits.length === 0, JSON.stringify({ scanned, expected: screens.length, hits }).slice(0, 300))
  }

  writeJson(path.join(qaDir, 'e2e-cleanup.json'), { time: new Date().toISOString(), pass: c.pass.length, fail: c.fail.length, failures: c.fail, details })
  try { fs.rmSync(TMP, { recursive: true, force: true }) } catch (e) { /* 忽略 */ }
  return { name: 'cleanup', pass: c.pass.length, fail: c.fail.length, failures: c.fail.map((f) => f.name + ' | ' + f.extra) }
}
