import { register } from './client'
import { mockDbGet, mockDbSet } from './mockDb'
import { aiAssistants } from '@/data/ai'
import { adminClasses } from '@/data/extra'
import { adminData } from '@/data/admin'
import { isoDate } from '@/utils/date'

// 管理后台接口：读接口返回演示数据（并反映 mockDb 中的持久化写入），写接口由 client 统一带幂等键
// 各模块只读写自己的 admin.* 持久化 key（mock 层专用，正式构建不打包）。
const KEYS = {
  users: 'admin.users',
  teachers: 'admin.teachers',
  courses: 'admin.courses',
  review: 'admin.review',
  finance: 'admin.finance',
  settings: 'admin.settings',
  classes: 'admin.classes'
} as const

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function readStore<T>(key: string, fallback: T): T {
  const raw = mockDbGet<any>(key, null)
  if (raw && typeof raw === 'object') return raw as T
  return clone(fallback)
}

function writeStore(key: string, value: unknown): void {
  mockDbSet(key, value)
}

function nowStamp(): string {
  const d = new Date()
  const p = function (n: number) { return (n < 10 ? '0' : '') + n }
  return isoDate(d) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes())
}

const ACTOR = '张校长（系统管理员）'

const USER_ROLE_META: Record<string, { role: 'student' | 'parent' | 'teacher' | 'admin'; tone: 'ok' | 'warn' | 'info' | 'outline' }> = {
  '学生': { role: 'student', tone: 'ok' },
  '家长': { role: 'parent', tone: 'warn' },
  '教师': { role: 'teacher', tone: 'info' },
  '管理员': { role: 'admin', tone: 'outline' }
}

const COURSE_COVER: Record<string, string> = {
  '数学': 'math', '语文': 'chinese', '英语': 'english', '科学': 'science',
  '历史': 'history', '编程': 'coding', '艺术': 'art', '地理': 'geo'
}

const SUBJECT_KEY: Record<string, string> = {
  '数学': 'math', '语文': 'chinese', '英语': 'english', '科学': 'science', '艺术': 'art'
}

function maskPhone(input: string): string {
  const s = String(input || '').trim()
  return s.length >= 11 ? s.slice(0, 3) + '****' + s.slice(-4) : s
}

function readUsers(): any {
  return readStore(KEYS.users, adminData.users as any)
}
function readTeachers(): any {
  return readStore(KEYS.teachers, adminData.teachers as any)
}
function readCourses(): any {
  return readStore(KEYS.courses, adminData.courses as any)
}
function readReview(): any {
  return readStore(KEYS.review, adminData.review as any)
}
function readFinance(): any {
  return readStore(KEYS.finance, adminData.finance as any)
}
function readSettings(): any {
  return readStore(KEYS.settings, adminData.settings as any)
}
function readClasses(): any {
  return readStore(KEYS.classes, adminClasses as any)
}

function appendLog(settings: any, action: string): void {
  if (!Array.isArray(settings.logs)) settings.logs = []
  settings.logs.unshift({ time: nowStamp(), actor: ACTOR, action: action })
  if (settings.logs.length > 50) settings.logs.length = 50
}

function classStatus(text: string): { text: string; tone: 'ok' | 'warn' | 'bad' } {
  if (text === '考勤偏低') return { text: '考勤偏低', tone: 'warn' }
  if (text === '待配班主任') return { text: '待配班主任', tone: 'bad' }
  return { text: '正常', tone: 'ok' }
}

export function setupAdminApi() {
  // ---------- 读 ----------
  register('/v1/admin/assistant', function () { return aiAssistants.admin })
  register('/v1/admin/classes', function () { return readClasses() })
  register('/v1/admin/users', function () { return readUsers() })
  register('/v1/admin/teachers', function () { return readTeachers() })
  register('/v1/admin/courses', function () { return readCourses() })
  register('/v1/admin/course-detail', function (params) {
    const id = String((params && params.id) || '')
    if (!id) return null
    const list = readCourses().list || []
    const hit = list.filter(function (c: any) { return c.id === id })[0]
    return hit || null
  })
  register('/v1/admin/review', function () { return readReview() })
  register('/v1/admin/finance', function () { return readFinance() })
  register('/v1/admin/settings', function () { return readSettings() })
  register('/v1/admin/dashboard', function (params) {
    const key = String((params && params.range) || '7d')
    const map = adminData.dashboard.byRange
    const base = map[key] || map['7d']
    const data = clone(base)
    // 待处理计数从持久化的课程 / 审核 / 财务数据推导，写操作后回到大盘即可看到变化
    const courses = readCourses().list || []
    const reviews = readReview().list || []
    const orders = readFinance().list || []
    const reviewCourses = courses.filter(function (c: any) { return c.status === 'review' }).length
    const refundOrders = orders.filter(function (o: any) { return o.status === 'refund' }).length
    data.todos = [
      { title: '待审核课程', count: reviewCourses + ' 门', tone: 'warn', icon: 'book-open', action: '去处理', route: '/admin/courses' },
      { title: '待处理反馈', count: reviews.length + ' 条', tone: 'info', icon: 'message', action: '去处理', route: '/admin/review' },
      { title: '提现审批', count: refundOrders + ' 笔', tone: 'bad', icon: 'wallet', action: '去处理', route: '/admin/finance' }
    ]
    return data
  })

  // ---------- 写：大盘 / 用户 ----------
  register('/v1/admin/dashboard/export', function () { return { ok: true, taskId: 'export-dashboard' } })

  register('/v1/admin/users/create', function (body) {
    const data = readUsers()
    const roleLabel = String((body && body.role) || '学生')
    const meta = USER_ROLE_META[roleLabel] || USER_ROLE_META['学生']
    const name = String((body && body.name) || '').trim()
    const grade = String((body && body.grade) || '').trim()
    if (!name || !grade) throw new Error('MPE-01-001')
    const row = {
      id: 'u-' + Date.now().toString(36),
      name: name,
      avatar: name.slice(0, 1),
      role: meta.role,
      roleLabel: roleLabel,
      roleTone: meta.tone,
      grade: grade,
      className: grade,
      phone: maskPhone(String((body && body.phone) || '')),
      status: 'ok',
      lastLogin: '—'
    }
    data.list.unshift(row)
    writeStore(KEYS.users, data)
    return { ok: true, user: row }
  })

  register('/v1/admin/users/update', function (body) {
    const data = readUsers()
    const id = String((body && body.id) || '')
    const row = (data.list || []).filter(function (u: any) { return u.id === id })[0]
    if (!row) throw new Error('MPE-05-404')
    const name = String((body && body.name) || '').trim()
    const grade = String((body && body.grade) || '').trim()
    if (!name || !grade) throw new Error('MPE-01-001')
    row.name = name
    row.avatar = name.slice(0, 1)
    row.grade = grade
    row.className = grade
    writeStore(KEYS.users, data)
    return { ok: true, user: row }
  })

  register('/v1/admin/users/status', function (body) {
    const data = readUsers()
    const id = String((body && body.id) || '')
    const row = (data.list || []).filter(function (u: any) { return u.id === id })[0]
    if (!row) throw new Error('MPE-05-404')
    const status = body && body.status === 'disabled' ? 'disabled' : 'ok'
    row.status = status
    writeStore(KEYS.users, data)
    return { ok: true, id: id, status: status }
  })

  register('/v1/admin/users/import', function (body) {
    const data = readUsers()
    const rowsRaw = (body as any) && (body as any).rows
    const input: any[] = Array.isArray(rowsRaw) ? rowsRaw : []
    const added: any[] = []
    input.forEach(function (raw: any) {
      const name = String((raw && raw.name) || '').trim()
      const roleLabel = String((raw && raw.role) || '学生')
      const grade = String((raw && raw.grade) || '').trim()
      const phone = String((raw && raw.phone) || '').trim()
      if (!name || !grade) return
      const meta = USER_ROLE_META[roleLabel] || USER_ROLE_META['学生']
      added.push({
        id: 'u-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1000),
        name: name,
        avatar: name.slice(0, 1),
        role: meta.role,
        roleLabel: roleLabel,
        roleTone: meta.tone,
        grade: grade,
        className: grade,
        phone: maskPhone(phone),
        status: 'ok',
        lastLogin: '—'
      })
    })
    if (added.length) {
      data.list = added.concat(data.list || [])
      writeStore(KEYS.users, data)
    }
    return { ok: true, imported: added.length, users: added }
  })

  // ---------- 写：教师 ----------
  register('/v1/admin/teachers/create', function (body) {
    const data = readTeachers()
    const name = String((body && body.name) || '').trim()
    const subject = String((body && body.subject) || '').trim()
    const title = String((body && body.title) || '').trim()
    if (!name || !subject || !title) throw new Error('MPE-01-001')
    const row = {
      id: 't-' + Date.now().toString(36),
      name: name,
      avatar: name.slice(0, 1),
      titles: [{ text: title }],
      subject: '初中 · ' + subject,
      classes: '（待排课）',
      subjectKey: SUBJECT_KEY[subject] || 'math',
      hours: 0,
      score: '—',
      status: '认证中'
    }
    data.list.unshift(row)
    writeStore(KEYS.teachers, data)
    return { ok: true, teacher: row }
  })

  register('/v1/admin/teachers/export', function () { return { ok: true, taskId: 'export-teachers' } })

  // ---------- 写：课程 ----------
  register('/v1/admin/courses/create', function (body) {
    const data = readCourses()
    const name = String((body && body.name) || '').trim()
    const categoryFull = String((body && body.category) || '')
    const teacher = String((body && body.teacher) || '').trim()
    if (!name || !categoryFull || !teacher) throw new Error('MPE-01-001')
    const parts = categoryFull.split(' · ')
    const cat = parts[0] || '数学'
    const stage = parts[1] || '初中'
    let seq = 1
    ;(data.list || []).forEach(function (c: any) {
      const m = /^CS\d{4}(\d{3})$/.exec(String(c.code || ''))
      if (m) seq = Math.max(seq, parseInt(m[1], 10) + 1)
    })
    const code = 'CS' + new Date().getFullYear() + String(seq).padStart(3, '0')
    const row = {
      id: 'c-' + Date.now().toString(36),
      code: code,
      title: name,
      cover: COURSE_COVER[cat] || 'default',
      category: cat,
      stage: stage,
      teacher: teacher,
      learners: '0人',
      status: 'review',
      createdRange: '7d',
      desc: String((body && body.desc) || '').trim()
    }
    data.list.unshift(row)
    writeStore(KEYS.courses, data)
    return { ok: true, course: row }
  })

  register('/v1/admin/courses/update', function (body) {
    const data = readCourses()
    const id = String((body && body.id) || '')
    const row = (data.list || []).filter(function (c: any) { return c.id === id })[0]
    if (!row) throw new Error('MPE-05-404')
    const title = String((body && body.title) || '').trim()
    const category = String((body && body.category) || '').trim()
    const stage = String((body && body.stage) || '').trim()
    const teacher = String((body && body.teacher) || '').trim()
    if (!title || !category || !stage || !teacher) throw new Error('MPE-01-001')
    row.title = title
    row.category = category
    row.stage = stage
    row.teacher = teacher
    if (COURSE_COVER[category]) row.cover = COURSE_COVER[category]
    if (typeof (body && body.desc) === 'string') row.desc = String(body.desc).trim()
    writeStore(KEYS.courses, data)
    return { ok: true, course: row }
  })

  register('/v1/admin/courses/status', function (body) {
    const data = readCourses()
    const id = String((body && body.id) || '')
    const row = (data.list || []).filter(function (c: any) { return c.id === id })[0]
    if (!row) throw new Error('MPE-05-404')
    const next = String((body && body.status) || '')
    if (next !== 'on' && next !== 'off' && next !== 'review') throw new Error('MPE-01-001')
    row.status = next
    writeStore(KEYS.courses, data)
    return { ok: true, id: id, status: next }
  })

  register('/v1/admin/courses/review', function (body) {
    const data = readCourses()
    const id = String((body && body.id) || '')
    const row = (data.list || []).filter(function (c: any) { return c.id === id })[0]
    if (!row) throw new Error('MPE-05-404')
    const decision = String((body && body.decision) || '')
    row.status = decision === 'approve' ? 'on' : 'off'
    writeStore(KEYS.courses, data)
    return { ok: true, id: id, status: row.status }
  })

  // ---------- 写：审核 ----------
  register('/v1/admin/review/decision', function (body) {
    const data = readReview()
    const id = String((body && body.id) || '')
    const decision = String((body && body.decision) || '')
    if (decision !== 'approve' && decision !== 'reject') throw new Error('MPE-01-001')
    const before = (data.list || []).length
    data.list = (data.list || []).filter(function (r: any) { return r.id !== id })
    if (data.list.length === before) throw new Error('MPE-05-404')
    writeStore(KEYS.review, data)
    return { ok: true, id: id, decision: decision }
  })

  // ---------- 写：财务 ----------
  register('/v1/admin/finance/export', function () { return { ok: true, taskId: 'export-finance' } })

  register('/v1/admin/finance/refund', function (body) {
    const data = readFinance()
    const id = String((body && body.id) || '')
    const row = (data.list || []).filter(function (o: any) { return o.id === id })[0]
    if (!row) throw new Error('MPE-05-404')
    row.status = 'refunded'
    writeStore(KEYS.finance, data)
    return { ok: true, id: id, status: 'refunded' }
  })

  // ---------- 写：系统设置 ----------
  register('/v1/admin/settings/save', function (body) {
    const s = readSettings()
    const panel = String((body && body.panel) || '')
    if (panel === 'school') {
      const name = String((body && body.schoolName) || '').trim()
      if (!name) throw new Error('MPE-01-001')
      s.school.name = name
      const term = String((body && body.term) || '')
      if (term && (s.school.terms || []).indexOf(term) >= 0) s.school.term = term
      if (body && typeof body.logoName === 'string' && body.logoName.trim()) s.school.logoName = body.logoName.trim()
      appendLog(s, '保存了「学校基础信息」配置')
    } else if (panel === 'role') {
      const roleName = String((body && body.role) || '')
      const menus = String((body && body.menus) || '').trim()
      const scope = String((body && body.scope) || '').trim()
      const role = (s.roles || []).filter(function (r: any) { return r.role === roleName })[0]
      if (!role) throw new Error('MPE-05-404')
      if (!menus || !scope) throw new Error('MPE-01-001')
      role.menus = menus
      role.scope = scope
      appendLog(s, '修改了「' + roleName + '」角色的菜单与数据权限')
    } else if (panel === 'msg') {
      const index = Number(body && body.index)
      const title = String((body && body.title) || '').trim()
      const sub = String((body && body.sub) || '').trim()
      const tpl = (s.templates || [])[index]
      if (!tpl) throw new Error('MPE-05-404')
      if (!title || !sub) throw new Error('MPE-01-001')
      const oldTitle = tpl.title
      tpl.title = title
      tpl.sub = sub
      appendLog(s, '修改了「' + (oldTitle || title) + '」通知模板')
    } else {
      throw new Error('MPE-01-001')
    }
    writeStore(KEYS.settings, s)
    return { ok: true, settings: s }
  })

  register('/v1/admin/settings/toggle', function (body) {
    const s = readSettings()
    const key = String((body && body.key) || '')
    const value = !!(body && body.value)
    if (key !== 'eyeCare') throw new Error('MPE-01-001')
    s.school.eyeCare = value
    appendLog(s, (value ? '开启了' : '关闭了') + '学生端护眼模式')
    writeStore(KEYS.settings, s)
    return { ok: true, settings: s }
  })

  register('/v1/admin/settings/log', function (body) {
    const s = readSettings()
    const action = String((body && body.action) || '').trim().slice(0, 120)
    if (!action) throw new Error('MPE-01-001')
    appendLog(s, action)
    writeStore(KEYS.settings, s)
    return { ok: true, settings: s }
  })

  // ---------- 写：班级 ----------
  register('/v1/admin/classes/create', function (body) {
    const data = readClasses()
    const name = String((body && body.name) || '').trim()
    const grade = String((body && body.grade) || '').trim()
    if (!name || !grade) throw new Error('MPE-01-001')
    const head = String((body && body.head) || '—').trim() || '—'
    const studentsRaw = Number(body && body.students)
    const students = Number.isFinite(studentsRaw) && studentsRaw > 0 ? Math.floor(studentsRaw) : 0
    const statusText = head === '—' ? '待配班主任' : '正常'
    const row = {
      id: 'g-' + Date.now().toString(36),
      name: name,
      grade: grade,
      head: head,
      students: students,
      attendance: 0,
      avg: 0,
      status: classStatus(statusText)
    }
    data.classes.push(row)
    writeStore(KEYS.classes, data)
    return { ok: true, classes: data }
  })

  register('/v1/admin/classes/update', function (body) {
    const data = readClasses()
    const id = String((body && body.id) || '')
    const row = (data.classes || []).filter(function (c: any) { return c.id === id })[0]
    if (!row) throw new Error('MPE-05-404')
    if (body && typeof body.head === 'string' && body.head.trim()) row.head = body.head.trim()
    if (body && body.students !== undefined) {
      const n = Number(body.students)
      if (Number.isInteger(n) && n >= 0 && n <= 200) row.students = n
    }
    if (body && typeof body.statusText === 'string') {
      row.status = classStatus(body.statusText)
      if (row.status.text === '考勤偏低' && !row.attendance) row.attendance = 90
      if (row.status.text === '正常' && !row.attendance) row.attendance = 95
    }
    writeStore(KEYS.classes, data)
    return { ok: true, classes: data }
  })
}
