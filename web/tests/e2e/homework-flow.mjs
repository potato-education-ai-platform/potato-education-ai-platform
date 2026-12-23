// R2 E2E：学生作业逐题文字提交全流程（A–F：列表/作答/校验/回执/撤回重交/批改结果）
// + D-19 账号留空（G）+ axe 无障碍扫描（H）+ 1440×900 截图（I）。
// 选择器约定见 /tmp/r2-homework-contract.md §6：
//   .hw-question / .hw-answer-input#hw-answer-<qid> / #hw-content-text / #hw-submit-btn
//   [data-testid="hw-receipt"] / #hw-withdraw-btn / [data-testid="hw-result"]
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import {
  DEMO_ACCOUNTS, newContext, loginFirstTime, loginExisting, logoutViaMenu, settle, makeChecker,
  waitHash, layoutCheck, runAxe, screenshot, writeJson, writeText, ensureDir
} from './lib/harness.mjs'

const require = createRequire(import.meta.url)
const AXE_PATH = require.resolve('axe-core/axe.min.js')
const SHOT_DIR = process.env.HW_SHOT_DIR || '/tmp/potatoedu-r2-qa/shots'
const NEW_TEACHER_NAME = '王老师留空测试'
const ANSWER_TEXT = 'E2E 第 1 题作答：把 x = 3 代入 2x + 1，得到 7。'
const NOTE_TEXT = 'E2E 提交说明：第 1 题已完成，其余题目先留空。'
const ANSWER_TEXT_2 = 'E2E 重交第 1 题作答：原式 = 7，验算无误。'
const NOTE_TEXT_2 = 'E2E 重交说明：撤回后重新填写并提交。'
const SHOT_NAMES = [
  '09-student-homework.png',
  '10-student-homework-submit.png',
  '10-student-homework-receipt.png',
  '10-student-homework-result.png'
]

function norm(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim() }
function compact(s) { return String(s == null ? '' : s).replace(/\s+/g, '') }
function errText(errors) { return JSON.stringify({ console: errors.console.slice(0, 5), page: errors.page.slice(0, 3) }).slice(0, 700) }
function checkNoErrors(c, label, errors) {
  c.check(label + '：无 console error / pageerror', errors.console.length === 0 && errors.page.length === 0, errText(errors))
}
function resetErrors(errors) { errors.console.length = 0; errors.page.length = 0 }

async function gotoPath(page, p, extra = 380) {
  await page.evaluate((x) => { location.hash = '#' + x }, p)
  await page.waitForFunction((x) => location.hash.startsWith('#' + x), p, { timeout: 5000 }).catch(() => {})
  await settle(page, extra)
}
async function pageBody(page) {
  return norm(await page.locator('body').innerText().catch(() => ''))
}
async function clickTab(page, re) {
  const tab = page.locator('[role="tab"]').filter({ hasText: re }).first()
  if (await tab.count() > 0) {
    await tab.click().catch(() => {})
    await page.waitForTimeout(280)
    return true
  }
  const btn = page.locator('.tabs .tab, .hw-tabs button, [role="tab"]').filter({ hasText: re }).first()
  if (await btn.count() > 0) { await btn.click().catch(() => {}); await page.waitForTimeout(280); return true }
  return false
}
async function clickFirstTodo(page) {
  const loc = page.locator('button, a').filter({ hasText: /去完成|开始作答/ }).first()
  await loc.waitFor({ state: 'visible', timeout: 8000 }).catch(() => {})
  if (await loc.count() === 0) return false
  await loc.click().catch(() => {})
  return true
}
async function readTodoCards(page) {
  return await page.evaluate(() => {
    const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 2 && r.height > 2 && cs.display !== 'none' && cs.visibility !== 'hidden' }
    const btns = [...document.querySelectorAll('button, a')].filter((b) => {
      if (b.closest('[role="tablist"]') || b.getAttribute('role') === 'tab') return false
      if (!vis(b)) return false
      return /去完成|开始作答/.test((b.innerText || '').replace(/\s+/g, ' ').trim())
    })
    return btns.map((b) => {
      let card = b.closest('article, .card, li, [data-testid]')
      if (!card) card = b.parentElement && b.parentElement.parentElement
      return {
        btnText: (b.innerText || '').replace(/\s+/g, ' ').trim(),
        disabled: !!b.disabled,
        cardText: card ? (card.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 300) : ''
      }
    })
  })
}
async function countListRows(page, re) {
  return await page.evaluate((source) => {
    const rx = new RegExp(source)
    const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 2 && r.height > 2 && cs.display !== 'none' && cs.visibility !== 'hidden' }
    const rows = [...document.querySelectorAll('button, a, [role="button"], .list-item')].filter((el) => {
      if (el.closest('[role="tablist"]') || el.getAttribute('role') === 'tab') return false
      if (!vis(el)) return false
      const t = (el.innerText || '').replace(/\s+/g, ' ').trim()
      return t.length > 0 && t.length < 400 && rx.test(t)
    })
    const leaf = rows.filter((el) => !rows.some((other) => other !== el && el.contains(other)))
    return leaf.length
  }, re.source)
}
async function clickRowMatching(page, re) {
  return await page.evaluate((source) => {
    const rx = new RegExp(source)
    const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 2 && r.height > 2 }
    const cands = [...document.querySelectorAll('button, a, [role="button"]')].filter((el) => {
      if (el.closest('[role="tablist"]') || el.getAttribute('role') === 'tab') return false
      if (!vis(el)) return false
      const t = (el.innerText || '').replace(/\s+/g, ' ')
      return rx.test(t)
    })
    if (!cands.length) return null
    const leaf = cands.find((el) => !cands.some((o) => o !== el && el.contains(o))) || cands[0]
    leaf.click()
    return (leaf.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 120)
  }, re.source)
}
async function readQuestions(page) {
  return await page.evaluate(() => {
    return [...document.querySelectorAll('.hw-question')].map((q, idx) => {
      const ta = q.querySelector('textarea.hw-answer-input')
      let labelOk = false
      if (ta) {
        if (ta.id) {
          try {
            const sel = 'label[for="' + (window.CSS && CSS.escape ? CSS.escape(ta.id) : ta.id) + '"]'
            labelOk = !!document.querySelector(sel)
          } catch (e) { labelOk = false }
        }
        if (!labelOk && ta.closest('label')) labelOk = true
        if (!labelOk && (ta.getAttribute('aria-label') || '').trim()) labelOk = true
        if (!labelOk && (ta.getAttribute('aria-labelledby') || '').trim()) labelOk = true
      }
      return {
        idx,
        text: (q.innerText || '').replace(/\s+/g, ' ').trim(),
        taId: ta ? ta.id : '',
        hasTextarea: !!ta,
        maxlength: ta ? ta.getAttribute('maxlength') : null,
        ariaInvalid: ta ? ta.getAttribute('aria-invalid') : null,
        ariaDescribedby: ta ? (ta.getAttribute('aria-describedby') || '') : '',
        labelOk,
        value: ta ? ta.value : null
      }
    })
  })
}
async function readStems(page) {
  return await page.evaluate(() => {
    // 只取纯题面（.hw-q-stem），不把题号 / 题型 / 分值标签拼进题干
    return [...document.querySelectorAll('.hw-question')].map((q) => {
      const stem = q.querySelector('.hw-q-stem')
      return stem ? (stem.innerText || stem.textContent || '').replace(/\s+/g, ' ').trim() : ''
    })
  })
}
async function shot(page, name) {
  ensureDir(SHOT_DIR)
  const file = path.join(SHOT_DIR, name)
  await page.evaluate(() => window.scrollTo(0, 0)).catch(() => {})
  await page.waitForTimeout(150)
  await page.screenshot({ path: file }).catch(() => {})
  return file
}
function pngInfo(file) {
  try {
    const b = fs.readFileSync(file)
    if (b.length < 24) return null
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20), bytes: b.length }
  } catch (e) { return null }
}

export default async function run({ browser, baseUrl, qaDir }) {
  const c = makeChecker()
  const details = {}
  const axeResults = []

  async function scanAxe(page, vpName, name, errors) {
    await page.waitForTimeout(150)
    let res
    try {
      res = await runAxe(page, AXE_PATH)
    } catch (e) {
      c.check(vpName + ' axe ' + name + ' 执行异常', false, e.message)
      return null
    }
    const rec = {
      viewport: vpName, page: name, total: res.total, seriousCritical: res.seriousCritical.length,
      violations: res.violations, consoleErrors: errors.console.slice(), pageErrors: errors.page.slice()
    }
    axeResults.push(rec)
    const sc = res.seriousCritical
    c.check(vpName + ' axe ' + name + '：serious+critical = 0', sc.length === 0,
      sc.length ? sc.map((v) => v.id + '(' + v.impact + ')×' + v.nodeCount + ' ' + JSON.stringify(v.nodes[0] && v.nodes[0].target).slice(0, 60)).join('; ')
        : '总违规 ' + res.total + '（非 serious/critical）')
    return rec
  }

  // ===================== A–F：学生作业全流程（单一桌面上下文） =====================
  const listCounts = { todo: 0, submitted: 0 }
  {
    const { context, page, errors } = await newContext(browser, 'desktop-1440')
    try {
      // ---------- A. 学生登录 → 作业列表 ----------
      const login = await loginFirstTime(page, baseUrl, 'student', DEMO_ACCOUNTS.student.newPassword)
      c.check('A 学生首次登录成功进入学生工作台', login.hash.startsWith('#/student/'), login.hash)
      await gotoPath(page, '/student/homework', 420)
      const listHash = await page.evaluate(() => location.hash)
      const listBody = await pageBody(page)
      c.check('A 进入 /student/homework 作业列表页', listHash.startsWith('#/student/homework') && /作业/.test(listBody), listHash + ' | ' + listBody.slice(0, 60))
      const tabTexts = (await page.locator('[role="tab"]').allInnerTexts().catch(() => [])).map(norm)
      c.check('A 列表含 待完成/已提交/已批改/在线考试 四个 Tab',
        ['待完成', '已提交', '已批改', '在线考试'].every((t) => tabTexts.some((x) => x.includes(t))), JSON.stringify(tabTexts))

      const todoCards = await readTodoCards(page)
      listCounts.todo = todoCards.length
      c.check('A 待完成列表展示作业卡片与「去完成」入口', todoCards.length >= 1, JSON.stringify(todoCards.slice(0, 2)).slice(0, 240))
      const firstCard = todoCards[0] || { cardText: '', btnText: '', disabled: true }
      c.check('A 待完成卡片含学科/标题/截止日期，按钮可用',
        /截止/.test(firstCard.cardText) && firstCard.cardText.length >= 12 && !firstCard.disabled,
        firstCard.cardText.slice(0, 160))
      await shot(page, '09-student-homework.png')

      await clickTab(page, /已提交/)
      await page.waitForTimeout(260)
      const subBody = await pageBody(page)
      listCounts.submitted = await countListRows(page, /待批改|提交于/)
      c.check('A 已提交 Tab 展示已提交记录（待批改）', listCounts.submitted >= 1 && /待批改/.test(subBody),
        JSON.stringify({ submitted: listCounts.submitted, excerpt: subBody.slice(0, 100) }))

      await clickTab(page, /已批改/)
      await page.waitForTimeout(260)
      const gradedBody = await pageBody(page)
      c.check('A 已批改 Tab 展示批改记录与得分（x / y）', /得分\s*\d+\s*\/\s*\d+/.test(gradedBody) && /已批改/.test(gradedBody), gradedBody.slice(0, 140))

      await clickTab(page, /在线考试/)
      await page.waitForTimeout(260)
      const examState = await page.evaluate(() => {
        const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 2 && r.height > 2 }
        const text = (document.body.innerText || '').replace(/\s+/g, ' ').trim()
        const examButtons = [...document.querySelectorAll('button, a, [role="button"]')].filter((el) => {
          if (el.closest('[role="tablist"]') || el.getAttribute('role') === 'tab') return false
          if (!vis(el)) return false
          return /进入考试|开始考试|参加考试|去考试/.test(el.innerText || '')
        }).map((el) => (el.innerText || '').trim())
        return { text: text.slice(0, 2500), examButtons }
      })
      c.check('A 在线考试 Tab 诚实显示尚未接入边界（无假考试入口）',
        /尚未接入/.test(examState.text) && examState.examButtons.length === 0,
        JSON.stringify({ buttons: examState.examButtons, excerpt: examState.text.slice(0, 140) }))
      c.check('A 在线考试不展示假时长/假满分数据',
        !/时长\s*[1-9]\d*\s*分钟/.test(examState.text) && !/满分\s*[1-9]\d*\s*分/.test(examState.text),
        examState.text.slice(0, 160))

      await clickTab(page, /待完成/)
      await page.waitForTimeout(240)
      checkNoErrors(c, 'A 作业列表', errors)
      resetErrors(errors)
      details.A = { listHash, todo: todoCards.length, submitted: listCounts.submitted, tabTexts }

      // ---------- B. 点第一份待完成 → 逐题作答页 ----------
      const clickedGo = await clickFirstTodo(page)
      const hB = await waitHash(page, (x) => x.includes('/student/homework/submit'), 7000)
      await settle(page, 450)
      const bHash = await page.evaluate(() => location.hash)
      const stepB = new URLSearchParams((bHash.split('?')[1] || '')).get('step')
      c.check('B 点「去完成」进入提交页 /student/homework/submit', clickedGo && hB.includes('/student/homework/submit'), hB)
      c.check('B 提交页 query step=answer', stepB === 'answer', bHash)

      const qsB = await readQuestions(page)
      const qCount = qsB.length
      const stems = await readStems(page)
      details.B = { qCount, questionIds: qsB.map((q) => q.taId), stems }
      c.check('B 逐题渲染题目（.hw-question + textarea.hw-answer-input）',
        qCount >= 1 && qsB.every((q) => q.hasTextarea && q.taId.startsWith('hw-answer-')),
        JSON.stringify(qsB.map((q) => ({ id: q.taId, has: q.hasTextarea }))))
      c.check('B 每题 textarea 关联 label、maxlength=10000、带 aria-describedby',
        qsB.every((q) => q.labelOk && q.maxlength === '10000' && q.ariaDescribedby.trim().length > 0),
        JSON.stringify(qsB.map((q) => ({ id: q.taId, label: q.labelOk, max: q.maxlength, desc: q.ariaDescribedby }))).slice(0, 300))
      c.check('B 题目展示题面/题型/分值',
        qsB.every((q) => q.text.length >= 6) && qsB.some((q) => /\d+\s*分/.test(q.text)) && /计算题|选择题|填空题|解答题|简答题|应用题|翻译题|写作题|默写题/.test(qsB.map((q) => q.text).join(' ')),
        qsB.map((q) => q.text.slice(0, 40)).join(' || ').slice(0, 260))

      const submitPageState = await page.evaluate(() => {
        const text = (document.body.innerText || '').replace(/\s+/g, ' ')
        const legacyWords = ['拍照', '上传文件', '确认范围', '提交方式', '文件上传与网页提交尚未接入'].filter((w) => text.includes(w))
        return {
          fileInputs: document.querySelectorAll('input[type="file"]').length,
          legacyWords,
          notice: /仅支持逐题文字作答[，,\s]*文件\/图片上传尚未接入/.test(text),
          hasContent: !!document.querySelector('#hw-content-text'),
          hasSubmit: !!document.querySelector('#hw-submit-btn'),
          excerpt: text.slice(0, 500)
        }
      })
      c.check('B 作答页无旧上传元素（无 input[type=file]、无拍照/上传文件/确认范围/提交方式）',
        submitPageState.fileInputs === 0 && submitPageState.legacyWords.length === 0,
        JSON.stringify({ files: submitPageState.fileInputs, legacyWords: submitPageState.legacyWords }).slice(0, 240))
      c.check('B 作答页显示「仅支持逐题文字作答，文件/图片上传尚未接入」',
        submitPageState.notice && Boolean(submitPageState.hasContent) && Boolean(submitPageState.hasSubmit),
        JSON.stringify({ notice: submitPageState.notice, content: submitPageState.hasContent, submit: submitPageState.hasSubmit }))
      c.check('B 不再出现旧告警「文件上传与网页提交尚未接入」',
        !submitPageState.excerpt.includes('文件上传与网页提交尚未接入') && submitPageState.legacyWords.indexOf('文件上传与网页提交尚未接入') === -1)

      // 390×844 无横向溢出（同一页面改视口检查后恢复 1440×900）
      await page.setViewportSize({ width: 390, height: 844 })
      await page.waitForTimeout(240)
      const layout390 = await layoutCheck(page)
      c.check('B 提交页 390×844 无横向溢出', layout390.overflow === false && layout390.offenders.length === 0,
        JSON.stringify({ overflow: layout390.overflow, w: layout390.docScrollWidth, inner: layout390.innerWidth, offenders: layout390.offenders.slice(0, 2) }).slice(0, 300))
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.waitForTimeout(240)
      checkNoErrors(c, 'B 逐题作答页', errors)
      resetErrors(errors)

      // ---------- C. 校验：全空拦截 → 部分作答+提交说明提交 → 回执 ----------
      await page.locator('#hw-submit-btn').click()
      await page.waitForFunction(() => /请至少填写一题/.test(document.body.innerText || ''), null, { timeout: 4000 }).catch(() => {})
      await page.waitForTimeout(200)
      const emptyState = await page.evaluate(() => {
        const text = (document.body.innerText || '').replace(/\s+/g, ' ')
        const alerts = [...document.querySelectorAll('.alert, [role="alert"]')].map((el) => (el.innerText || '').replace(/\s+/g, ' ').trim())
        return {
          hash: location.hash,
          hasMsg: /请至少填写一题的答案或提交说明/.test(text),
          alerts: alerts.join(' | ').slice(0, 240),
          receipt: !!document.querySelector('[data-testid="hw-receipt"]')
        }
      })
      c.check('C 全空提交被校验拦截并提示「请至少填写一题的答案或提交说明」',
        emptyState.hasMsg, JSON.stringify({ alert: emptyState.alerts, hash: emptyState.hash }).slice(0, 260))
      c.check('C 全空提交后停留作答页、不进入回执',
        emptyState.hash.includes('/student/homework/submit') && !emptyState.hash.includes('step=receipt') && !emptyState.receipt,
        emptyState.hash)
      c.check('C 全空提交无 pageerror', errors.page.length === 0, errText(errors))

      await page.locator('.hw-answer-input').first().fill(ANSWER_TEXT)
      const others = await page.evaluate(() => [...document.querySelectorAll('textarea.hw-answer-input')].slice(1).map((el) => el.value))
      await page.locator('#hw-content-text').fill(NOTE_TEXT)
      c.check('C 只填写第 1 题答案与提交说明，其余题留空', others.every((v) => v === ''), JSON.stringify({ others: others.length, empty: others.every((v) => v === '') }))
      c.check('C 提交前未出现字段错误提示', errors.page.length === 0, errText(errors))
      await shot(page, '10-student-homework-submit.png')

      await page.locator('#hw-submit-btn').click()
      await page.locator('[data-testid="hw-receipt"]').first().waitFor({ state: 'visible', timeout: 9000 }).catch(() => {})
      const hC = await waitHash(page, (x) => x.includes('step=receipt'), 7000)
      await page.waitForTimeout(260)
      const receiptVisible = await page.locator('[data-testid="hw-receipt"]').first().isVisible().catch(() => false)
      const receiptText = receiptVisible ? norm(await page.locator('[data-testid="hw-receipt"]').first().innerText()) : ''
      const fullC = await pageBody(page)
      const receiptCompact = compact(receiptText)
      const receiptAnswers = receiptVisible ? await page.evaluate(() => {
        const box = document.querySelector('[data-testid="hw-receipt"]')
        if (!box) return []
        const q = (sel) => box.querySelector(sel)
        return [...box.querySelectorAll('.hw-receipt-answer')].map((el) => ({
          text: (el.innerText || '').replace(/\s+/g, ' ').trim(),
          stem: (el.querySelector('.hw-receipt-stem') ? el.querySelector('.hw-receipt-stem').innerText : '').replace(/\s+/g, ' ').trim(),
          answer: (el.querySelector('.hw-answer-text') ? el.querySelector('.hw-answer-text').innerText : '').replace(/\s+/g, ' ').trim()
        }))
      }) : []
      details.C_receiptAnswers = receiptAnswers.map((ra) => ({ stem: ra.stem.slice(0, 30), answer: ra.answer.slice(0, 60) }))
      c.check('C 部分作答 + 提交说明提交成功，进入回执（step=receipt + hw-receipt）',
        receiptVisible && hC.includes('step=receipt'), JSON.stringify({ hC, receiptVisible }))
      const noMatch = receiptText.match(/SUB-\d+/)
      c.check('C 回执含回执号（SUB-数字）', Boolean(noMatch), receiptText.slice(0, 140))
      c.check('C 回执含提交时间', /\d{1,2}:\d{2}/.test(receiptText) && /\d{1,2}[-/月]\d{1,2}/.test(receiptText), receiptText.slice(0, 140))
      const ratio = receiptText.match(/(\d+)\s*\/\s*(\d+)\s*题/)
      c.check('C 回执显示题数进度（x / 总题数 题，单位“题”）', Boolean(ratio) && Number(ratio[2]) === qCount && Number(ratio[1]) >= 1,
        JSON.stringify({ ratio: ratio && ratio[0], qCount }))
      c.check('C 回执显示提交方式「逐题在线作答」', /逐题在线作答/.test(receiptText), receiptText.slice(0, 160))
      c.check('C 回执显示提交说明', receiptCompact.includes(compact(NOTE_TEXT)) || compact(fullC).includes(compact(NOTE_TEXT)), '')
      c.check('C 回执显示预计批改状态（等待老师批改）', /等待老师批改|等待.*批改/.test(receiptText), receiptText.slice(0, 180))
      const receiptStemsOk = receiptAnswers.length === qCount && qCount === 4 &&
        receiptAnswers.every((ra, i) => compact(ra.stem).length >= 6 && compact(ra.stem) === compact(stems[i] || ''))
      const receiptNumbersOk = receiptAnswers.every((ra, i) => ra.text.includes('第 ' + (i + 1) + ' 题'))
      const receiptAnswerOk = receiptAnswers.length === qCount &&
        compact(receiptAnswers[0] ? receiptAnswers[0].answer : '').includes(compact(ANSWER_TEXT)) &&
        receiptAnswers.slice(1).every((ra) => /未作答/.test(ra.answer))
      c.check('C 回执逐题展示全部 4 题（题号 + 题干 + 答案）：已答题显示作答文本，空白题显示「未作答」',
        qCount === 4 && receiptAnswers.length === 4 && receiptStemsOk && receiptNumbersOk && receiptAnswerOk,
        JSON.stringify({ qCount, answers: receiptAnswers.length, stems: receiptStemsOk, numbers: receiptNumbersOk, answer1: receiptAnswerOk, stemsTaken: stems.map((s) => s.slice(0, 12)) }).slice(0, 360))
      c.check('C 回执提交题数为 4 / 4 题（全部题目均被覆盖，含空白题）',
        Boolean(ratio) && ratio[0].replace(/\s+/g, ' ') === '4 / 4 题' && qCount === 4, ratio ? ratio[0] : '')
      c.check('C 回执未显示旧「提交页数 / 文件列表」文案',
        !/提交页数/.test(receiptText) && !/\.pdf|\.jpg|\.png/i.test(receiptText) && !/上传文件/.test(receiptText),
        receiptText.slice(0, 160))
      await shot(page, '10-student-homework-receipt.png')
      checkNoErrors(c, 'C 校验与提交回执', errors)
      resetErrors(errors)
      details.C = { ratio: ratio && ratio[0], receiptNo: noMatch && noMatch[0], receiptExcerpt: receiptText.slice(0, 300) }

      // ---------- D/E. 撤回 → 二次确认 → 重交（快速双击）→ 新回执 → 列表状态 ----------
      const r1No = noMatch && noMatch[0] ? noMatch[0] : ''
      const withdrawState = await page.evaluate(() => {
        const b = document.querySelector('#hw-withdraw-btn')
        if (!b) return null
        const r = b.getBoundingClientRect()
        return { text: (b.innerText || '').replace(/\s+/g, ' ').trim(), disabled: !!b.disabled, ariaDisabled: b.getAttribute('aria-disabled'), visible: r.width > 2 && r.height > 2 }
      })
      c.check('E 回执显示可用的撤回按钮（未批改且截止前）',
        Boolean(withdrawState) && withdrawState.visible && !withdrawState.disabled && withdrawState.ariaDisabled !== 'true',
        JSON.stringify(withdrawState))
      if (withdrawState && withdrawState.visible && !withdrawState.disabled) {
        await page.locator('#hw-withdraw-btn').click()
        const dlg = page.locator('[role="alertdialog"]').first()
        await dlg.waitFor({ state: 'visible', timeout: 3500 }).catch(() => {})
        const dlgVisible = await dlg.isVisible().catch(() => false)
        const dlgText = dlgVisible ? norm(await dlg.innerText()) : ''
        c.check('E 点撤回弹出二次确认（含撤回与确认文案）', dlgVisible && /撤回/.test(dlgText) && /确认/.test(dlgText), dlgText.slice(0, 160))
        if (dlgVisible) {
          const okBtn = dlg.locator('button').filter({ hasText: /确认/ }).first()
          if (await okBtn.count() > 0) await okBtn.click().catch(() => {})
          else await dlg.locator('.btn-danger-solid, button.btn-primary').first().click().catch(() => {})
        }
        const hE = await waitHash(page, (x) => x.includes('/student/homework/submit') && x.includes('step=answer'), 8000)
        await page.locator('.hw-question').first().waitFor({ state: 'visible', timeout: 8000 }).catch(() => {})
        await settle(page, 380)
        const afterW = await page.evaluate(() => {
          const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 2 && r.height > 2 }
          const rc = document.querySelector('[data-testid="hw-receipt"]')
          return { hash: location.hash, questions: document.querySelectorAll('.hw-question').length, receiptVisible: rc ? vis(rc) : false }
        })
        c.check('E 确认撤回后回到逐题作答（step=answer，回执消失）',
          hE.includes('step=answer') && afterW.questions === qCount && !afterW.receiptVisible,
          JSON.stringify({ hE, ...afterW }))
        await page.locator('.hw-answer-input').first().fill(ANSWER_TEXT_2)
        await page.locator('#hw-content-text').fill(NOTE_TEXT_2)
        const dbl = await page.evaluate(() => {
          const b = document.querySelector('#hw-submit-btn')
          if (!b) return false
          b.click(); b.click()
          return true
        })
        await page.locator('[data-testid="hw-receipt"]').first().waitFor({ state: 'visible', timeout: 10000 }).catch(() => {})
        const hR2 = await waitHash(page, (x) => x.includes('step=receipt'), 8000)
        await page.waitForTimeout(650)
        const r2state = await page.evaluate(() => {
          const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 2 && r.height > 2 }
          const rs = [...document.querySelectorAll('[data-testid="hw-receipt"]')].filter(vis)
          const text = rs[0] ? (rs[0].innerText || '').replace(/\s+/g, ' ') : ''
          const body = (document.body.innerText || '').replace(/\s+/g, ' ')
          return {
            count: rs.length, hash: location.hash, text,
            conflict: /已经提交过|重复提交|请勿重复|状态已变化|操作发生冲突/.test(body),
            sub: (text.match(/SUB-\d+/) || [''])[0]
          }
        })
        c.check('D 快速双击提交只产生一次提交并停在新回执页',
          dbl && r2state.count === 1 && hR2.includes('step=receipt') && Boolean(r2state.sub) && !r2state.conflict,
          JSON.stringify({ dbl, count: r2state.count, hash: hR2, sub: r2state.sub, conflict: r2state.conflict }))
        c.check('E 撤回重交生成新回执并显示新作答',
          Boolean(r2state.sub) && r2state.sub !== r1No && compact(r2state.text).includes(compact(ANSWER_TEXT_2)),
          JSON.stringify({ old: r1No, next: r2state.sub, newAnswerShown: compact(r2state.text).includes(compact(ANSWER_TEXT_2)) }))
        checkNoErrors(c, 'D/E 撤回与重交', errors)
        resetErrors(errors)

        await gotoPath(page, '/student/homework', 420)
        await clickTab(page, /待完成/)
        await settle(page, 280)
        const todoAfter = (await readTodoCards(page)).length
        await clickTab(page, /已提交/)
        await settle(page, 320)
        const submittedAfter = await countListRows(page, /待批改|提交于/)
        c.check('E 撤回重交后列表状态正确（待完成 -1、已提交 +1）',
          todoAfter === listCounts.todo - 1 && submittedAfter === listCounts.submitted + 1,
          JSON.stringify({ todoBefore: listCounts.todo, todoAfter, submittedBefore: listCounts.submitted, submittedAfter }))
        details.E = { r1No, r2No: r2state.sub, todoAfter, submittedAfter }
        resetErrors(errors)
      }

      // ---------- F. 已批改结果 ----------
      await clickTab(page, /已批改/)
      await page.waitForTimeout(320)
      const gradedClicked = await clickRowMatching(page, /得分\s*\d+\s*\/\s*\d+/)
      const hF = await waitHash(page, (x) => x.includes('/student/homework/submit') && x.includes('step=result'), 7000)
      await page.locator('[data-testid="hw-result"]').first().waitFor({ state: 'visible', timeout: 8000 }).catch(() => {})
      await settle(page, 420)
      const resultVisible = await page.locator('[data-testid="hw-result"]').first().isVisible().catch(() => false)
      const resultText = resultVisible ? norm(await page.locator('[data-testid="hw-result"]').first().innerText()) : ''
      const fullF = await pageBody(page)
      const resultCompact = compact(resultText)
      details.F = { clicked: gradedClicked, hash: hF, excerpt: resultText.slice(0, 400) }
      c.check('F 已批改列表条目可进入批改结果页（step=result + hw-result）',
        Boolean(gradedClicked) && hF.includes('step=result') && resultVisible,
        JSON.stringify({ clicked: gradedClicked, hF, resultVisible }).slice(0, 280))
      c.check('F 结果页显示批改结果与得分/满分',
        /批改结果|批改完成/.test(resultText) && /\d+\s*\/\s*\d+/.test(resultText) && /得分|分/.test(resultText),
        resultText.slice(0, 180))
      c.check('F 结果页展示逐题作答/得分/评语（含答案文本与教师评语）',
        resultCompact.includes(compact('2x + 9 = 25')) && resultCompact.includes(compact('步骤完整。')) && /20\s*\/\s*20/.test(resultText) && /正确|答对/.test(resultText),
        JSON.stringify({ answer: resultCompact.includes(compact('2x + 9 = 25')), comment: resultCompact.includes(compact('步骤完整。')), score: /20\s*\/\s*20/.test(resultText) }).slice(0, 240))
      c.check('F 结果页展示错题题面、「你的答案」与教师建议',
        /你的答案/.test(resultText) && resultCompact.includes(compact('甲、乙两车从相距 240 千米')) && resultCompact.includes(compact('等量关系正确，最后一步计算马虎')),
        JSON.stringify({ yourAnswer: /你的答案/.test(resultText), stem: resultCompact.includes(compact('甲、乙两车从相距 240 千米')), advice: resultCompact.includes(compact('等量关系正确')) }).slice(0, 240))
      c.check('F 结果页不显示假「班级第」排名或「批改于 —」时间',
        !/班级第|班级排名/.test(fullF) && !/批改于\s*—/.test(fullF) && !/批改时间\s*[：:]\s*—/.test(fullF),
        fullF.match(/班级第|班级排名|批改于[^。]{0,10}/g)?.slice(0, 3).join(' | ') || '')
      await shot(page, '10-student-homework-result.png')
      checkNoErrors(c, 'F 批改结果', errors)
      resetErrors(errors)
    } catch (e) {
      c.check('A–F 学生作业全流程异常', false, e.message)
      await screenshot(page, qaDir, 'fail-homework-flow').catch(() => {})
    } finally { await context.close() }
  }

  // ===================== G. D-19：账号留空 = 保持当前账号 =====================
  {
    const { context, page, errors } = await newContext(browser, 'desktop-1440')
    try {
      const login = await loginFirstTime(page, baseUrl, 'teacher', DEMO_ACCOUNTS.teacher.newPassword)
      c.check('G 教师首次登录成功进入教师工作台', login.hash.startsWith('#/teacher/'), login.hash)
      resetErrors(errors)
      await settle(page, 300)
      await page.locator('.topbar .user').first().click()
      await page.locator('#user-menu-panel').waitFor({ state: 'visible', timeout: 3000 }).catch(() => {})
      await page.locator('#user-menu-panel .um-item').filter({ hasText: '账号设置' }).first().click()
      const gh = await waitHash(page, (h) => h.includes('/account-setup') && h.includes('from=account'), 6000)
      await settle(page, 420)
      await page.waitForFunction((acc) => {
        const el = document.querySelector('#setup-account')
        return !!el && el.value === acc
      }, DEMO_ACCOUNTS.teacher.account, { timeout: 5000 }).catch(() => {})
      const st = await page.evaluate(() => {
        const el = document.querySelector('#setup-account')
        const hint = document.querySelector('#setup-account-hint')
        const body = (document.body.innerText || '').replace(/\s+/g, ' ')
        const r = el ? el.getBoundingClientRect() : null
        return {
          hash: location.hash,
          value: el ? el.value : null,
          disabled: el ? el.disabled : null,
          visible: !!r && r.width > 2 && r.height > 2,
          hint: hint ? (hint.innerText || '').trim() : '',
          describedBy: el ? (el.getAttribute('aria-describedby') || '') : '',
          bodyHint: /留空表示保持当前账号/.test(body)
        }
      })
      details.G = { ...st }
      c.check('G 账号设置页 hash 带 role=teacher 与 from=account', gh.includes('role=teacher') && gh.includes('from=account'), gh)
      c.check('G 教师账号预填 TEA12345 且可编辑', st.value === DEMO_ACCOUNTS.teacher.account && st.disabled === false && st.visible,
        JSON.stringify({ value: st.value, disabled: st.disabled, visible: st.visible }))
      c.check('G 账号字段提示「留空表示保持当前账号」',
        /留空表示保持当前账号/.test(st.hint) && st.bodyHint && st.describedBy.includes('setup-account-hint'),
        JSON.stringify({ hint: st.hint, bodyHint: st.bodyHint, describedBy: st.describedBy }).slice(0, 260))

      await page.fill('#setup-account', '')
      await page.fill('#setup-name', NEW_TEACHER_NAME)
      await page.locator('#setup-submit').click()
      const backH = await waitHash(page, (h) => h.startsWith('#/teacher/'), 9000)
      await settle(page, 420)
      c.check('G 清空账号并修改显示名后保存回到教师工作台', backH.startsWith('#/teacher/'), backH)
      await page.waitForFunction((n) => (document.querySelector('.topbar .user')?.innerText || '').includes(n), NEW_TEACHER_NAME, { timeout: 4000 }).catch(() => {})
      const topbar = norm(await page.locator('.topbar .user').first().innerText().catch(() => ''))
      c.check('G 保存后右上角显示新显示名', topbar.includes(NEW_TEACHER_NAME), topbar)
      const stored = await page.evaluate(() => {
        try { return JSON.parse(localStorage.getItem('mpe-local-account-v1:teacher') || 'null') } catch (e) { return null }
      })
      c.check('G 本机账号记录 account 仍为 TEA12345、name 已更新',
        Boolean(stored) && stored.account === DEMO_ACCOUNTS.teacher.account && stored.name === NEW_TEACHER_NAME,
        JSON.stringify(stored).slice(0, 200))
      const outHash = await logoutViaMenu(page)
      c.check('G 退出登录回到登录页', outHash.startsWith('#/login'), outHash)
      const reHash = await loginExisting(page, baseUrl, 'teacher', DEMO_ACCOUNTS.teacher.account, DEMO_ACCOUNTS.teacher.newPassword)
      await settle(page, 380)
      c.check('G 退出后可用 TEA12345 + 新密码重新登录', reHash.startsWith('#/teacher/'), reHash)
      const topbar2 = norm(await page.locator('.topbar .user').first().innerText().catch(() => ''))
      c.check('G 重新登录后右上角仍显示新显示名', topbar2.includes(NEW_TEACHER_NAME), topbar2)
      checkNoErrors(c, 'G D-19 账号留空', errors)
    } catch (e) {
      c.check('G D-19 账号留空场景异常', false, e.message)
      await screenshot(page, qaDir, 'fail-homework-flow-D19').catch(() => {})
    } finally { await context.close() }
  }

  // ===================== H. axe 扫描：提交页 / 回执 / 结果 × 两种视口 =====================
  const scanViewports = [
    { name: 'desktop-1440', width: 1440, height: 900, mobile: false, font: 'base' },
    { name: 'mobile-390', width: 390, height: 844, mobile: true, font: 'base' }
  ]
  for (const vp of scanViewports) {
    const { context, page, errors } = await newContext(browser, vp)
    try {
      const login = await loginFirstTime(page, baseUrl, 'student', DEMO_ACCOUNTS.student.newPassword)
      if (!login.hash.startsWith('#/student/')) {
        c.check('H axe ' + vp.name + ' 学生登录失败', false, login.hash)
        continue
      }
      resetErrors(errors)
      await gotoPath(page, '/student/homework', 420)
      await clickFirstTodo(page)
      await waitHash(page, (x) => x.includes('/student/homework/submit'), 7000)
      await settle(page, 460)
      if (vp.name === 'mobile-390') {
        const layout = await layoutCheck(page)
        c.check('H 提交页 390×844 无横向溢出（移动端上下文）', layout.overflow === false && layout.offenders.length === 0,
          JSON.stringify({ overflow: layout.overflow, inner: layout.innerWidth, scroll: layout.docScrollWidth }).slice(0, 240))
      }
      await scanAxe(page, vp.name, 'student-homework-submit', errors)

      await page.locator('.hw-answer-input').first().fill('axe 扫描用答案：代入求值得 7。')
      await page.locator('#hw-content-text').fill('axe 扫描用提交说明')
      await page.locator('#hw-submit-btn').click()
      await page.locator('[data-testid="hw-receipt"]').first().waitFor({ state: 'visible', timeout: 10000 }).catch(() => {})
      await waitHash(page, (x) => x.includes('step=receipt'), 7000)
      await settle(page, 420)
      const receiptSeen = await page.locator('[data-testid="hw-receipt"]').first().isVisible().catch(() => false)
      if (!receiptSeen) c.check('H axe ' + vp.name + ' 未能进入回执页', false, await page.evaluate(() => location.hash))
      else await scanAxe(page, vp.name, 'student-homework-receipt', errors)

      await gotoPath(page, '/student/homework', 420)
      await clickTab(page, /已批改/)
      await page.waitForTimeout(300)
      const clicked = await clickRowMatching(page, /得分\s*\d+\s*\/\s*\d+/)
      await waitHash(page, (x) => x.includes('step=result'), 7000)
      await page.locator('[data-testid="hw-result"]').first().waitFor({ state: 'visible', timeout: 8000 }).catch(() => {})
      await settle(page, 420)
      const resultSeen = await page.locator('[data-testid="hw-result"]').first().isVisible().catch(() => false)
      if (!clicked || !resultSeen) c.check('H axe ' + vp.name + ' 未能进入结果页', false, JSON.stringify({ clicked, hash: await page.evaluate(() => location.hash) }))
      else await scanAxe(page, vp.name, 'student-homework-result', errors)
      checkNoErrors(c, 'H axe ' + vp.name + ' 扫描流程', errors)
    } catch (e) {
      c.check('H axe ' + vp.name + ' 场景异常', false, e.message)
    } finally { await context.close() }
  }

  // axe 汇总写入 qaDir
  const scTotal = axeResults.reduce((s, r) => s + r.seriousCritical, 0)
  const axeTotal = axeResults.reduce((s, r) => s + r.total, 0)
  const byImpact = {}
  for (const r of axeResults) for (const v of r.violations) byImpact[v.impact || 'unknown'] = (byImpact[v.impact || 'unknown'] || 0) + v.nodeCount
  const axeSummary = { time: new Date().toISOString(), scans: axeResults.length, totalNodes: axeTotal, seriousCriticalNodes: scTotal, byImpact, results: axeResults }
  writeJson(path.join(qaDir, 'axe-summary-homework.json'), axeSummary)
  const axeLines = [
    '马铃薯教育前端 · 作业模块 axe-core 扫描摘要',
    '时间：' + axeSummary.time,
    '扫描页次：' + axeResults.length + '（提交页/回执页/结果页 × 1440×900 与 390×844）',
    '违规节点总数：' + axeTotal + '；serious+critical 节点：' + scTotal,
    '按影响级别：' + JSON.stringify(byImpact),
    ''
  ]
  for (const r of axeResults) {
    axeLines.push((r.seriousCritical === 0 ? 'PASS ' : 'FAIL ') + r.viewport + ' ' + r.page + ' | total=' + r.total + ' serious/critical=' + r.seriousCritical)
    for (const v of r.violations) {
      axeLines.push('    - [' + (v.impact || '?') + '] ' + v.id + ' ×' + v.nodeCount + '：' + v.help + ' | 例 ' + JSON.stringify(v.nodes[0] && v.nodes[0].target))
    }
  }
  axeLines.push('')
  axeLines.push('检查项：通过 ' + c.pass.length + ' / 失败 ' + c.fail.length)
  writeText(path.join(qaDir, 'axe-summary-homework.txt'), axeLines.join('\n') + '\n')

  // ===================== I. 截图核对（1440×900 PNG） =====================
  const shots = SHOT_NAMES.map((name) => {
    const file = path.join(SHOT_DIR, name)
    const info = pngInfo(file)
    return { name, file, ...(info || {}) }
  })
  c.check('I 四张 1440×900 截图已保存到 ' + SHOT_DIR,
    shots.every((s) => s.width === 1440 && s.height === 900 && s.bytes > 5000),
    JSON.stringify(shots.map((s) => ({ name: s.name, w: s.width, h: s.height, bytes: s.bytes }))).slice(0, 400))

  const result = { pass: c.pass.length, fail: c.fail.length, failures: c.fail.map((f) => f.name + ' | ' + f.extra) }
  writeJson(path.join(qaDir, 'e2e-homework-flow.json'), {
    time: new Date().toISOString(), ...result, axeScans: axeResults.length, axeSeriousCritical: scTotal, details
  })
  return { name: 'homework-flow', ...result, axeScans: axeResults.length, axeSeriousCritical: scTotal }
}
