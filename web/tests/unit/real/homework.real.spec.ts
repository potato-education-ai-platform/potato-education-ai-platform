import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { apiGet, apiPost, resetClientForTests, ApiException } from '@/api/client'
import { buildApiUrl } from '@/api/http'
import {
  validateHomeworkSubmission, submissionFingerprint, homeworkErrorMessage
} from '@/utils/homework'

// 正式/真实模式（__USE_MOCK__=false、__FAULT_INJECTION__=false）：只读本机 fetch 桩，不访问网络。
// 验证学生作业 BFF 路径、Idempotency-Key 头、请求体契约与 ApiException.status / 错误文案映射。
function jsonResponse(status: number, body: unknown, headers?: Record<string, string>) {
  const text = typeof body === 'string' ? body : JSON.stringify(body)
  const hdrs = new Map(Object.entries({ 'content-type': 'application/json', ...(headers || {}) }).map(function (kv) { return [kv[0].toLowerCase(), kv[1]] }))
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: function (name: string) { return hdrs.get(String(name).toLowerCase()) ?? null } },
    text: async function () { return text },
    json: async function () { return JSON.parse(text) }
  }
}

const sampleHomework = {
  submissionAvailable: true,
  message: '作业列表、回执与批改结果读取自已发布作业。',
  stats: [{ label: '待完成', value: '1', unit: '份', icon: 'clipboard' }],
  subjects: [{ key: 'all', label: '全部科目' }, { key: 'math', label: '数学' }],
  sorts: [{ key: 'newest', label: '最近发布' }, { key: 'deadline', label: '截止时间' }],
  todo: [{
    id: '11', title: '有理数练习', subject: '数学', subjectKey: 'math', publish: '12-22 10:00', deadline: '12-23 23:59',
    countdown: 3600, urgent: true,
    questions: [
      { id: '101', questionId: '101', no: 1, order: 1, type: '计算题', stem: '1 + 1 = ?', score: 5 },
      { id: '102', questionId: '102', no: 2, order: 2, type: '解答题', stem: '写出过程', score: 10 }
    ]
  }],
  submitted: [], graded: [], receipts: {}, results: {},
  exam: { tags: [], title: '在线考试尚未接入', start: '—', duration: 0, total: 0 },
  submitFlow: { supported: true, scope: { maxAnswers: 200, maxTextLength: 10000, modes: ['逐题在线作答'] }, result: null }
}

const submitOk = {
  ok: true, homeworkId: '11', submissionId: '9001', status: 'SUBMITTED', reviewStatus: 'PENDING',
  submittedAt: '2026-12-23T11:30:00Z',
  receipt: {
    no: 'SUB-9001', at: '2026-12-23 19:30', pages: { picked: 2, total: 2 }, pageUnit: '题',
    mode: '逐题在线作答', expect: '等待老师批改', studentNote: '说明', files: [],
    answers: [
      { questionId: '101', order: 1, type: '计算题', stem: '1 + 1 = ?', maxScore: 5, answerText: '2', score: null, correct: null, teacherComment: '' },
      { questionId: '102', order: 2, type: '解答题', stem: '写出过程', maxScore: 10, answerText: '', score: null, correct: null, teacherComment: '' }
    ],
    graded: false, withdrawable: true
  }
}

const withdrawOk = { ok: true, homeworkId: '11', submissionId: '9001', status: 'WITHDRAWN', withdrawnAt: '2026-12-23T11:35:00Z' }

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  resetClientForTests()
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function lastCall() {
  const [url, init] = fetchMock.mock.calls[fetchMock.mock.calls.length - 1] as any[]
  return { url: String(url), init: (init || {}) as RequestInit, headers: ((init && init.headers) || {}) as Record<string, string> }
}
function callAt(index: number) {
  const [url, init] = fetchMock.mock.calls[index] as any[]
  return { url: String(url), init: (init || {}) as RequestInit, headers: ((init && init.headers) || {}) as Record<string, string> }
}
function parsedBody(call: { init: RequestInit }) {
  return JSON.parse(String(call.init.body || '{}'))
}
async function captureError(p: Promise<unknown>): Promise<any> {
  let caught: any = null
  try { await p } catch (e) { caught = e }
  expect(caught).toBeInstanceOf(ApiException)
  return caught
}

function buildPayload(overrides?: { contentText?: string; answers?: Record<string, string> }) {
  const res = validateHomeworkSubmission({
    homeworkId: '11',
    questions: sampleHomework.todo[0].questions,
    answers: overrides && overrides.answers !== undefined ? overrides.answers : { 101: '2', 102: '  ' },
    contentText: overrides && overrides.contentText !== undefined ? overrides.contentText : '说明',
    scope: sampleHomework.submitFlow.scope
  })
  expect(res.ok).toBe(true)
  return res.payload as any
}

describe('真实模式 URL 与请求体契约', () => {
  it('GET /v1/bff/student/homework：请求 /api/v1/bff/student/homework，credentials include，数据透传', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { code: 'MPE-00-000', message: 'ok', traceId: 't-1', data: sampleHomework }))
    const res = await apiGet<any>('/v1/bff/student/homework')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const call = lastCall()
    expect(call.url).toBe('/api/v1/bff/student/homework')
    expect(call.url).toBe(buildApiUrl('/v1/bff/student/homework'))
    expect(call.init.method).toBe('GET')
    expect(call.init.credentials).toBe('include')
    expect(call.headers['Accept']).toBe('application/json')
    expect(call.init.body).toBeUndefined()
    expect(res.data).toEqual(sampleHomework)
    expect(res.traceId).toBe('t-1')
  })

  it('POST /v1/bff/student/homework/submit：路径、Idempotency-Key、Content-Type 与 { homeworkId, contentText?, answers }', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { code: 'MPE-00-000', message: 'ok', traceId: 't-2', data: submitOk }))
    const payload = buildPayload()
    expect(payload).toEqual({
      homeworkId: '11',
      contentText: '说明',
      answers: [
        { questionId: '101', answerText: '2' },
        { questionId: '102', answerText: '' }
      ]
    })
    const fingerprint = submissionFingerprint(payload)
    expect(typeof fingerprint).toBe('string')
    const res = await apiPost<any>('/v1/bff/student/homework/submit', payload, { idempotencyKey: 'hw-submit-k1' })
    const call = lastCall()
    expect(call.url).toBe('/api/v1/bff/student/homework/submit')
    expect(call.init.method).toBe('POST')
    expect(call.init.credentials).toBe('include')
    expect(call.headers['Content-Type']).toBe('application/json')
    expect(call.headers['Idempotency-Key']).toBe('hw-submit-k1')
    const body = parsedBody(call)
    expect(body).toEqual({
      homeworkId: '11',
      contentText: '说明',
      answers: [
        { questionId: '101', answerText: '2' },
        { questionId: '102', answerText: '' }
      ]
    })
    expect(Object.keys(body).sort()).toEqual(['answers', 'contentText', 'homeworkId'])
    // 不发送旧上传字段
    expect('files' in body).toBe(false)
    expect('pages' in body).toBe(false)
    expect('mode' in body).toBe(false)
    expect('attachmentKey' in body).toBe(false)
    expect(res.data).toEqual(submitOk)
  })

  it('无提交说明时不发送 contentText；未显式传幂等键时自动带 Idempotency-Key', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { code: 'MPE-00-000', message: 'ok', traceId: 't-3', data: submitOk }))
    const payload = buildPayload({ contentText: '   ' })
    expect('contentText' in payload).toBe(false)
    await apiPost<any>('/v1/bff/student/homework/submit', payload)
    const call = lastCall()
    const body = parsedBody(call)
    expect(Object.keys(body).sort()).toEqual(['answers', 'homeworkId'])
    expect(typeof call.headers['Idempotency-Key']).toBe('string')
    expect(String(call.headers['Idempotency-Key']).length).toBeGreaterThan(6)
  })

  it('POST /v1/bff/student/homework/withdraw：路径、幂等键与 { homeworkId }', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { code: 'MPE-00-000', message: 'ok', traceId: 't-4', data: withdrawOk }))
    const res = await apiPost<any>('/v1/bff/student/homework/withdraw', { homeworkId: '11' }, { idempotencyKey: 'hw-withdraw-k1' })
    const call = lastCall()
    expect(call.url).toBe('/api/v1/bff/student/homework/withdraw')
    expect(call.init.method).toBe('POST')
    expect(call.headers['Idempotency-Key']).toBe('hw-withdraw-k1')
    expect(parsedBody(call)).toEqual({ homeworkId: '11' })
    expect(res.data).toEqual(withdrawOk)
  })

  it('同一 payload 失败重试复用同一 Idempotency-Key；内容变化后换新 key', async () => {
    fetchMock.mockImplementation(async () => jsonResponse(409, { code: 'MPE-03-409', message: '提交状态已变化' }))
    const payload = buildPayload()
    const fp1 = submissionFingerprint(payload)
    const key1 = 'hw-submit-retry-1'
    const e1 = await captureError(apiPost('/v1/bff/student/homework/submit', payload, { idempotencyKey: key1 }))
    expect(e1.code).toBe('MPE-03-409')
    expect(e1.status).toBe(409)
    // 重试：same payload / same key
    const e2 = await captureError(apiPost('/v1/bff/student/homework/submit', payload, { idempotencyKey: key1 }))
    expect(e2.code).toBe('MPE-03-409')
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(callAt(0).headers['Idempotency-Key']).toBe(key1)
    expect(callAt(1).headers['Idempotency-Key']).toBe(key1)
    expect(parsedBody(callAt(0))).toEqual(parsedBody(callAt(1)))
    // 改了提交说明：指纹变化，换新 key
    const changed = buildPayload({ contentText: '补充说明' })
    const fp2 = submissionFingerprint(changed)
    expect(fp2).not.toBe(fp1)
    await captureError(apiPost('/v1/bff/student/homework/submit', changed, { idempotencyKey: 'hw-submit-retry-2' }))
    expect(callAt(2).headers['Idempotency-Key']).toBe('hw-submit-retry-2')
    expect(parsedBody(callAt(2))).toEqual(changed)
  })
})

describe('真实模式错误：ApiException.status 与中文 message 优先', () => {
  it('409：服务端中文 message 优先展示；无中文时映射 409 文案；status=409 可读取', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(409, { code: 'MPE-03-409', message: '该提交已批改，不能撤回' }))
    const e1 = await captureError(apiPost('/v1/bff/student/homework/withdraw', { homeworkId: '11' }, 'wd-1'))
    expect(e1.status).toBe(409)
    expect(e1.code).toBe('MPE-03-409')
    expect(e1.message).toBe('该提交已批改，不能撤回')
    expect(homeworkErrorMessage(e1)).toBe('该提交已批改，不能撤回')

    fetchMock.mockResolvedValueOnce(jsonResponse(409, { message: 'conflict' }))
    const e2 = await captureError(apiPost('/v1/bff/student/homework/withdraw', { homeworkId: '11' }, 'wd-2'))
    expect(e2.status).toBe(409)
    expect(e2.message).toBe('conflict')
    expect(homeworkErrorMessage(e2)).toBe('提交状态已变化或操作发生冲突（409），请刷新页面后重试。')

    fetchMock.mockResolvedValueOnce(jsonResponse(409, { code: 'MPE-03-410', message: 'idempotency key conflict' }))
    const e3 = await captureError(apiPost('/v1/bff/student/homework/submit', buildPayload(), 'sub-410'))
    expect(e3.status).toBe(409)
    expect(e3.code).toBe('MPE-03-410')
    expect(homeworkErrorMessage(e3)).toBe('提交状态已变化或操作发生冲突（409），请刷新页面后重试。')
  })

  it('422 / 400：中文 message 优先，否则 422 文案；校验失败取 status 与 code', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(422, { code: 'MPE-03-001', message: '作业已截止，不能提交' }))
    const e1 = await captureError(apiPost('/v1/bff/student/homework/submit', buildPayload(), 'sub-422-1'))
    expect(e1.status).toBe(422)
    expect(e1.code).toBe('MPE-03-001')
    expect(homeworkErrorMessage(e1)).toBe('作业已截止，不能提交')

    fetchMock.mockResolvedValueOnce(jsonResponse(422, { message: 'unprocessable entity' }))
    const e2 = await captureError(apiPost('/v1/bff/student/homework/submit', buildPayload(), 'sub-422-2'))
    expect(e2.status).toBe(422)
    expect(e2.message).toBe('unprocessable entity')
    expect(homeworkErrorMessage(e2)).toBe('作业状态或提交内容不符合要求（422），请检查后重试。')

    fetchMock.mockResolvedValueOnce(jsonResponse(400, { code: 'MPE-01-001', message: '请填写作答内容' }))
    const e3 = await captureError(apiPost('/v1/bff/student/homework/submit', buildPayload(), 'sub-400-1'))
    expect(e3.status).toBe(400)
    expect(e3.code).toBe('MPE-01-001')
    expect(homeworkErrorMessage(e3)).toBe('请填写作答内容')

    fetchMock.mockResolvedValueOnce(jsonResponse(400, { message: 'bad request' }))
    const e4 = await captureError(apiPost('/v1/bff/student/homework/submit', buildPayload(), 'sub-400-2'))
    expect(e4.status).toBe(400)
    expect(homeworkErrorMessage(e4)).toBe('提交内容未通过校验，请检查后重试。')
  })

  it('405：status=405 映射专用文案', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(405, { message: 'method not allowed' }))
    const e = await captureError(apiPost('/v1/bff/student/homework/withdraw', { homeworkId: '11' }, 'wd-405'))
    expect(e.status).toBe(405)
    expect(homeworkErrorMessage(e)).toBe('当前服务不支持这个操作（405），请刷新页面后重试。')
  })

  it('404：MPE-03-404 / MPE-05-404 与 status=404 映射 404 文案，中文 message 优先', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(404, { code: 'MPE-03-404', message: 'no submission found' }))
    const e1 = await captureError(apiPost('/v1/bff/student/homework/withdraw', { homeworkId: '11' }, 'wd-404-1'))
    expect(e1.status).toBe(404)
    expect(e1.code).toBe('MPE-03-404')
    expect(homeworkErrorMessage(e1)).toBe('没有找到这份作业或提交记录（404），请返回作业列表刷新后重试。')

    fetchMock.mockResolvedValueOnce(jsonResponse(404, { code: 'MPE-03-404', message: '没有找到可撤回的提交记录' }))
    const e2 = await captureError(apiPost('/v1/bff/student/homework/withdraw', { homeworkId: '11' }, 'wd-404-2'))
    expect(e2.status).toBe(404)
    expect(e2.code).toBe('MPE-03-404')
    expect(homeworkErrorMessage(e2)).toBe('没有找到可撤回的提交记录')

    fetchMock.mockResolvedValueOnce(jsonResponse(404, { code: 'MPE-05-404', message: 'not found' }))
    const e3 = await captureError(apiPost('/v1/bff/student/homework/withdraw', { homeworkId: '11' }, 'wd-404-3'))
    expect(e3.status).toBe(404)
    expect(homeworkErrorMessage(e3)).toBe('没有找到这份作业或提交记录（404），请返回作业列表刷新后重试。')
  })

  it('401 / 403 / 429 / 5xx：status 透传并按映射给出中文', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(401, { message: 'unauthorized' }))
    const e401 = await captureError(apiGet('/v1/bff/student/homework', {}, { suppressUnauthorized: true }))
    expect(e401.status).toBe(401)
    expect(e401.code).toBe('MPE-02-002')
    expect(homeworkErrorMessage(e401)).toBe('登录已过期或没有权限，请重新登录后再试。')

    fetchMock.mockResolvedValueOnce(jsonResponse(403, { code: 'MPE-02-002', message: 'forbidden' }))
    const e403 = await captureError(apiPost('/v1/bff/student/homework/submit', buildPayload(), 'sub-403'))
    expect(e403.status).toBe(403)
    expect(e403.code).toBe('MPE-02-002')
    expect(homeworkErrorMessage(e403)).toBe('登录已过期或没有权限，请重新登录后再试。')

    fetchMock.mockResolvedValueOnce(jsonResponse(429, { message: 'too many requests' }))
    const e429 = await captureError(apiPost('/v1/bff/student/homework/submit', buildPayload(), 'sub-429'))
    expect(e429.status).toBe(429)
    expect(e429.code).toBe('MPE-03-002')
    expect(homeworkErrorMessage(e429)).toBe('操作太频繁，请稍后再试。')

    fetchMock.mockResolvedValueOnce(jsonResponse(500, { message: 'internal error' }))
    const e500 = await captureError(apiPost('/v1/bff/student/homework/submit', buildPayload(), 'sub-500'))
    expect(e500.status).toBe(500)
    expect(homeworkErrorMessage(e500)).toBe('网络或服务暂时不可用，请稍后重试。')
  })

  it('网络异常：status 为空，homeworkErrorMessage 给出网络提示', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const e = await captureError(apiGet('/v1/bff/student/homework'))
    expect(e.code).toBe('MPE-04-001')
    expect(e.status).toBeUndefined()
    expect(homeworkErrorMessage(e)).toBe('网络或服务暂时不可用，请稍后重试。')
  })

  it('ApiException 构造兼容：5 参旧签名无 status；第 6 参写入 status', () => {
    const old = new ApiException('MPE-03-001', 'msg', 'trace', '用户提示', 'field')
    expect(old.code).toBe('MPE-03-001')
    expect(old.message).toBe('msg')
    expect(old.traceId).toBe('trace')
    expect(old.userMessage).toBe('用户提示')
    expect(old.field).toBe('field')
    expect(old.status).toBeUndefined()
    const withStatus = new ApiException('MPE-03-001', 'msg', 'trace', '用户提示', undefined, 422)
    expect(withStatus.status).toBe(422)
    expect(withStatus.field).toBeUndefined()
    expect(withStatus instanceof Error).toBe(true)
    expect(withStatus instanceof ApiException).toBe(true)
  })
})
