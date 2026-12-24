import { ApiException } from '@/api/http'

// 学生作业逐题文字提交的共享契约工具：题目归一化、提交校验、幂等指纹、回执撤回判断与错误文案。
// 视图层（HomeworkView / HomeworkSubmitView）直接复用这里的规则，保证与后端校验一致。
export const HOMEWORK_MAX_ANSWERS = 200
export const HOMEWORK_MAX_TEXT_LENGTH = 10000

export interface HomeworkQuestion {
  id: string
  questionId: string
  no: number
  order: number
  type: string
  stem: string
  score: number | null
}

export interface HomeworkSubmitAnswer {
  questionId: string
  answerText: string
}

export interface HomeworkSubmitPayload {
  homeworkId: string
  contentText?: string
  answers: HomeworkSubmitAnswer[]
}

export interface HomeworkValidationResult {
  ok: boolean
  fieldErrors: Record<string, string>
  formError: string
  payload: HomeworkSubmitPayload | null
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

function toIdValue(v: unknown): string {
  if (typeof v === 'string') return v.trim()
  if (typeof v === 'number' && Number.isFinite(v)) return String(v)
  return ''
}

function toNumberOrNull(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v.trim())
    return Number.isFinite(n) ? n : null
  }
  return null
}

function toText(v: unknown): string {
  if (typeof v === 'string') return v
  if (typeof v === 'number' && Number.isFinite(v)) return String(v)
  return ''
}

/** 从未知输入归一化题目列表：跳过无有效编号的条目；空 / 非数组返回 []。 */
export function normalizeHomeworkQuestions(raw: unknown): HomeworkQuestion[] {
  if (!Array.isArray(raw)) return []
  const out: HomeworkQuestion[] = []
  raw.forEach(function (item, index) {
    if (!isRecord(item)) return
    let id = toIdValue(item.questionId)
    if (!id) id = toIdValue(item.id)
    if (!id) return
    const rawOrder = toNumberOrNull(item.order)
    const rawNo = toNumberOrNull(item.no)
    const fallback = out.length + 1
    const order = rawOrder !== null ? rawOrder : (rawNo !== null ? rawNo : fallback)
    const no = rawNo !== null ? rawNo : order
    out.push({
      id: id,
      questionId: id,
      no: no,
      order: order,
      type: toText(item.type),
      stem: toText(item.stem),
      score: toNumberOrNull(item.score)
    })
  })
  return out
}

function rawText(v: unknown): string {
  if (typeof v === 'string') return v
  if (v === null || v === undefined) return ''
  if (typeof v === 'number' && Number.isFinite(v)) return String(v)
  return ''
}

/** 校验逐题作答：题目完整性 + 每题答案 / 提交说明长度 + 至少一项非空，成功输出完整提交 payload。 */
export function validateHomeworkSubmission(input: {
  homeworkId: string
  questions: unknown
  answers?: Record<string, unknown> | null
  contentText?: string
  scope?: unknown
}): HomeworkValidationResult {
  const safe = input || ({} as any)
  const homeworkId = typeof safe.homeworkId === 'string' ? safe.homeworkId : String(safe.homeworkId === undefined || safe.homeworkId === null ? '' : safe.homeworkId)
  const questions = normalizeHomeworkQuestions(safe.questions)
  const scope = isRecord(safe.scope) ? safe.scope : {}
  const scopeAnswers = toNumberOrNull(scope.maxAnswers)
  const scopeText = toNumberOrNull(scope.maxTextLength)
  const maxAnswers = scopeAnswers !== null && scopeAnswers > 0
    ? Math.min(Math.floor(scopeAnswers), HOMEWORK_MAX_ANSWERS)
    : HOMEWORK_MAX_ANSWERS
  const maxTextLength = scopeText !== null && scopeText > 0
    ? Math.min(Math.floor(scopeText), HOMEWORK_MAX_TEXT_LENGTH)
    : HOMEWORK_MAX_TEXT_LENGTH

  function failForm(formError: string): HomeworkValidationResult {
    return { ok: false, fieldErrors: {}, formError: formError, payload: null }
  }

  if (!questions.length) return failForm('这份作业暂时没有可作答的题目，请返回作业列表联系老师。')
  const seen = new Set<string>()
  for (const q of questions) {
    if (seen.has(q.id)) return failForm('题目数据异常（题目重复），请刷新页面后重试。')
    seen.add(q.id)
  }
  if (questions.length > maxAnswers) {
    return failForm('这份作业共有 ' + questions.length + ' 道题，超过单次提交最多 ' + maxAnswers + ' 题的上限，请返回作业列表联系老师。')
  }

  const rawAnswers = isRecord(safe.answers) ? safe.answers : {}
  const answers: Record<string, string> = {}
  const fieldErrors: Record<string, string> = {}
  let hasText = false
  for (const q of questions) {
    const text = rawText(rawAnswers[q.id]).trim()
    answers[q.id] = text
    if (text) hasText = true
    if (text.length > maxTextLength) {
      fieldErrors[q.id] = '答案最多 ' + maxTextLength + ' 字，请精简后再作答。'
    }
  }
  const contentText = rawText(safe.contentText).trim()
  if (contentText) hasText = true
  if (contentText.length > maxTextLength) {
    fieldErrors.contentText = '提交说明最多 ' + maxTextLength + ' 字，请精简后再填写。'
  }
  if (Object.keys(fieldErrors).length) {
    return { ok: false, fieldErrors: fieldErrors, formError: '', payload: null }
  }
  if (!hasText) return failForm('请至少填写一题的答案或提交说明。')

  const payload: HomeworkSubmitPayload = {
    homeworkId: homeworkId,
    answers: questions.map(function (q) { return { questionId: q.id, answerText: answers[q.id] || '' } })
  }
  if (contentText) payload.contentText = contentText
  return { ok: true, fieldErrors: {}, formError: '', payload: payload }
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    try { const s = JSON.stringify(value); return s === undefined ? 'null' : s } catch (e) { return 'null' }
  }
  if (Array.isArray(value)) {
    return '[' + value.map(function (item) { return stableStringify(item) }).join(',') + ']'
  }
  const obj = value as Record<string, unknown>
  const keys = Object.keys(obj).filter(function (k) { return obj[k] !== undefined }).sort()
  return '{' + keys.map(function (k) { return JSON.stringify(k) + ':' + stableStringify(obj[k]) }).join(',') + '}'
}

/** 稳定序列化 payload（键排序），用于判断失败重试是否仍是同一请求并复用幂等键。 */
export function submissionFingerprint(payload: HomeworkSubmitPayload): string {
  const safe: Record<string, unknown> = {
    homeworkId: payload && typeof payload.homeworkId === 'string' ? payload.homeworkId : '',
    answers: payload && Array.isArray(payload.answers)
      ? payload.answers.map(function (a) { return { questionId: String(a && a.questionId !== undefined ? a.questionId : ''), answerText: typeof (a && a.answerText) === 'string' ? a.answerText : '' } })
      : []
  }
  if (payload && typeof payload.contentText === 'string' && payload.contentText !== '') safe.contentText = payload.contentText
  return stableStringify(safe)
}

/** 只有未批改且当前状态允许撤回的回执才可撤回。 */
export function isReceiptWithdrawable(receipt: unknown): boolean {
  return isRecord(receipt) && receipt.withdrawable === true && receipt.graded !== true
}

/** 不可撤回时的原因文案；可撤回返回空字符串。 */
export function withdrawDisabledReason(receipt: unknown): string {
  if (isReceiptWithdrawable(receipt)) return ''
  if (isRecord(receipt)) {
    if (receipt.graded === true) return '老师已完成批改，不能撤回提交。'
    if (receipt.withdrawable === false) return '作业已截止或当前状态不可撤回，不能撤回提交。'
  }
  return '当前状态不可撤回，请刷新后重试。'
}

function hasChinese(text: string): boolean {
  return /[\u4e00-\u9fff]/.test(text)
}

/** 统一把接口 / 网络错误转成用户可读中文：优先中文 message，其次按 status / 业务码映射。 */
export function homeworkErrorMessage(error: unknown, fallback?: string): string {
  const def = fallback || '作业操作没能完成，请稍后重试。'
  const NETWORK = '网络或服务暂时不可用，请稍后重试。'
  let message = ''
  let code = ''
  let status = 0
  if (error instanceof ApiException) {
    message = error.message || ''
    code = error.code || ''
    status = typeof error.status === 'number' ? error.status : 0
  } else if (isRecord(error)) {
    message = typeof error.message === 'string' ? error.message : ''
    code = typeof (error as any).code === 'string' ? (error as any).code : ''
    const rawStatus = (error as any).status
    status = typeof rawStatus === 'number' && Number.isFinite(rawStatus) ? rawStatus : 0
  } else if (typeof error === 'string') {
    message = error
  }
  if (message && hasChinese(message)) return message.trim()
  if (status === 405) return '当前服务不支持这个操作（405），请刷新页面后重试。'
  if (status === 409 || code === 'MPE-03-409' || code === 'MPE-03-410') return '提交状态已变化或操作发生冲突（409），请刷新页面后重试。'
  if (status === 422 || code === 'MPE-03-001') return '作业状态或提交内容不符合要求（422），请检查后重试。'
  if (status === 404 || code === 'MPE-03-404' || code === 'MPE-05-404') return '没有找到这份作业或提交记录（404），请返回作业列表刷新后重试。'
  if (status === 429 || code === 'MPE-03-002') return '操作太频繁，请稍后再试。'
  if (status === 401 || status === 403 || code === 'MPE-02-001' || code === 'MPE-02-002') return '登录已过期或没有权限，请重新登录后再试。'
  if (status === 400 || code === 'MPE-01-001' || code === 'MPE-01-002') return '提交内容未通过校验，请检查后重试。'
  if (code === 'MPE-05-002' || code === 'MPE-04-001' || code === 'MPE-05-001' || code === 'MPE-04-002'
    || status === 408 || status >= 500) {
    return NETWORK
  }
  if (error instanceof Error && /abort|timeout|network|fetch/i.test(String(error.message || '') + ' ' + String(error.name || ''))) {
    return NETWORK
  }
  return def
}
