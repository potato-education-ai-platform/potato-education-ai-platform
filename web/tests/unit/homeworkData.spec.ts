import { describe, it, expect, beforeEach } from 'vitest'
import {
  HOMEWORK_MAX_ANSWERS, HOMEWORK_MAX_TEXT_LENGTH,
  normalizeHomeworkQuestions, validateHomeworkSubmission, submissionFingerprint,
  isReceiptWithdrawable, withdrawDisabledReason, homeworkErrorMessage
} from '@/utils/homework'
import { apiGet, apiPost, resetClientForTests, ApiException } from '@/api/client'
import { setupStudentApi } from '@/api/registry.student'
import { resetMockDb, mockDbGet, mockDbSet } from '@/api/mockDb'

function setupMockStudent() {
  resetClientForTests()
  resetMockDb()
  setupStudentApi()
  ;(window as any).__MPE_FAST__ = true
}

async function captureError(p: Promise<unknown>): Promise<any> {
  let caught: any = null
  try { await p } catch (e) { caught = e }
  expect(caught).toBeInstanceOf(ApiException)
  return caught
}

function answersFor(homework: any, overrides?: Record<string, string>) {
  return (homework.questions || []).map(function (q: any) {
    const id = q.questionId || q.id
    const text = overrides && Object.prototype.hasOwnProperty.call(overrides, id) ? overrides[id] : '答案 ' + id
    return { questionId: id, answerText: text }
  })
}

async function getHomework() {
  return (await apiGet<any>('/v1/bff/student/homework')).data
}

beforeEach(() => {
  setupMockStudent()
})

/* ============================ utils/homework.ts ============================ */

describe('normalizeHomeworkQuestions', () => {
  it('空 / 非数组返回 []', () => {
    expect(normalizeHomeworkQuestions(null)).toEqual([])
    expect(normalizeHomeworkQuestions(undefined)).toEqual([])
    expect(normalizeHomeworkQuestions('x')).toEqual([])
    expect(normalizeHomeworkQuestions({})).toEqual([])
    expect(normalizeHomeworkQuestions([])).toEqual([])
  })

  it('提取有效题目：questionId 优先、id 兜底，跳过无有效编号与非对象条目', () => {
    const list = normalizeHomeworkQuestions([
      null, 'x', 12, {},
      { questionId: ' q1 ', id: 'legacy', no: 3, order: 4, type: '计算题', stem: '题面一', score: 10 },
      { id: 22, type: 5, stem: 99, score: '7.5' },
      { questionId: 0, id: 'fallback-0', stem: '零号题', score: 'abc' },
      { questionId: true, id: { x: 1 } },
      { questionId: '', id: '' }
    ])
    expect(list).toEqual([
      { id: 'q1', questionId: 'q1', no: 3, order: 4, type: '计算题', stem: '题面一', score: 10 },
      { id: '22', questionId: '22', no: 2, order: 2, type: '5', stem: '99', score: 7.5 },
      { id: '0', questionId: '0', no: 3, order: 3, type: '', stem: '零号题', score: null }
    ])
  })

  it('no/order 缺失按顺序号补齐，score 非数字为 null，type/stem 缺失为空串', () => {
    const list = normalizeHomeworkQuestions([
      { questionId: 'a' },
      { questionId: 'b', no: 9 },
      { questionId: 'c', order: 8 }
    ])
    expect(list.map(function (q) { return [q.no, q.order, q.score, q.type, q.stem] })).toEqual([
      [1, 1, null, '', ''],
      [9, 9, null, '', ''],
      [8, 8, null, '', '']
    ])
  })
})

describe('validateHomeworkSubmission', () => {
  const questions = [
    { id: 'q1', questionId: 'q1', no: 1, order: 1, type: '计算题', stem: '1 + 1 = ?', score: 5 },
    { id: 'q2', questionId: 'q2', no: 2, order: 2, type: '解答题', stem: '写出计算过程', score: 10 }
  ]

  it('题目为空 / 非法：返回明确表单错误且 payload 为 null', () => {
    for (const raw of [[], null, undefined, 'x', {}]) {
      const res = validateHomeworkSubmission({ homeworkId: 'h1', questions: raw, answers: { q1: '2' } })
      expect(res.ok).toBe(false)
      expect(res.payload).toBeNull()
      expect(res.formError).toBe('这份作业暂时没有可作答的题目，请返回作业列表联系老师。')
      expect(res.fieldErrors).toEqual({})
    }
  })

  it('题目重复：返回题目数据异常表单错误', () => {
    const res = validateHomeworkSubmission({
      homeworkId: 'h1',
      questions: [questions[0], { id: 'q1', questionId: 'q1', no: 2, order: 2, stem: '重复题', score: 5 }],
      answers: { q1: '2' }
    })
    expect(res.ok).toBe(false)
    expect(res.payload).toBeNull()
    expect(res.formError).toBe('题目数据异常（题目重复），请刷新页面后重试。')
  })

  it('题量超过上限：默认 200，scope.maxAnswers 更严格要求且不超过 200', () => {
    const many = Array.from({ length: HOMEWORK_MAX_ANSWERS + 1 }, function (_, i) {
      return { questionId: 'q' + i, order: i + 1, stem: '题 ' + i }
    })
    const big = validateHomeworkSubmission({ homeworkId: 'h1', questions: many, answers: { q0: 'x' } })
    expect(big.ok).toBe(false)
    expect(big.formError).toContain('上限')
    expect(big.formError).toContain('200')

    const scoped = validateHomeworkSubmission({
      homeworkId: 'h1',
      questions: [{ questionId: 'a' }, { questionId: 'b' }, { questionId: 'c' }],
      answers: { a: '1' },
      scope: { maxAnswers: 2 }
    })
    expect(scoped.ok).toBe(false)
    expect(scoped.formError).toContain('最多 2 题')

    const clamped = validateHomeworkSubmission({
      homeworkId: 'h1',
      questions: many,
      answers: { q0: 'x' },
      scope: { maxAnswers: 999 }
    })
    expect(clamped.ok).toBe(false)
    expect(clamped.formError).toContain('200')
  })

  it('答案超长与提交说明超长：对应 fieldErrors，payload null；scope 更严格时按 scope', () => {
    const tooLong = '答'.repeat(HOMEWORK_MAX_TEXT_LENGTH + 1)
    const res = validateHomeworkSubmission({
      homeworkId: 'h1', questions, answers: { q1: tooLong, q2: '正常' }, contentText: tooLong
    })
    expect(res.ok).toBe(false)
    expect(res.payload).toBeNull()
    expect(res.fieldErrors.q1).toBe('答案最多 10000 字，请精简后再作答。')
    expect(res.fieldErrors.contentText).toBe('提交说明最多 10000 字，请精简后再填写。')
    expect(res.formError).toBe('')

    const scoped = validateHomeworkSubmission({
      homeworkId: 'h1', questions, answers: { q1: '123456' }, scope: { maxTextLength: 5 }
    })
    expect(scoped.ok).toBe(false)
    expect(scoped.fieldErrors.q1).toBe('答案最多 5 字，请精简后再作答。')
    expect(scoped.payload).toBeNull()
  })

  it('答案与提交说明全部空白：表单错误；仅提交说明非空视为有效并包含全部题目空白答案', () => {
    const blank = validateHomeworkSubmission({
      homeworkId: 'h1', questions, answers: { q1: '   ', q2: '\n\t' }, contentText: '  '
    })
    expect(blank.ok).toBe(false)
    expect(blank.payload).toBeNull()
    expect(blank.formError).toBe('请至少填写一题的答案或提交说明。')

    const contentOnly = validateHomeworkSubmission({
      homeworkId: 'h1', questions, answers: { q1: ' ', q2: '' }, contentText: '  说明文字  '
    })
    expect(contentOnly.ok).toBe(true)
    expect(contentOnly.payload).toEqual({
      homeworkId: 'h1',
      contentText: '说明文字',
      answers: [
        { questionId: 'q1', answerText: '' },
        { questionId: 'q2', answerText: '' }
      ]
    })
  })

  it('成功：trim 答案、按题目顺序覆盖全部题目（含空白）、忽略多余题目键，contentText 仅在非空时包含', () => {
    const res = validateHomeworkSubmission({
      homeworkId: 'hw-9',
      questions: [...questions, { questionId: 'q3', order: 3, stem: '空题' }],
      answers: { q2: '  过程正确  ', q1: '  2  ', extra: '不提交', q3: '   ' },
      contentText: '   已检查   '
    })
    expect(res.ok).toBe(true)
    expect(res.fieldErrors).toEqual({})
    expect(res.formError).toBe('')
    expect(res.payload).toEqual({
      homeworkId: 'hw-9',
      contentText: '已检查',
      answers: [
        { questionId: 'q1', answerText: '2' },
        { questionId: 'q2', answerText: '过程正确' },
        { questionId: 'q3', answerText: '' }
      ]
    })

    const noContent = validateHomeworkSubmission({
      homeworkId: 'hw-9', questions, answers: { q1: '2' }, contentText: '   '
    })
    expect(noContent.ok).toBe(true)
    expect(noContent.payload).toEqual({
      homeworkId: 'hw-9',
      answers: [
        { questionId: 'q1', answerText: '2' },
        { questionId: 'q2', answerText: '' }
      ]
    })
    expect('contentText' in (noContent.payload as any)).toBe(false)
  })
})

describe('submissionFingerprint', () => {
  it('同一 payload 稳定一致；contentText/答案/顺序变化都会改变指纹', () => {
    const base = {
      homeworkId: 'h1',
      answers: [{ questionId: 'q1', answerText: 'A' }, { questionId: 'q2', answerText: 'B' }]
    }
    const same = { answers: [{ questionId: 'q1', answerText: 'A' }, { questionId: 'q2', answerText: 'B' }], homeworkId: 'h1' }
    const fp = submissionFingerprint(base as any)
    expect(fp).toBe(submissionFingerprint(same as any))
    expect(fp).not.toBe(submissionFingerprint({ ...base, contentText: '说明' } as any))
    // 空白提交说明不会进入 payload（validate 已裁剪），与缺省 contentText 视为同一请求
    expect(fp).toBe(submissionFingerprint({ ...base, contentText: '' } as any))
    expect(fp).not.toBe(submissionFingerprint({ ...base, answers: [{ questionId: 'q1', answerText: 'A ' }, { questionId: 'q2', answerText: 'B' }] } as any))
    expect(fp).not.toBe(submissionFingerprint({ ...base, answers: [...base.answers].reverse() } as any))
    expect(fp).not.toBe(submissionFingerprint({ ...base, homeworkId: 'h2' } as any))
  })
})

describe('回执撤回 helpers', () => {
  it('isReceiptWithdrawable：仅 withdrawable===true 且未批改时可撤回', () => {
    expect(isReceiptWithdrawable({ withdrawable: true, graded: false })).toBe(true)
    expect(isReceiptWithdrawable({ withdrawable: true })).toBe(true)
    expect(isReceiptWithdrawable({ withdrawable: true, graded: true })).toBe(false)
    expect(isReceiptWithdrawable({ withdrawable: false, graded: false })).toBe(false)
    expect(isReceiptWithdrawable({ withdrawable: 'true' })).toBe(false)
    expect(isReceiptWithdrawable(null)).toBe(false)
    expect(isReceiptWithdrawable(undefined)).toBe(false)
    expect(isReceiptWithdrawable({})).toBe(false)
  })

  it('withdrawDisabledReason：可撤回为空串，已批改 / 已截止 / 未知状态各有原因', () => {
    expect(withdrawDisabledReason({ withdrawable: true, graded: false })).toBe('')
    expect(withdrawDisabledReason({ withdrawable: false, graded: true })).toBe('老师已完成批改，不能撤回提交。')
    expect(withdrawDisabledReason({ withdrawable: true, graded: true })).toBe('老师已完成批改，不能撤回提交。')
    expect(withdrawDisabledReason({ withdrawable: false, graded: false })).toBe('作业已截止或当前状态不可撤回，不能撤回提交。')
    expect(withdrawDisabledReason({})).toBe('当前状态不可撤回，请刷新后重试。')
    expect(withdrawDisabledReason(null)).toBe('当前状态不可撤回，请刷新后重试。')
  })
})

describe('homeworkErrorMessage', () => {
  it('ApiException 优先返回中文 message（即使带状态码）', () => {
    const e1 = new ApiException('MPE-03-409', '该提交已批改，不能撤回。', 't-1', '提交状态已变化', undefined, 409)
    expect(homeworkErrorMessage(e1)).toBe('该提交已批改，不能撤回。')
    const e2 = new ApiException('MPE-03-001', '文件/图片上传尚未接入', '', '文件/图片上传尚未接入')
    expect(homeworkErrorMessage(e2)).toBe('文件/图片上传尚未接入')
  })

  it('无中文 message 时按 status 映射', () => {
    const mk = function (status: number, code = '') {
      return new ApiException(code || 'MPE-00-000', 'http ' + status, '', '通用中文提示', undefined, status)
    }
    expect(homeworkErrorMessage(mk(405))).toBe('当前服务不支持这个操作（405），请刷新页面后重试。')
    expect(homeworkErrorMessage(mk(409))).toBe('提交状态已变化或操作发生冲突（409），请刷新页面后重试。')
    expect(homeworkErrorMessage(mk(422))).toBe('作业状态或提交内容不符合要求（422），请检查后重试。')
    expect(homeworkErrorMessage(mk(404))).toBe('没有找到这份作业或提交记录（404），请返回作业列表刷新后重试。')
    expect(homeworkErrorMessage(mk(429))).toBe('操作太频繁，请稍后再试。')
    expect(homeworkErrorMessage(mk(401))).toBe('登录已过期或没有权限，请重新登录后再试。')
    expect(homeworkErrorMessage(mk(403))).toBe('登录已过期或没有权限，请重新登录后再试。')
    expect(homeworkErrorMessage(mk(400))).toBe('提交内容未通过校验，请检查后重试。')
    expect(homeworkErrorMessage(mk(500))).toBe('网络或服务暂时不可用，请稍后重试。')
  })

  it('无 status 时按业务码映射（含 mock 场景与 409/422/404/429/401/403/400）', () => {
    expect(homeworkErrorMessage(new ApiException('MPE-03-409', 'conflict', ''))).toBe('提交状态已变化或操作发生冲突（409），请刷新页面后重试。')
    expect(homeworkErrorMessage(new ApiException('MPE-03-410', 'conflict', ''))).toBe('提交状态已变化或操作发生冲突（409），请刷新页面后重试。')
    expect(homeworkErrorMessage(new ApiException('MPE-03-001', 'bad', ''))).toBe('作业状态或提交内容不符合要求（422），请检查后重试。')
    expect(homeworkErrorMessage(new ApiException('MPE-03-404', 'missing', ''))).toBe('没有找到这份作业或提交记录（404），请返回作业列表刷新后重试。')
    expect(homeworkErrorMessage(new ApiException('MPE-05-404', 'missing', ''))).toBe('没有找到这份作业或提交记录（404），请返回作业列表刷新后重试。')
    expect(homeworkErrorMessage(new ApiException('MPE-03-002', 'quota', ''))).toBe('操作太频繁，请稍后再试。')
    expect(homeworkErrorMessage(new ApiException('MPE-02-001', 'forbidden', ''))).toBe('登录已过期或没有权限，请重新登录后再试。')
    expect(homeworkErrorMessage(new ApiException('MPE-02-002', 'unauthorized', ''))).toBe('登录已过期或没有权限，请重新登录后再试。')
    expect(homeworkErrorMessage(new ApiException('MPE-01-001', 'bad', ''))).toBe('提交内容未通过校验，请检查后重试。')
    expect(homeworkErrorMessage(new ApiException('MPE-01-002', 'bad', ''))).toBe('提交内容未通过校验，请检查后重试。')
    expect(homeworkErrorMessage(new ApiException('MPE-05-002', 'timeout', ''))).toBe('网络或服务暂时不可用，请稍后重试。')
    expect(homeworkErrorMessage(new ApiException('MPE-04-001', 'network error', ''))).toBe('网络或服务暂时不可用，请稍后重试。')
  })

  it('普通对象 / Error / 空值：中文 message 优先，网络错误可识别，默认走 fallback', () => {
    expect(homeworkErrorMessage({ status: 409, message: '操作冲突' })).toBe('操作冲突')
    expect(homeworkErrorMessage({ status: 409, message: 'conflict' })).toBe('提交状态已变化或操作发生冲突（409），请刷新页面后重试。')
    expect(homeworkErrorMessage({ code: 'MPE-03-404', message: 'not found' })).toBe('没有找到这份作业或提交记录（404），请返回作业列表刷新后重试。')
    expect(homeworkErrorMessage({ code: 'MPE-03-001', message: 'bad' })).toBe('作业状态或提交内容不符合要求（422），请检查后重试。')
    expect(homeworkErrorMessage(new Error('Failed to fetch'))).toBe('网络或服务暂时不可用，请稍后重试。')
    expect(homeworkErrorMessage(new Error('Request timeout after 15000ms'))).toBe('网络或服务暂时不可用，请稍后重试。')
    expect(homeworkErrorMessage(null)).toBe('作业操作没能完成，请稍后重试。')
    expect(homeworkErrorMessage(undefined, '自定义兜底')).toBe('自定义兜底')
    expect(homeworkErrorMessage(new ApiException('MPE-00-000', 'unknown', ''), '自定义兜底')).toBe('自定义兜底')
  })
})

/* ============================ mock registry ============================ */

describe('mock GET /v1/bff/student/homework 契约形状', () => {
  it('返回 todo/submitted/graded/receipts/results/stats/subjects/sorts/submitFlow/exam，且无旧 upload 字段', async () => {
    const data = await getHomework()
    expect(data.submissionAvailable).toBe(true)
    expect(typeof data.message).toBe('string')
    expect(data.message.length).toBeGreaterThan(0)
    expect(data.stats.map(function (s: any) { return [s.label, s.value, s.unit, s.icon] })).toEqual([
      ['待完成', '4', '份', 'clipboard'],
      ['已提交', '3', '份', 'send'],
      ['已批改', '3', '份', 'check-circle'],
      ['即将截止', '1', '份', 'clock']
    ])
    expect(data.subjects[0]).toEqual({ key: 'all', label: '全部科目' })
    expect(data.sorts.map(function (s: any) { return s.key })).toEqual(['newest', 'deadline'])
    expect(data.exam).toEqual({ tags: [], title: '在线考试尚未接入', start: '—', duration: 0, total: 0 })
    expect(data.submitFlow).toEqual({
      supported: true,
      scope: { maxAnswers: 200, maxTextLength: 10000, modes: ['逐题在线作答'] },
      result: null
    })
    // 旧上传 / 页码 / 回执字段不再存在
    expect('total' in data).toBe(false)
    expect('steps' in data.submitFlow).toBe(false)
    expect('receipt' in data.submitFlow).toBe(false)
    expect('result' in data.submitFlow && data.submitFlow.result === null).toBe(true)
    expect('maxPages' in data.submitFlow.scope).toBe(false)
    for (const item of data.todo) {
      expect('pages' in item).toBe(false)
      expect(item.questions.length).toBeGreaterThan(0)
    }
    for (const item of data.submitted) {
      expect('pages' in item).toBe(false)
      expect('mode' in item).toBe(false)
      expect(item.questions.length).toBeGreaterThan(0)
    }
    for (const item of data.submitted) expect(data.receipts[item.id]).toBeTruthy()
    for (const item of data.graded) {
      expect(data.receipts[item.id]).toBeTruthy()
      expect(data.results[item.id]).toBeTruthy()
    }
  })

  it('todo 题目只含题面字段（不含参考答案），发布 / 截止日期保留相对今天格式', async () => {
    const data = await getHomework()
    expect(data.todo.map(function (h: any) { return h.id })).toEqual(['h1', 'h2', 'h3', 'h4'])
    const h1 = data.todo[0]
    expect(h1.title).toBe('有理数的乘法课后练习')
    expect(h1.subjectKey).toBe('math')
    expect(h1.deadline).toBe('今天 23:59')
    expect(data.todo[1].deadline).toBe('明天 12:00')
    expect(h1.publish).toMatch(/^\d{2}-\d{2}$/)
    expect(data.todo[2].deadline).toMatch(/^\d{2}-\d{2}$/)
    expect(data.todo[2].countdown).toBeGreaterThan(0)
    expect(h1.urgent).toBe(true)
    for (const h of data.todo) {
      for (const q of h.questions) {
        expect(Object.keys(q).sort()).toEqual(['id', 'no', 'order', 'questionId', 'score', 'stem', 'type'])
        expect(q.id).toBe(q.questionId)
        expect(typeof q.stem).toBe('string')
        expect(q.stem.length).toBeGreaterThan(0)
        expect(typeof q.score).toBe('number')
        expect('answer' in q).toBe(false)
        expect('referenceAnswer' in q).toBe(false)
      }
    }
  })

  it('submitted / graded 内嵌题目、回执与结果；回执不依赖 files / teacherNote，结果不伪造 rank / gradedAt', async () => {
    const data = await getHomework()
    expect(data.submitted).toHaveLength(3)
    expect(data.graded).toHaveLength(3)
    expect(data.submitted.map(function (s: any) { return s.id })).toEqual(['s1', 's2', 's3'])
    const s1 = data.submitted[0]
    expect(s1.tag).toEqual({ text: '待批改', tone: 'info' })
    expect(s1.sub).toMatch(/^提交于 \d{4}-\d{2}-\d{2} \d{2}:\d{2} · 等待批改$/)
    expect(s1.questions).toHaveLength(3)

    const r1 = data.receipts.s1
    expect(r1.no).toBe('SUB-1001')
    expect(r1.at).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/)
    expect(r1.pages).toEqual({ picked: 3, total: 3 })
    expect(r1.pageUnit).toBe('题')
    expect(r1.mode).toBe('逐题在线作答')
    expect(r1.expect).toBe('等待老师批改')
    expect(r1.studentNote).toContain('单位写完整')
    expect(r1.files).toEqual([])
    expect(r1.graded).toBe(false)
    expect(r1.withdrawable).toBe(true)
    expect('teacherNote' in r1).toBe(false)
    expect(r1.answers).toHaveLength(3)
    expect(r1.answers[0]).toEqual({
      questionId: 's1-q1', order: 1, type: '计算题', stem: '解方程：4x − 7 = 21。', maxScore: 10,
      answerText: '4x − 7 = 21，移项得 4x = 28，解得 x = 7。', score: null, correct: null, teacherComment: ''
    })
    expect(data.receipts.s3.studentNote).toBe('')

    const g1 = data.graded[0]
    expect(g1.sub).toBe('得分 95 / 100')
    expect(g1.tag).toEqual({ text: '已批改' })
    expect(g1.questions).toHaveLength(3)
    const recG1 = data.receipts.g1
    expect(recG1.graded).toBe(true)
    expect(recG1.withdrawable).toBe(false)
    expect(recG1.expect).toBe('已完成批改')
    expect(recG1.answers).toHaveLength(3)
    const res = data.results.g1
    expect(res.score).toBe(95)
    expect(res.full).toBe(100)
    expect(res.rank).toBe('—')
    expect(res.gradedAt).toBe('—')
    expect(res.answers).toHaveLength(3)
    expect(res.answers[2]).toMatchObject({ questionId: 'g1-q3', maxScore: 50, score: 45, correct: false })
    expect(res.answers[2].teacherComment).toContain('扣 5 分')
    expect(res.wrong).toHaveLength(1)
    expect(res.wrong[0]).toEqual({
      questionId: 'g1-q3',
      no: '第 3 题',
      point: '应用题',
      question: '甲、乙两车从相距 240 千米的两地同时出发相向而行，甲车每小时行 50 千米，乙车每小时行 70 千米，几小时后两车相遇？',
      yourAnswer: '设 x 小时后相遇，(50 + 70)x = 240，解得 x = 2.4，所以 2.4 小时后相遇。',
      advice: '等量关系正确，最后一步计算马虎，扣 5 分。'
    })
    expect('rank' in g1).toBe(false)
    expect('level' in g1).toBe(false)
  })

  it('旧别名 /v1/student/homework 指向同一 resolver', async () => {
    const viaBff = await apiGet<any>('/v1/bff/student/homework')
    const viaLegacy = await apiGet<any>('/v1/student/homework')
    expect(viaLegacy.data).toEqual(viaBff.data)
  })
})

describe('mock 提交 / 撤回 / 重交全流程', () => {
  it('提交成功：逐题覆盖、回执完整、状态移到已提交；重复提交 409；撤回回待完成；可重交', async () => {
    const data = await getHomework()
    const h1 = data.todo[0]
    const answers = answersFor(h1, { 'h1-q2': '  (2/3)×(9/4)=3/2  ' })
    const key = 'hw-submit-h1-1'
    const res = await apiPost<any>('/v1/bff/student/homework/submit', {
      homeworkId: 'h1', contentText: '  已全部完成  ', answers: answers
    }, key)
    const body = res.data
    expect(body.ok).toBe(true)
    expect(body.simulated).toBe(true)
    expect(body.homeworkId).toBe('h1')
    expect(body.status).toBe('SUBMITTED')
    expect(body.reviewStatus).toBe('PENDING')
    expect(body.submittedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    expect(body.submissionId).toMatch(/^\d+$/)
    expect(body.receipt.no).toBe('SUB-' + body.submissionId)
    expect(body.receipt.answers).toHaveLength(4)
    expect(body.receipt.answers.map(function (a: any) { return a.questionId })).toEqual(['h1-q1', 'h1-q2', 'h1-q3', 'h1-q4'])
    expect(body.receipt.answers[1].answerText).toBe('(2/3)×(9/4)=3/2')
    expect(body.receipt.answers[0]).toMatchObject({ order: 1, type: '计算题', stem: h1.questions[0].stem, maxScore: 5, score: null, correct: null, teacherComment: '' })
    expect(body.receipt.pages).toEqual({ picked: 4, total: 4 })
    expect(body.receipt.pageUnit).toBe('题')
    expect(body.receipt.mode).toBe('逐题在线作答')
    expect(body.receipt.expect).toBe('等待老师批改')
    expect(body.receipt.studentNote).toBe('已全部完成')
    expect(body.receipt.files).toEqual([])
    expect(body.receipt.graded).toBe(false)
    expect(body.receipt.withdrawable).toBe(true)
    expect('teacherNote' in body.receipt).toBe(false)

    const after = await getHomework()
    expect(after.todo.map(function (h: any) { return h.id })).toEqual(['h2', 'h3', 'h4'])
    expect(after.submitted[0].id).toBe('h1')
    expect(after.submitted[0].tag).toEqual({ text: '待批改', tone: 'info' })
    expect(after.submitted[0].questions).toEqual(h1.questions)
    expect(after.receipts.h1).toMatchObject({ no: body.receipt.no, studentNote: '已全部完成', withdrawable: true })
    expect(after.stats.find(function (s: any) { return s.label === '待完成' }).value).toBe('3')
    expect(after.stats.find(function (s: any) { return s.label === '已提交' }).value).toBe('4')

    // 重复提交（不同 key）→ 409 中文
    const dup = await captureError(apiPost('/v1/bff/student/homework/submit', { homeworkId: 'h1', answers: answers }, 'hw-submit-h1-2'))
    expect(dup.code).toBe('MPE-03-409')
    expect(dup.message).toContain('已经提交过')
    expect(homeworkErrorMessage(dup)).toContain('已经提交过')

    // 撤回（BFF + key）→ 回到待完成
    const wd = await apiPost<any>('/v1/bff/student/homework/withdraw', { homeworkId: 'h1' }, 'hw-withdraw-h1-1')
    expect(wd.data).toMatchObject({
      ok: true, simulated: true, homeworkId: 'h1', submissionId: body.submissionId, status: 'WITHDRAWN'
    })
    expect(wd.data.withdrawnAt).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    const afterWithdraw = await getHomework()
    expect(afterWithdraw.todo.map(function (h: any) { return h.id })).toEqual(['h1', 'h2', 'h3', 'h4'])
    expect(afterWithdraw.submitted.some(function (s: any) { return s.id === 'h1' })).toBe(false)
    expect('h1' in afterWithdraw.receipts).toBe(false)
    expect(afterWithdraw.stats.find(function (s: any) { return s.label === '待完成' }).value).toBe('4')
    expect(afterWithdraw.stats.find(function (s: any) { return s.label === '已提交' }).value).toBe('3')

    // 撤回后可重交，获得新的提交编号与回执
    const again = await apiPost<any>('/v1/bff/student/homework/submit', {
      homeworkId: 'h1', answers: answersFor(h1, { 'h1-q4': '重新提交的答案' })
    }, 'hw-submit-h1-3')
    expect(again.data.ok).toBe(true)
    expect(again.data.submissionId).not.toBe(body.submissionId)
    expect(again.data.receipt.no).toBe('SUB-' + again.data.submissionId)
    expect(again.data.receipt.studentNote).toBe('')
    expect(again.data.receipt.answers[3].answerText).toBe('重新提交的答案')
    const afterAgain = await getHomework()
    expect(afterAgain.submitted[0].id).toBe('h1')
    expect(afterAgain.todo).toHaveLength(3)
  })

  it('内置已提交可撤回并回到待完成重交（s1）；撤回后再次撤回 404；结果/统计同步', async () => {
    const data = await getHomework()
    const s1 = data.submitted.find(function (s: any) { return s.id === 's1' })
    // 未撤回前直接提交 s1 → 409
    const dup = await captureError(apiPost('/v1/bff/student/homework/submit', { homeworkId: 's1', answers: answersFor(s1) }, 'k-s1-0'))
    expect(dup.code).toBe('MPE-03-409')

    const wd = await apiPost<any>('/v1/student/homework/withdraw', { homeworkId: 's1' }, 'k-wd-s1')
    expect(wd.data).toMatchObject({ ok: true, homeworkId: 's1', submissionId: '1001', status: 'WITHDRAWN' })
    const afterWd = await getHomework()
    expect(afterWd.submitted.map(function (s: any) { return s.id })).toEqual(['s2', 's3'])
    expect(afterWd.todo.map(function (h: any) { return h.id })).toEqual(['h1', 'h2', 'h3', 'h4', 's1'])
    const s1Todo = afterWd.todo[4]
    expect(s1Todo.title).toBe('一元一次方程应用练习')
    expect(s1Todo.questions).toHaveLength(3)
    expect(s1Todo.deadline).toMatch(/^\d{2}-\d{2}$/)
    expect(afterWd.stats.find(function (s: any) { return s.label === '待完成' }).value).toBe('5')
    expect(afterWd.stats.find(function (s: any) { return s.label === '已提交' }).value).toBe('2')
    expect('s1' in afterWd.receipts).toBe(false)

    // 再撤回一次 → 404
    const wd2 = await captureError(apiPost('/v1/bff/student/homework/withdraw', { homeworkId: 's1' }, 'k-wd-s1-2'))
    expect(wd2.code).toBe('MPE-03-404')
    expect(homeworkErrorMessage(wd2)).toBe('没有找到可撤回的提交记录，可能已经撤回了。')

    // 重交 s1（走旧别名）→ 成功
    const re = await apiPost<any>('/v1/student/homework/submit', {
      homeworkId: 's1', answers: answersFor(s1, { 's1-q1': '重新写的答案' }), contentText: '重交说明'
    }, 'k-s1-re')
    expect(re.data.ok).toBe(true)
    expect(re.data.receipt.no).toMatch(/^SUB-\d+$/)
    expect(re.data.receipt.answers).toHaveLength(3)
    expect(re.data.receipt.answers[0].answerText).toBe('重新写的答案')
    expect(re.data.receipt.studentNote).toBe('重交说明')
    const afterRe = await getHomework()
    expect(afterRe.todo.map(function (h: any) { return h.id })).toEqual(['h1', 'h2', 'h3', 'h4'])
    expect(afterRe.submitted[0].id).toBe('s1')
    expect(afterRe.submitted).toHaveLength(3)
  })

  it('提交校验：files / attachmentKey / answers 结构 / 重复 / 缺题 / 多题 / 全空 / 超长 / 参数 / 未知作业（且不产生副作用）', async () => {
    const data = await getHomework()
    const h2 = data.todo[1]
    const valid = answersFor(h2)

    // 文件 / 附件上传 → 422 形状 MPE-03-001，中文含「文件/图片上传尚未接入」
    const withFiles = await captureError(apiPost('/v1/bff/student/homework/submit', {
      homeworkId: 'h2', answers: valid, files: [{ name: 'paper.pdf', size: 100, type: 'application/pdf' }]
    }, 'v1'))
    expect(withFiles.code).toBe('MPE-03-001')
    expect(withFiles.message).toContain('文件/图片上传尚未接入')
    expect(homeworkErrorMessage(withFiles)).toContain('文件/图片上传尚未接入')
    const withAttach = await captureError(apiPost('/v1/bff/student/homework/submit', {
      homeworkId: 'h2', answers: valid, attachmentKey: 'external/paper.pdf'
    }, 'v2'))
    expect(withAttach.code).toBe('MPE-03-001')
    expect(withAttach.message).toContain('文件/图片上传尚未接入')

    // 空 files / 空白 attachmentKey 不算上传：可以正常进入校验（这里缺答案→全空）
    const emptyFiles = await captureError(apiPost('/v1/bff/student/homework/submit', {
      homeworkId: 'h2', answers: valid.map(function (a: any) { return { questionId: a.questionId, answerText: '' } }),
      files: [], attachmentKey: '   '
    }, 'v3'))
    expect(emptyFiles.code).toBe('MPE-01-001')
    expect(emptyFiles.message).toBe('请填写作答内容。')

    // answers 缺失 / 空数组 / 非数组 / 超 200 项 → MPE-01-001 含 answers
    for (const bad of [undefined, null, [], 'x', {}, Array.from({ length: 201 }, function (_, i) { return { questionId: 'q' + i, answerText: 'x' } })]) {
      const err = await captureError(apiPost('/v1/bff/student/homework/submit', { homeworkId: 'h2', answers: bad }, 'va'))
      expect(err.code).toBe('MPE-01-001')
      expect(err.message).toContain('answers')
    }
    // 非对象答案
    const nonObj = await captureError(apiPost('/v1/bff/student/homework/submit', { homeworkId: 'h2', answers: ['x'] }, 'vb'))
    expect(nonObj.code).toBe('MPE-01-001')
    expect(nonObj.message).toContain('answers')
    // 缺少有效 questionId
    const noQid = await captureError(apiPost('/v1/bff/student/homework/submit', { homeworkId: 'h2', answers: [{ questionId: ' ', answerText: 'x' }] }, 'vc'))
    expect(noQid.code).toBe('MPE-01-001')
    expect(noQid.message).toContain('questionId')
    // 非文本 answerText
    const badText = await captureError(apiPost('/v1/bff/student/homework/submit', { homeworkId: 'h2', answers: [{ questionId: 'h2-q1', answerText: 5 }] }, 'vd'))
    expect(badText.code).toBe('MPE-01-001')
    expect(badText.message).toContain('answerText')
    // 单题超长
    const longAns = await captureError(apiPost('/v1/bff/student/homework/submit', {
      homeworkId: 'h2', answers: answersFor(h2, { 'h2-q1': '答'.repeat(10001) })
    }, 've'))
    expect(longAns.code).toBe('MPE-01-001')
    expect(longAns.message).toContain('answerText')
    // contentText 超长
    const longNote = await captureError(apiPost('/v1/bff/student/homework/submit', {
      homeworkId: 'h2', answers: valid, contentText: '说'.repeat(10001)
    }, 'vf'))
    expect(longNote.code).toBe('MPE-01-001')
    expect(longNote.message).toContain('contentText')
    // 重复题目 → MPE-03-001 含「同一道题不能重复作答」
    const dupAns = await captureError(apiPost('/v1/bff/student/homework/submit', {
      homeworkId: 'h2', answers: [...valid, { questionId: 'h2-q1', answerText: '另一个答案' }]
    }, 'vg'))
    expect(dupAns.code).toBe('MPE-03-001')
    expect(dupAns.message).toContain('同一道题不能重复作答')
    // 缺题 → MPE-03-001 含「全部题目逐题作答」
    const missing = await captureError(apiPost('/v1/bff/student/homework/submit', {
      homeworkId: 'h2', answers: valid.slice(0, 1)
    }, 'vh'))
    expect(missing.code).toBe('MPE-03-001')
    expect(missing.message).toContain('全部题目逐题作答')
    // 多出不属于该作业的题目
    const extra = await captureError(apiPost('/v1/bff/student/homework/submit', {
      homeworkId: 'h2', answers: [...valid, { questionId: 'h1-q1', answerText: 'x' }]
    }, 'vi'))
    expect(extra.code).toBe('MPE-03-001')
    expect(extra.message).toContain('全部题目逐题作答')
    // 全空 → MPE-01-001 请填写作答内容
    const blank = await captureError(apiPost('/v1/bff/student/homework/submit', {
      homeworkId: 'h2', contentText: '  ', answers: valid.map(function (a: any) { return { questionId: a.questionId, answerText: '  ' } })
    }, 'vj'))
    expect(blank.code).toBe('MPE-01-001')
    expect(blank.message).toBe('请填写作答内容。')
    // 缺少 homeworkId
    const noId = await captureError(apiPost('/v1/bff/student/homework/submit', { answers: valid }, 'vk'))
    expect(noId.code).toBe('MPE-01-001')
    expect(noId.message).toContain('请选择要提交的作业')
    // 未知作业 → 404
    const unknown = await captureError(apiPost('/v1/bff/student/homework/submit', { homeworkId: 'nope', answers: valid }, 'vl'))
    expect(unknown.code).toBe('MPE-03-404')
    expect(unknown.message).toContain('没有找到这份作业')

    // 所有失败均不产生提交记录
    const after = await getHomework()
    expect(after.todo).toHaveLength(4)
    expect(after.submitted).toHaveLength(3)
    expect(mockDbGet<any>('student.homework.submissions', {})).toEqual({})
  })

  it('已批改作业不可撤回 / 不可重复提交（409 中文）；撤回缺失 / 未知 404 / 缺参 400', async () => {
    const g1Err = await captureError(apiPost('/v1/bff/student/homework/withdraw', { homeworkId: 'g1' }, 'wg'))
    expect(g1Err.code).toBe('MPE-03-409')
    expect(g1Err.message).toContain('已批改')
    const subG = await captureError(apiPost('/v1/bff/student/homework/submit', {
      homeworkId: 'g1', answers: [{ questionId: 'g1-q1', answerText: 'x' }]
    }, 'sg'))
    expect(subG.code).toBe('MPE-03-409')
    expect(subG.message).toContain('已批改')

    const missing = await captureError(apiPost('/v1/bff/student/homework/withdraw', {}, 'w0'))
    expect(missing.code).toBe('MPE-01-001')
    expect(missing.message).toContain('缺少要撤回的作业编号')
    const unknown = await captureError(apiPost('/v1/bff/student/homework/withdraw', { homeworkId: 'nope' }, 'w1'))
    expect(unknown.code).toBe('MPE-03-404')
    expect(unknown.message).toContain('没有找到可撤回的提交记录')
    // 待完成未提交的作业没有可撤回记录 → 404
    const notSubmitted = await captureError(apiPost('/v1/bff/student/homework/withdraw', { homeworkId: 'h1' }, 'w2'))
    expect(notSubmitted.code).toBe('MPE-03-404')
    expect(homeworkErrorMessage(notSubmitted)).toBe('没有找到可撤回的提交记录，可能已经撤回了。')
  })

  it('提交状态持久化到 mockDb；重新注册 resolver 后仍能恢复，清空 mockDb 后回到初始数据', async () => {
    const data = await getHomework()
    const h3 = data.todo[2]
    const res = await apiPost<any>('/v1/bff/student/homework/submit', {
      homeworkId: 'h3', answers: answersFor(h3)
    }, 'persist-1')
    expect(res.data.ok).toBe(true)
    const stored = mockDbGet<any>('student.homework.submissions', {})
    expect(stored.h3).toBeTruthy()
    expect(stored.h3.withdrawn).toBe(false)
    expect(stored.h3.receiptNo).toBe('SUB-' + res.data.submissionId)
    expect(stored.h3.answers).toHaveLength(4)

    resetClientForTests()
    setupStudentApi()
    const restored = await getHomework()
    expect(restored.todo.map(function (h: any) { return h.id })).toEqual(['h1', 'h2', 'h4'])
    expect(restored.receipts.h3.no).toBe('SUB-' + res.data.submissionId)

    resetMockDb()
    setupStudentApi()
    const fresh = await getHomework()
    expect(fresh.todo).toHaveLength(4)
    expect(fresh.submitted).toHaveLength(3)
  })

  it('旧版上传式 mock 提交记录（无 answers/submissionId）被忽略，不误显示为已提交或生成空回执', async () => {
    mockDbSet('student.homework.submissions', {
      h1: {
        homeworkId: 'h1', title: '有理数的乘法课后练习', subject: '数学', subjectKey: 'math',
        submittedAt: new Date().toISOString(), pages: 1, totalPages: 1, mode: '整页提交（推荐）'
      }
    })
    resetClientForTests()
    setupStudentApi()
    const data = await getHomework()
    expect(data.todo.map(function (h: any) { return h.id })).toContain('h1')
    expect(data.receipts.h1).toBeUndefined()
  })
})
