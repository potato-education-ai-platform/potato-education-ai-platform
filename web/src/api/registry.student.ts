import { register, ERR, ApiException } from './client'
import { mockDbGet, mockDbSet } from './mockDb'
import { studentMessages } from '@/data/extra'
import { studentData, studentCourseDetails } from '@/data/student'
import { isoDate } from '@/utils/date'
import { normalizeHomeworkQuestions, HOMEWORK_MAX_ANSWERS, HOMEWORK_MAX_TEXT_LENGTH } from '@/utils/homework'

// 学生端模拟接口与持久化：所有写操作落 mockDb（key 前缀 student.*），读接口合并持久化状态，刷新后仍可恢复。
// 演示数据只用于前端演示，真实接口约定见 docs 与 backend/README.md。
const K = {
  homework: 'student.homework.submissions',
  notes: 'student.classroom.notes',
  posts: 'student.community.posts',
  saves: 'student.community.saves',
  groups: 'student.community.groups',
  reports: 'student.community.reports',
  messages: 'student.messages.sent',
  leaves: 'student.leaves',
  profile: 'student.profile',
  unbound: 'student.unbound'
} as const

function paramError(detail: string): never {
  throw new ApiException(ERR.PARAM, detail, '', detail)
}
function businessError(detail: string): never {
  throw new ApiException(ERR.BUSINESS, detail, '', detail)
}
function isRecord(v: unknown): v is Record<string, any> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}
function pad2(n: number): string { return (n < 10 ? '0' : '') + n }
function hhmm(d: Date): string { return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) }
function formatDateTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return isoDate(d) + ' ' + hhmm(d)
}
function relDay(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const now = new Date()
  const today = isoDate(now)
  const day = isoDate(d)
  if (day === today) return '今天'
  const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  if (day === isoDate(y)) return '昨天'
  return day.slice(5)
}
function relDayTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return relDay(iso) + ' ' + hhmm(d)
}
function relTime(iso: string): string {
  const d = new Date(iso)
  const t = d.getTime()
  if (Number.isNaN(t)) return ''
  const diff = Date.now() - t
  if (diff < 60000) return '刚刚'
  if (diff < 3600000) return Math.max(1, Math.floor(diff / 60000)) + ' 分钟前'
  if (isoDate(d) === isoDate(new Date())) return '今天 ' + hhmm(d)
  return relDayTime(iso)
}
/* ===================== 作业逐题作答 / 提交 / 撤回 ===================== */
// 持久化记录（mockDb: student.homework.submissions）：以 homeworkId 为键；
// withdrawn:true 表示已撤回（待完成 / 可重交），未撤回且存在则是当前提交。
interface StoredAnswer {
  questionId: string
  order: number
  type: string
  stem: string
  maxScore: number | null
  answerText: string
  score: number | null
  correct: boolean | null
  teacherComment: string
}
interface StoredSubmission {
  homeworkId: string
  submissionId: string
  receiptNo: string
  submittedAt: string
  studentNote: string
  answers: StoredAnswer[]
  withdrawn?: boolean
}

function readSubs(): Record<string, StoredSubmission> {
  const v = mockDbGet<unknown>(K.homework, {})
  if (!isRecord(v)) return {}
  const out: Record<string, StoredSubmission> = {}
  for (const key of Object.keys(v)) {
    const rec = v[key]
    // 只接受逐题文字提交新契约的持久化记录：旧版“拍照/上传”记录（无 answers/submissionId）直接忽略，
    // 避免升级后本地旧缓存让作业误显示为已提交或生成空回执。
    if (isRecord(rec) && typeof rec.homeworkId === 'string' && typeof rec.submissionId === 'string'
      && typeof rec.submittedAt === 'string' && Array.isArray(rec.answers)) {
      out[key] = rec as unknown as StoredSubmission
    }
  }
  return out
}

function homeworkConflict(detail: string): never {
  throw new ApiException('MPE-03-409', detail, '', detail)
}
function homeworkNotFound(detail: string): never {
  throw new ApiException('MPE-03-404', detail, '', detail)
}

function storedFromSeed(item: any): StoredSubmission {
  const submissionId = item && item.submissionId !== undefined && item.submissionId !== null ? String(item.submissionId) : ''
  const submittedAt = typeof item.submittedAt === 'string' && item.submittedAt
    ? item.submittedAt
    : (typeof item.gradedAt === 'string' ? item.gradedAt : '')
  return {
    homeworkId: String(item.id),
    submissionId: submissionId,
    receiptNo: submissionId ? 'SUB-' + submissionId : '',
    submittedAt: submittedAt,
    studentNote: typeof item.studentNote === 'string' ? item.studentNote : '',
    answers: Array.isArray(item.answers) ? item.answers : [],
    withdrawn: false
  }
}

function toTodoItem(h: any) {
  return {
    id: h.id,
    title: h.title,
    subject: h.subject,
    subjectKey: h.subjectKey,
    publish: typeof h.publish === 'string' ? h.publish : '',
    deadline: typeof h.deadline === 'string' ? h.deadline : '',
    countdown: Number.isFinite(Number(h.countdown)) ? Number(h.countdown) : 0,
    urgent: h.urgent === true,
    questions: normalizeHomeworkQuestions(h.questions)
  }
}

function buildReceipt(item: any, sub: StoredSubmission, graded: boolean, withdrawable: boolean) {
  const questions = normalizeHomeworkQuestions(item && item.questions)
  const answers = Array.isArray(sub.answers) ? sub.answers : []
  return {
    no: sub.receiptNo || ('SUB-' + sub.submissionId),
    at: formatDateTime(sub.submittedAt),
    pages: { picked: answers.length, total: questions.length },
    pageUnit: '题',
    mode: '逐题在线作答',
    expect: graded ? '已完成批改' : '等待老师批改',
    studentNote: typeof sub.studentNote === 'string' ? sub.studentNote : '',
    files: [] as any[],
    answers: answers,
    graded: graded,
    withdrawable: withdrawable,
    simulated: true
  }
}

function buildHomework() {
  const base = studentData.homework as any
  const subs = readSubs()
  const baseTodo: any[] = Array.isArray(base.todo) ? base.todo : []
  const baseSubmitted: any[] = Array.isArray(base.submitted) ? base.submitted : []
  const baseGraded: any[] = Array.isArray(base.graded) ? base.graded : []
  const todo: any[] = []
  const submittedPersisted: any[] = []
  const submittedSeed: any[] = []
  const graded: any[] = []
  const receipts: Record<string, any> = {}
  const results: Record<string, any> = {}

  // 1) 待完成：基础待完成且没有有效提交，或撤回后回到待完成
  baseTodo.forEach(function (h: any) {
    const rec = subs[h.id]
    if (rec && rec.withdrawn !== true) return
    todo.push(toTodoItem(h))
  })
  // 2) 内置已提交：未撤回 → 已提交；撤回后 → 回到待完成可重交
  baseSubmitted.forEach(function (h: any) {
    const rec = subs[h.id]
    if (rec && rec.withdrawn === true) {
      todo.push(toTodoItem(h))
      return
    }
    if (rec && rec.withdrawn !== true) return // 重交记录在下方统一输出
    const seed = storedFromSeed(h)
    const receipt = buildReceipt(h, seed, false, true)
    receipts[h.id] = receipt
    submittedSeed.push({
      ...toTodoItem(h),
      sub: '提交于 ' + receipt.at + ' · 等待批改',
      tag: { text: '待批改', tone: 'info' }
    })
  })
  // 3) 本机持久化的有效提交（最新在前）
  const persisted = Object.keys(subs).map(function (k) { return subs[k] })
    .filter(function (rec) { return !!rec && rec.withdrawn !== true })
    .sort(function (a, b) { return new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime() })
  persisted.forEach(function (rec) {
    const hit = baseTodo.find(function (h: any) { return h.id === rec.homeworkId }) ||
      baseSubmitted.find(function (h: any) { return h.id === rec.homeworkId })
    if (!hit) return
    const receipt = buildReceipt(hit, rec, false, true)
    receipts[rec.homeworkId] = receipt
    submittedPersisted.push({
      ...toTodoItem(hit),
      sub: '提交于 ' + receipt.at + ' · 等待批改',
      tag: { text: '待批改', tone: 'info' }
    })
  })
  const submitted = [...submittedPersisted, ...submittedSeed]
  // 4) 已批改：结果与回执按批改数据构建（不再伪造 score 字符串 / 排名 / 批改时间）
  baseGraded.forEach(function (g: any) {
    const questions = normalizeHomeworkQuestions(g.questions)
    const answers = Array.isArray(g.answers) ? g.answers : []
    const full = typeof g.full === 'number' && Number.isFinite(g.full)
      ? g.full
      : questions.reduce(function (sum, q) { return sum + (typeof q.score === 'number' ? q.score : 0) }, 0)
    graded.push({
      ...toTodoItem(g),
      sub: '得分 ' + g.score + ' / ' + full,
      tag: { text: '已批改' }
    })
    const seed: StoredSubmission = {
      homeworkId: String(g.id),
      submissionId: g.submissionId === undefined || g.submissionId === null ? '' : String(g.submissionId),
      receiptNo: g.submissionId === undefined || g.submissionId === null ? '' : 'SUB-' + String(g.submissionId),
      submittedAt: typeof g.gradedAt === 'string' ? g.gradedAt : '',
      studentNote: typeof g.studentNote === 'string' ? g.studentNote : '',
      answers: answers,
      withdrawn: false
    }
    receipts[g.id] = buildReceipt(g, seed, true, false)
    results[g.id] = {
      score: typeof g.score === 'number' && Number.isFinite(g.score) ? g.score : 0,
      full: full,
      rank: '—',
      gradedAt: '—',
      answers: answers,
      wrong: Array.isArray(g.wrong) ? g.wrong : []
    }
  })

  const urgentCount = todo.filter(function (h: any) { return h.urgent === true }).length
  const stats = (Array.isArray(base.stats) ? base.stats : []).map(function (s: any) {
    if (s.label === '待完成') return { ...s, value: String(todo.length) }
    if (s.label === '已提交') return { ...s, value: String(submitted.length) }
    if (s.label === '已批改') return { ...s, value: String(graded.length) }
    if (s.label === '即将截止') return { ...s, value: String(urgentCount) }
    return s
  })
  const flow = base.submitFlow && typeof base.submitFlow === 'object' ? base.submitFlow : {}
  const scope = flow.scope && typeof flow.scope === 'object' ? flow.scope : {}
  return {
    submissionAvailable: base.submissionAvailable === true,
    message: typeof base.message === 'string' ? base.message : '',
    stats: stats,
    subjects: Array.isArray(base.subjects) ? base.subjects : [{ key: 'all', label: '全部科目' }],
    sorts: Array.isArray(base.sorts) ? base.sorts : [],
    todo: todo,
    submitted: submitted,
    graded: graded,
    exam: base.exam && typeof base.exam === 'object'
      ? base.exam
      : { tags: [], title: '在线考试尚未接入', start: '—', duration: 0, total: 0 },
    submitFlow: {
      supported: flow.supported === true,
      scope: {
        maxAnswers: Number(scope.maxAnswers) > 0 ? Number(scope.maxAnswers) : HOMEWORK_MAX_ANSWERS,
        maxTextLength: Number(scope.maxTextLength) > 0 ? Number(scope.maxTextLength) : HOMEWORK_MAX_TEXT_LENGTH,
        modes: Array.isArray(scope.modes) && scope.modes.length ? scope.modes : ['逐题在线作答']
      },
      result: flow.result === undefined ? null : flow.result
    },
    receipts: receipts,
    results: results
  }
}

function submitHomework(params: Record<string, unknown>) {
  // 文件 / 图片上传：BFF 尚未接入，携带非空 files 或 attachmentKey 一律 422，不落任何提交记录
  const files = params ? params.files : undefined
  const filesPresent = Array.isArray(files) ? files.length > 0 : (files !== undefined && files !== null)
  const attachment = params ? params.attachmentKey : undefined
  const attachmentPresent = attachment !== undefined && attachment !== null &&
    !(typeof attachment === 'string' && attachment.trim() === '')
  if (filesPresent || attachmentPresent) businessError('当前仅支持逐题文字作答，文件/图片上传尚未接入，请删除附件后重试。')

  const homeworkId = typeof params.homeworkId === 'string' ? params.homeworkId.trim() : ''
  if (!homeworkId) paramError('请选择要提交的作业。')
  if (params.contentText !== undefined && params.contentText !== null && typeof params.contentText !== 'string') {
    paramError('提交说明格式不正确，请填写文字说明。')
  }
  const contentText = typeof params.contentText === 'string' ? params.contentText.trim() : ''
  if (contentText.length > HOMEWORK_MAX_TEXT_LENGTH) {
    paramError('提交说明最多 10000 字（contentText 超出长度限制），请精简后再提交。')
  }
  const rawAnswers = params.answers
  if (!Array.isArray(rawAnswers) || rawAnswers.length === 0 || rawAnswers.length > HOMEWORK_MAX_ANSWERS) {
    paramError('请逐题填写答案，answers 需包含 1 到 200 道题的作答。')
  }
  const answerMap = new Map<string, string>()
  for (const raw of rawAnswers) {
    if (!isRecord(raw)) paramError('answers 每一题必须是包含 questionId 与 answerText 的对象。')
    const rawQid = raw.questionId
    const qid = typeof rawQid === 'number' && Number.isFinite(rawQid)
      ? String(rawQid)
      : (typeof rawQid === 'string' ? rawQid.trim() : '')
    if (!qid) paramError('answers 每一题都必须带有效的 questionId。')
    if (raw.answerText !== undefined && raw.answerText !== null && typeof raw.answerText !== 'string') {
      paramError('答案格式不正确（answerText 需为文本）。')
    }
    const text = typeof raw.answerText === 'string' ? raw.answerText.trim() : ''
    if (text.length > HOMEWORK_MAX_TEXT_LENGTH) {
      paramError('单题答案最多 10000 字（answerText 超出长度限制），请精简后再作答。')
    }
    if (answerMap.has(qid)) businessError('同一道题不能重复作答。')
    answerMap.set(qid, text)
  }

  const base = studentData.homework as any
  const inTodo = base.todo.find(function (h: any) { return h.id === homeworkId })
  const seedItem = base.submitted.find(function (h: any) { return h.id === homeworkId })
  const inGraded = base.graded.some(function (g: any) { return g.id === homeworkId })
  if (!inTodo && !seedItem && !inGraded) homeworkNotFound('没有找到这份作业，请返回作业列表重新选择。')
  if (inGraded) homeworkConflict('这份作业已批改，不能重复提交。')
  const subs = readSubs()
  const existing = subs[homeworkId]
  if (existing && existing.withdrawn !== true) homeworkConflict('这份作业已经提交过了，可在回执页撤回后重交。')
  if (!existing && seedItem) homeworkConflict('这份作业已经提交过了，可在回执页撤回后重交。')
  const item = inTodo || seedItem
  const questions = normalizeHomeworkQuestions(item.questions)
  if (!questions.length) businessError('这份作业暂时没有可作答的题目，请返回作业列表联系老师。')
  const expected = new Set(questions.map(function (q) { return q.id }))
  answerMap.forEach(function (_text, qid) {
    if (!expected.has(qid)) businessError('提交的答案包含不属于这份作业的题目，必须对该作业的全部题目逐题作答。')
  })
  for (const q of questions) {
    if (!answerMap.has(q.id)) businessError('必须对该作业的全部题目逐题作答，请补全后再提交。')
  }
  let hasContent = contentText.length > 0
  if (!hasContent) {
    answerMap.forEach(function (text) { if (text) hasContent = true })
  }
  if (!hasContent) paramError('请填写作答内容。')

  const nowIso = new Date().toISOString()
  const submissionId = String(Date.now()) + String(Math.floor(Math.random() * 90) + 10)
  const stored: StoredSubmission = {
    homeworkId: homeworkId,
    submissionId: submissionId,
    receiptNo: 'SUB-' + submissionId,
    submittedAt: nowIso,
    studentNote: contentText,
    answers: questions.map(function (q) {
      return {
        questionId: q.id,
        order: q.order,
        type: q.type,
        stem: q.stem,
        maxScore: q.score,
        answerText: answerMap.get(q.id) || '',
        score: null,
        correct: null,
        teacherComment: ''
      }
    }),
    withdrawn: false
  }
  subs[homeworkId] = stored
  mockDbSet(K.homework, subs)
  const receipt = buildReceipt(item, stored, false, true)
  return {
    ok: true,
    simulated: true,
    homeworkId: homeworkId,
    submissionId: submissionId,
    status: 'SUBMITTED',
    reviewStatus: 'PENDING',
    submittedAt: nowIso,
    receipt: receipt
  }
}

function withdrawHomework(params: Record<string, unknown>) {
  const homeworkId = typeof params.homeworkId === 'string' ? params.homeworkId.trim() : ''
  if (!homeworkId) paramError('缺少要撤回的作业编号。')
  const base = studentData.homework as any
  if (base.graded.some(function (g: any) { return g.id === homeworkId })) {
    homeworkConflict('该提交已批改，不能撤回。')
  }
  const subs = readSubs()
  const existing = subs[homeworkId]
  const seed = base.submitted.find(function (h: any) { return h.id === homeworkId })
  let current: StoredSubmission | null = null
  if (existing && existing.withdrawn !== true) current = existing
  else if (!existing && seed) current = storedFromSeed(seed)
  if (!current) homeworkNotFound('没有找到可撤回的提交记录，可能已经撤回了。')
  const withdrawnAt = new Date().toISOString()
  const next: StoredSubmission = {
    ...current,
    withdrawn: true
  }
  subs[homeworkId] = next
  mockDbSet(K.homework, subs)
  return {
    ok: true,
    simulated: true,
    homeworkId: homeworkId,
    submissionId: current.submissionId,
    status: 'WITHDRAWN',
    withdrawnAt: withdrawnAt
  }
}

/* ===================== 课堂笔记草稿 ===================== */
function readNotes(): Record<string, { text: string; updatedAt: string }> {
  const v = mockDbGet<unknown>(K.notes, {})
  if (!isRecord(v)) return {}
  const out: Record<string, { text: string; updatedAt: string }> = {}
  for (const key of Object.keys(v)) {
    const n = v[key]
    if (isRecord(n) && typeof n.text === 'string') out[key] = { text: n.text, updatedAt: String(n.updatedAt || '') }
  }
  return out
}
function classroomKey(courseTitle: string, lessonNo: string | number): string {
  return courseTitle + ':' + String(lessonNo)
}
function buildClassroom() {
  const base = studentData.classroom as any
  const key = classroomKey(base.courseTitle, base.lessonNo)
  const saved = readNotes()[key]
  return {
    ...base,
    note: saved ? saved.text : '',
    noteUpdatedAt: saved ? saved.updatedAt : '',
    noteKey: key
  }
}

/* ===================== 同伴社区 ===================== */
const POST_CATS: Record<string, string> = { note: '学习笔记', wrong: '错题讨论', checkin: '打卡挑战' }
function readPosts(): any[] {
  const v = mockDbGet<unknown>(K.posts, [])
  return Array.isArray(v) ? v.filter(isRecord) : []
}
function readIdList(key: string): string[] | null {
  const v = mockDbGet<unknown>(key, null)
  return Array.isArray(v) ? v.filter(function (x): x is string { return typeof x === 'string' }) : null
}
function readReports(): any[] {
  const v = mockDbGet<unknown>(K.reports, [])
  return Array.isArray(v) ? v.filter(isRecord) : []
}
function buildCommunity() {
  const base = studentData.community as any
  const stored = readPosts().map(function (p) {
    return { ...p, time: p.createdAt ? relTime(p.createdAt) : (p.time || '刚刚'), mine: true }
  })
  const allPosts = [...stored, ...base.posts]
  const storedSaves = readIdList(K.saves)
  const saves = storedSaves === null ? base.posts.filter(function (p: any) { return p.saved }).map(function (p: any) { return p.id }) : storedSaves
  const saveSet = new Set(saves)
  const storedGroups = readIdList(K.groups)
  const groupsJoined = storedGroups === null ? base.groups.filter(function (g: any) { return g.joined }).map(function (g: any) { return g.id }) : storedGroups
  const joinedSet = new Set(groupsJoined)
  const reports = readReports()
  const reportMap = new Map<string, any>()
  reports.forEach(function (r) { if (typeof r.postId === 'string') reportMap.set(r.postId, r) })
  return {
    ...base,
    reportReasons: base.reportReasons || ['垃圾广告', '不实信息', '人身攻击', '色情低俗', '其他'],
    posts: allPosts.map(function (p: any) {
      return { ...p, saved: saveSet.has(p.id), liked: !!p.liked, reported: reportMap.has(p.id), reportReason: (reportMap.get(p.id) && reportMap.get(p.id).reason) || '' }
    }),
    groups: base.groups.map(function (g: any) { return { ...g, joined: joinedSet.has(g.id) } })
  }
}

/* ===================== 站内消息 ===================== */
interface SentMessage { id: string; contactId: string; text: string; at: string }
function readSent(): SentMessage[] {
  const v = mockDbGet<unknown>(K.messages, [])
  if (!Array.isArray(v)) return []
  return v.filter(function (m: any) { return isRecord(m) && typeof m.contactId === 'string' && typeof m.text === 'string' }) as SentMessage[]
}
function buildMessages() {
  const base = studentMessages as any
  const sent = readSent()
  const threads: Record<string, any[]> = {}
  base.contacts.forEach(function (c: any) {
    const list: any[] = [{ id: c.id + '-seed', who: 'them', text: c.last, time: c.time }]
    sent.forEach(function (m) {
      if (m.contactId === c.id) list.push({ id: m.id, who: 'me', text: m.text, time: relTime(m.at) })
    })
    threads[c.id] = list
  })
  const contacts = base.contacts.map(function (c: any) {
    const list = threads[c.id] || []
    const last = list[list.length - 1]
    const wrote = sent.some(function (m) { return m.contactId === c.id })
    return { ...c, last: last ? last.text : c.last, time: last ? last.time : c.time, unread: wrote ? 0 : c.unread }
  })
  return { ...base, contacts: contacts, threads: threads }
}

/* ===================== 请假 ===================== */
function readLeaves(): any[] {
  const v = mockDbGet<unknown>(K.leaves, [])
  return Array.isArray(v) ? v.filter(isRecord) : []
}
function buildSchedule() {
  const base = studentData.schedule as any
  const leaves = readLeaves().map(function (l) { return { ...l, status: l.status || '待审批' } })
  const stats = base.stats.map(function (s: any) {
    if (s.label === '请假记录') return { ...s, value: String(leaves.length) }
    return s
  })
  return { ...base, leaves: leaves, stats: stats }
}

/* ===================== 个人资料 ===================== */
function readProfile(): Record<string, any> {
  const v = mockDbGet<unknown>(K.profile, {})
  return isRecord(v) ? v : {}
}
function readUnbound(): { at: string; parent: string } | null {
  const v = mockDbGet<unknown>(K.unbound, null)
  if (isRecord(v) && typeof v.at === 'string') return { at: v.at, parent: typeof v.parent === 'string' ? v.parent : '' }
  return null
}
function maskPhone(phone: string): string {
  return phone.length >= 7 ? phone.slice(0, 3) + '****' + phone.slice(-4) : phone
}
function buildProfile() {
  const base = studentData.profile as any
  const ov = readProfile()
  const unbound = readUnbound()
  const rawMinutes = Number(ov.goalMinutes)
  const minutes = Number.isFinite(rawMinutes) && rawMinutes > 0 ? rawMinutes : base.goalSettings.minutes
  const weekly = base.goalSettings.weekMinutes
  const goalValue = Math.min(100, Math.round((weekly / (minutes * 7)) * 100))
  const prefs = { ...base.prefs, ...(isRecord(ov.prefs) ? ov.prefs : {}) }
  const name = typeof ov.name === 'string' && ov.name ? ov.name : base.basic.name
  const klass = typeof ov.klass === 'string' && ov.klass ? ov.klass : base.basic.klass
  return {
    ...base,
    basic: { ...base.basic, name: name, klass: klass, parent: unbound ? '' : base.basic.parent },
    prefs: prefs,
    security: { phone: typeof ov.phone === 'string' && ov.phone ? maskPhone(ov.phone) : base.security.phone },
    goal: { value: goalValue, label: '本周目标完成度', target: '每天 ' + minutes + ' 分钟' },
    goalSettings: { ...base.goalSettings, minutes: minutes },
    unbound: !!unbound,
    unboundAt: unbound ? unbound.at : '',
    unboundParent: unbound ? unbound.parent : '',
    /** 表单回显：姓名 / 班级用已保存值；手机号不回显原号码，输入新号才会更新 */
    editable: { name: name, klass: klass, phone: '' }
  }
}

function saveProfile(params: Record<string, any>) {
  const ov = readProfile()
  let changed = false
  if (params.name !== undefined) {
    const name = typeof params.name === 'string' ? params.name.trim() : ''
    if (!name) paramError('请填写姓名。')
    if (name.length > 20) paramError('姓名最多 20 个字。')
    ov.name = name; changed = true
  }
  if (params.klass !== undefined) {
    const klass = typeof params.klass === 'string' ? params.klass : ''
    if (!studentData.profile.classes.includes(klass)) paramError('请选择年级班级。')
    ov.klass = klass; changed = true
  }
  if (params.phone !== undefined && params.phone !== null && String(params.phone).trim() !== '') {
    const phone = String(params.phone).trim()
    if (!/^1[3-9]\d{9}$/.test(phone)) paramError('请输入正确的 11 位手机号。')
    ov.phone = phone; changed = true
  }
  const prefs: Record<string, any> = isRecord(ov.prefs) ? { ...ov.prefs } : {}
  if (params.eyeCare !== undefined) {
    if (typeof params.eyeCare !== 'boolean') paramError('护眼模式设置不正确。')
    prefs.eyeCare = params.eyeCare; changed = true
  }
  if (params.notify !== undefined) {
    if (typeof params.notify !== 'boolean') paramError('消息提醒设置不正确。')
    prefs.notify = params.notify; changed = true
  }
  if (params.remindTime !== undefined) {
    const t = String(params.remindTime)
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) paramError('请选择正确的提醒时间。')
    prefs.remindTime = t; changed = true
  }
  if (params.difficulty !== undefined) {
    const d = String(params.difficulty)
    if (!['基础', '中等', '挑战'].includes(d)) paramError('请选择正确的练习难度。')
    prefs.difficulty = d; changed = true
  }
  if (params.goalMinutes !== undefined) {
    const m = Number(params.goalMinutes)
    if (!Number.isFinite(m) || !Number.isInteger(m) || m < 10 || m > 120) paramError('每日学习目标需在 10–120 分钟之间。')
    ov.goalMinutes = m; changed = true
  }
  if (!changed) paramError('没有需要保存的修改。')
  if (Object.keys(prefs).length) ov.prefs = prefs
  ov.updatedAt = new Date().toISOString()
  mockDbSet(K.profile, ov)
  return { ok: true, simulated: true, profile: buildProfile() }
}

export function setupStudentApi() {
  register('/v1/student/messages', function () { return buildMessages() })
  register('/v1/student/messages/send', function (params) {
    const contactId = typeof params.contactId === 'string' ? params.contactId : ''
    if (!contactId) paramError('请选择联系人。')
    if (!studentMessages.contacts.some(function (c) { return c.id === contactId })) paramError('没有找到这位联系人。')
    const text = typeof params.text === 'string' ? params.text.trim() : ''
    if (!text) paramError('请填写要发送的消息内容。')
    if (text.length > 1000) paramError('消息最多 1000 个字，请精简后再发送。')
    const at = new Date().toISOString()
    const msg: SentMessage = {
      id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      contactId: contactId, text: text, at: at
    }
    const sent = readSent()
    sent.push(msg)
    mockDbSet(K.messages, sent)
    return { ok: true, simulated: true, message: { id: msg.id, contactId: contactId, text: text, time: '刚刚', at: at } }
  })
  register('/v1/student/home', function () { return studentData.home })
  register('/v1/student/courses', function () { return studentData.courses })
  register('/v1/student/course-detail', function (params) {
    const id = typeof params.id === 'string' ? params.id.trim() : ''
    if (!id) return { empty: true, reason: 'missing-id', id: '', title: '', message: '未指定课程' }
    const hit = studentCourseDetails[id]
    if (!hit) return { empty: true, reason: 'course-not-found', id: id, title: '', message: '没有找到这门课程' }
    return hit
  })
  register('/v1/bff/student/homework', function () { return buildHomework() })
  register('/v1/bff/student/homework/submit', function (params) { return submitHomework(params) })
  register('/v1/bff/student/homework/withdraw', function (params) { return withdrawHomework(params) })
  // 旧路径别名：与学生 BFF 真实路径共用同一 resolver（mock 兼容历史页面与测试）
  register('/v1/student/homework', function () { return buildHomework() })
  register('/v1/student/homework/submit', function (params) { return submitHomework(params) })
  register('/v1/student/homework/withdraw', function (params) { return withdrawHomework(params) })
  register('/v1/student/practice', function () { return studentData.practice })
  register('/v1/student/classroom', function () { return buildClassroom() })
  register('/v1/student/classroom/notes', function (params) {
    const courseTitle = typeof params.courseTitle === 'string' ? params.courseTitle.trim() : ''
    const lessonNo = params.lessonNo
    if (!courseTitle) paramError('缺少课程信息，无法保存笔记。')
    if (lessonNo === undefined || lessonNo === null || lessonNo === '') paramError('缺少课次信息，无法保存笔记。')
    if (typeof params.text !== 'string') paramError('笔记内容格式不正确。')
    const text = params.text
    if (text.length > 5000) paramError('笔记最多 5000 字，请精简后再保存。')
    const notes = readNotes()
    const key = classroomKey(courseTitle.slice(0, 100), String(lessonNo).slice(0, 20))
    const updatedAt = new Date().toISOString()
    notes[key] = { text: text, updatedAt: updatedAt }
    mockDbSet(K.notes, notes)
    return { ok: true, simulated: true, key: key, updatedAt: updatedAt }
  })
  register('/v1/student/live', function () { return studentData.live })
  register('/v1/student/ai-tutor', function () { return studentData.aiTutor })
  register('/v1/student/tools', function () { return studentData.tools })
  register('/v1/student/growth', function () { return studentData.growth })
  register('/v1/student/explore', function () { return studentData.explore })
  register('/v1/student/community', function () { return buildCommunity() })
  register('/v1/student/community/posts', function (params) {
    const title = typeof params.title === 'string' ? params.title.trim() : ''
    const body = typeof params.body === 'string' ? params.body.trim() : ''
    if (!title) paramError('请填写动态标题。')
    if (title.length > 60) paramError('标题最多 60 个字，请精简后再发布。')
    if (!body) paramError('请填写动态内容。')
    if (body.length > 1000) paramError('动态内容最多 1000 个字，请精简后再发布。')
    const cat = typeof params.cat === 'string' ? params.cat : ''
    if (!POST_CATS[cat]) paramError('请选择动态分类。')
    let tags: string[] = []
    if (Array.isArray(params.tags)) {
      tags = params.tags.map(function (t) { return String(t).trim().replace(/^#+/, '') }).filter(Boolean)
    } else if (typeof params.tags === 'string') {
      tags = params.tags.split(/[,，、\s]+/).map(function (t) { return t.trim().replace(/^#+/, '') }).filter(Boolean)
    }
    tags = tags.slice(0, 5).map(function (t) { return t.slice(0, 20) })
    const createdAt = new Date().toISOString()
    const post = {
      id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      author: '马小薯', avatar: '马', time: '刚刚', createdAt: createdAt,
      cat: cat, catLabel: POST_CATS[cat], title: title, body: body,
      media: [] as string[], tags: tags, likes: 0, comments: 0, liked: false, saved: false, mine: true
    }
    const stored = readPosts()
    stored.unshift(post)
    mockDbSet(K.posts, stored)
    return { ok: true, simulated: true, post: { ...post, reported: false, reportReason: '' } }
  })
  register('/v1/student/community/save', function (params) {
    const postId = typeof params.postId === 'string' ? params.postId : ''
    if (!postId) paramError('缺少帖子编号。')
    const base = studentData.community as any
    const exists = readPosts().some(function (p) { return p.id === postId }) || base.posts.some(function (p: any) { return p.id === postId })
    if (!exists) paramError('没有找到这条动态，可能已被删除。')
    const stored = readIdList(K.saves)
    const current: string[] = stored === null ? base.posts.filter(function (p: any) { return p.saved }).map(function (p: any) { return p.id }) : stored
    const saved = typeof params.saved === 'boolean' ? params.saved : !current.includes(postId)
    const next = saved ? Array.from(new Set([...current, postId])) : current.filter(function (id) { return id !== postId })
    mockDbSet(K.saves, next)
    return { ok: true, simulated: true, postId: postId, saved: saved }
  })
  register('/v1/student/community/groups/join', function (params) {
    const groupId = typeof params.groupId === 'string' ? params.groupId : ''
    if (!groupId) paramError('缺少小组编号。')
    const base = studentData.community as any
    if (!base.groups.some(function (g: any) { return g.id === groupId })) paramError('没有找到这个学习小组。')
    const stored = readIdList(K.groups)
    const current: string[] = stored === null ? base.groups.filter(function (g: any) { return g.joined }).map(function (g: any) { return g.id }) : stored
    const joined = typeof params.joined === 'boolean' ? params.joined : !current.includes(groupId)
    const next = joined ? Array.from(new Set([...current, groupId])) : current.filter(function (id) { return id !== groupId })
    mockDbSet(K.groups, next)
    return { ok: true, simulated: true, groupId: groupId, joined: joined }
  })
  register('/v1/student/community/reports', function (params) {
    const postId = typeof params.postId === 'string' ? params.postId : ''
    const reason = typeof params.reason === 'string' ? params.reason : ''
    if (!postId) paramError('缺少被举报的帖子编号。')
    const base = studentData.community as any
    if (!base.reportReasons.includes(reason)) paramError('请选择举报原因。')
    const exists = readPosts().some(function (p) { return p.id === postId }) || base.posts.some(function (p: any) { return p.id === postId })
    if (!exists) paramError('没有找到这条动态，可能已被删除。')
    const reports = readReports()
    const existing = reports.find(function (r) { return r.postId === postId })
    if (existing) return { ok: true, already: true, report: { postId: postId, reason: existing.reason, at: existing.at } }
    const report = {
      id: 'rp' + Date.now().toString(36) + Math.random().toString(36).slice(2, 4),
      postId: postId, reason: reason,
      detail: typeof params.detail === 'string' ? params.detail.trim().slice(0, 200) : '',
      at: new Date().toISOString(), status: '已受理'
    }
    reports.unshift(report)
    mockDbSet(K.reports, reports)
    return { ok: true, already: false, simulated: true, report: { postId: postId, reason: reason, at: report.at } }
  })
  register('/v1/student/schedule', function () { return buildSchedule() })
  register('/v1/student/leave', function (params) {
    const type = typeof params.type === 'string' ? params.type : ''
    const date = typeof params.date === 'string' ? params.date.trim() : ''
    const reason = typeof params.reason === 'string' ? params.reason.trim() : ''
    if (!studentData.schedule.leaveTypes.includes(type)) paramError('请选择请假类型。')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(new Date(date + 'T00:00:00').getTime())) paramError('请选择正确的请假日期。')
    if (!reason) paramError('请填写请假事由。')
    if (reason.length > 200) paramError('请假事由最多 200 个字，请精简后再提交。')
    const leave = {
      id: 'lv' + Date.now().toString(36) + Math.random().toString(36).slice(2, 4),
      type: type, date: date, reason: reason, status: '待审批', createdAt: new Date().toISOString()
    }
    const leaves = readLeaves()
    leaves.unshift(leave)
    mockDbSet(K.leaves, leaves)
    return { ok: true, simulated: true, leave: leave }
  })
  register('/v1/student/portfolio', function () { return studentData.portfolio })
  // 同一路径同时承载 GET 读取与 POST 保存：带任一可写字段视为修改（与 ai 配置接口同一约定）
  register('/v1/student/profile', function (params) {
    const PROFILE_FIELDS = ['name', 'klass', 'phone', 'eyeCare', 'notify', 'remindTime', 'difficulty', 'goalMinutes']
    const writable = PROFILE_FIELDS.some(function (k) { return Object.prototype.hasOwnProperty.call(params || {}, k) })
    if (!writable) return buildProfile()
    return saveProfile(params)
  })
  register('/v1/student/unbind', function () {
    if (readUnbound()) return { ok: true, already: true, profile: buildProfile() }
    const at = new Date().toISOString()
    mockDbSet(K.unbound, { at: at, parent: studentData.profile.basic.parent })
    return { ok: true, simulated: true, profile: buildProfile() }
  })
}
