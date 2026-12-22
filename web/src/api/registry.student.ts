import { register, ERR, ApiException } from './client'
import { mockDbGet, mockDbSet } from './mockDb'
import { studentMessages } from '@/data/extra'
import { studentData, studentCourseDetails } from '@/data/student'
import { isoDate } from '@/utils/date'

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
function receiptNoFor(iso: string): string {
  const d = new Date(iso)
  return 'HW-' + isoDate(d).replace(/-/g, '') + '-' + pad2(d.getHours()) + pad2(d.getMinutes())
}

/* ===================== 作业提交与撤回 ===================== */
interface HomeworkFile { name: string; size: number; type?: string }
interface HomeworkSubmission {
  homeworkId: string
  title: string
  subject: string
  subjectKey: string
  /** 本次勾选提交的页号 */
  pages: number[]
  totalPages: number
  mode: string
  files: HomeworkFile[]
  submittedAt: string
  receiptNo: string
}
function readSubs(): Record<string, HomeworkSubmission> {
  const v = mockDbGet<unknown>(K.homework, {})
  if (!isRecord(v)) return {}
  const out: Record<string, HomeworkSubmission> = {}
  for (const key of Object.keys(v)) { if (isRecord(v[key])) out[key] = v[key] as HomeworkSubmission }
  return out
}
function receiptFor(sub: HomeworkSubmission, teacherNote: string, expect: string) {
  return {
    no: sub.receiptNo,
    at: formatDateTime(sub.submittedAt),
    pages: { picked: sub.pages.length, total: sub.totalPages },
    mode: sub.mode,
    expect: expect,
    teacherNote: teacherNote,
    files: sub.files || [],
    simulated: true
  }
}
function buildHomework() {
  const base = studentData.homework as any
  const subs = readSubs()
  const submittedIds = new Set(Object.keys(subs))
  const todo = base.todo.filter(function (h: any) { return !submittedIds.has(h.id) })
  const receiptMeta = base.submitFlow.receipt
  const receipts: Record<string, any> = {}
  const submitted: any[] = []
  const recentBoundary = Date.now() - 7 * 24 * 3600 * 1000
  // 先按提交时间倒序列出本机持久化的提交（最新在前）
  const persisted = Object.keys(subs).map(function (k) { return subs[k] }).sort(function (a, b) {
    return new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()
  })
  persisted.forEach(function (s) {
    receipts[s.homeworkId] = receiptFor(s, receiptMeta.teacherNote, receiptMeta.expect)
    submitted.push({
      id: s.homeworkId,
      title: s.title,
      subject: s.subject,
      sub: relDayTime(s.submittedAt) + ' 提交 · ' + s.subject,
      tag: { text: '待批改', tone: 'info' },
      submittedAt: s.submittedAt
    })
  })
  // 再合并演示用已提交记录（同一 id 以持久化为准）
  base.submitted.forEach(function (s: any) {
    if (receipts[s.id]) return
    const pages = Array.isArray(s.pages) ? s.pages : Array.from({ length: Math.max(1, Number(s.pages) || 1) }, function (_, i) { return i + 1 })
    const stored: HomeworkSubmission = {
      homeworkId: s.id, title: s.title, subject: s.subject, subjectKey: s.subjectKey,
      pages: pages, totalPages: s.totalPages || pages.length, mode: s.mode || base.submitFlow.scope.modes[0],
      files: [], submittedAt: s.submittedAt, receiptNo: receiptNoFor(s.submittedAt)
    }
    receipts[s.id] = receiptFor(stored, receiptMeta.teacherNote, receiptMeta.expect)
    submitted.push({
      id: s.id,
      title: s.title,
      subject: s.subject,
      sub: relDayTime(s.submittedAt) + ' 提交 · ' + s.subject,
      tag: { text: '待批改', tone: 'info' },
      submittedAt: s.submittedAt
    })
  })
  const graded = base.graded.map(function (g: any) {
    return {
      id: g.id,
      title: g.title,
      subject: g.subject,
      sub: relDay(g.gradedAt) + ' 批改 · ' + g.subject,
      tag: { text: g.score + ' 分 · ' + g.level, tone: 'ok' }
    }
  })
  const results: Record<string, any> = {}
  base.graded.forEach(function (g: any) {
    results[g.id] = {
      score: String(g.score),
      full: base.submitFlow.result.full,
      rank: base.submitFlow.result.rank,
      gradedAt: formatDateTime(g.gradedAt),
      wrong: base.submitFlow.result.wrong,
      title: g.title
    }
  })
  const submittedCount = submitted.filter(function (s) { return new Date(s.submittedAt).getTime() >= recentBoundary }).length +
    base.graded.filter(function (g: any) { return new Date(g.gradedAt).getTime() >= recentBoundary }).length
  const stats = base.stats.map(function (s: any) {
    if (s.label === '待完成') return { ...s, value: String(todo.length) }
    if (s.label === '即将截止') return { ...s, value: String(todo.filter(function (h: any) { return h.urgent === true }).length) }
    if (s.label === '本周已交') return { ...s, value: String(submittedCount) }
    return s
  })
  return {
    ...base,
    stats: stats,
    todo: todo,
    submitted: submitted,
    graded: graded,
    total: todo.length,
    receipts: receipts,
    results: results,
    submitFlow: {
      ...base.submitFlow,
      receipt: { teacherNote: receiptMeta.teacherNote, expect: receiptMeta.expect },
      result: { ...base.submitFlow.result, gradedAt: formatDateTime(base.submitFlow.result.gradedAt) }
    }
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
  register('/v1/student/homework', function () { return buildHomework() })
  register('/v1/student/homework/submit', function (params) {
    const homeworkId = typeof params.homeworkId === 'string' ? params.homeworkId.trim() : ''
    if (!homeworkId) paramError('请选择要提交的作业。')
    const base = studentData.homework as any
    const item = base.todo.find(function (h: any) { return h.id === homeworkId })
    if (!item) {
      if (readSubs()[homeworkId] || base.submitted.some(function (s: any) { return s.id === homeworkId })) {
        businessError('这份作业已经提交过了，可在回执页撤回重交。')
      }
      paramError('没有找到这份作业，请返回作业列表重新选择。')
    }
    const rawPages: unknown[] = Array.isArray(params.pages) ? params.pages : []
    const pages: number[] = rawPages
      .map(function (n) { return Number(n) })
      .filter(function (n) { return Number.isInteger(n) && n >= 1 })
    if (!pages.length) paramError('请至少勾选 1 页再提交。')
    const maxPages = Number(base.submitFlow.scope.maxPages) || 0
    if (maxPages && pages.length > maxPages) paramError('一次最多提交 ' + maxPages + ' 页，请减少勾选的页数。')
    const rawFiles: any[] = Array.isArray(params.files) ? params.files : []
    const files: HomeworkFile[] = rawFiles.map(function (f) {
      const rec = isRecord(f) ? f : {}
      return {
        name: String(rec.name || '').trim().slice(0, 120),
        size: Number.isFinite(Number(rec.size)) ? Math.max(0, Number(rec.size)) : 0,
        type: rec.type ? String(rec.type).slice(0, 80) : ''
      }
    }).filter(function (f) { return !!f.name })
    if (!files.length) paramError('请先选择要提交的作业文件（图片或 PDF）。')
    const subs = readSubs()
    if (subs[homeworkId]) businessError('这份作业已经提交过了，可在回执页撤回重交。')
    const modeIn = typeof params.mode === 'string' && params.mode.trim() ? params.mode.trim().slice(0, 20) : base.submitFlow.scope.modes[0]
    const totalPages = Array.isArray(item.pages) && item.pages.length ? item.pages.length : pages.length
    if (pages.some(function (n) { return n > totalPages })) paramError('勾选的页数超出了这份作业的页数。')
    const nowIso = new Date().toISOString()
    const sub: HomeworkSubmission = {
      homeworkId: homeworkId, title: item.title, subject: item.subject, subjectKey: item.subjectKey,
      pages: pages, totalPages: totalPages, mode: modeIn, files: files, submittedAt: nowIso, receiptNo: receiptNoFor(nowIso)
    }
    subs[homeworkId] = sub
    mockDbSet(K.homework, subs)
    return {
      ok: true, simulated: true, homeworkId: homeworkId,
      receipt: receiptFor(sub, base.submitFlow.receipt.teacherNote, base.submitFlow.receipt.expect)
    }
  })
  register('/v1/student/homework/withdraw', function (params) {
    const homeworkId = typeof params.homeworkId === 'string' ? params.homeworkId.trim() : ''
    if (!homeworkId) paramError('缺少要撤回的作业编号。')
    const subs = readSubs()
    if (!subs[homeworkId]) businessError('没有找到可撤回的提交记录，可能已经撤回了。')
    delete subs[homeworkId]
    mockDbSet(K.homework, subs)
    return { ok: true, simulated: true, homeworkId: homeworkId }
  })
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
