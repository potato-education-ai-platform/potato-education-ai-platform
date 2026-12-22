import { register } from './client'
import { mockDbGet, mockDbSet } from './mockDb'
import { aiAssistants } from '@/data/ai'
import { useSession } from '@/stores/session'
import { cnDate, cnDateTime, isoDate } from '@/utils/date'
import { teacherData } from '@/data/teacher'
import type {
  BasketItem, ChatMsg, HomeworkItem, LessonItem, LessonListRow, NoticeItem, PostItem
} from '@/data/teacher'

// 教师端接口注册：GET 取数 + POST 写操作（写操作由调用方生成幂等键，client 合并在途请求）。
// 演示 / mock 模式下的写结果按模块落在 mockDb 的 teacher.* 命名空间，刷新后可恢复；
// 基础演示数据仍是「按当天推算」的模板，日期不会因为持久化而冻结在旧日期。

function clone<T>(v: T): T { return JSON.parse(JSON.stringify(v)) as T }

const K = {
  tasks: 'teacher.home.tasks',
  notices: 'teacher.classes.notices',
  lessons: 'teacher.lessons.created',
  homeworkCreated: 'teacher.homework.created',
  homeworkEdits: 'teacher.homework.edits',
  messagesSent: 'teacher.messages.sent',
  messagesNotices: 'teacher.messages.broadcasts',
  topics: 'teacher.community.topics',
  interactions: 'teacher.community.interactions',
  profile: 'teacher.profile',
  basket: 'teacher.question-bank.basket'
} as const

function pad2(n: number): string { return n < 10 ? '0' + n : String(n) }

function clockOf(iso: string): string {
  const d = new Date(iso)
  if (isNaN(d.getTime())) return '刚刚'
  const now = new Date()
  const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()
  if (sameDay) return pad2(d.getHours()) + ':' + pad2(d.getMinutes())
  return cnDate(d)
}

/* ---------- T-01 教学工作台 ---------- */

function homeView() {
  const base = teacherData.home
  const doneMap = mockDbGet<Record<string, boolean>>(K.tasks, {})
  const tasks = base.tasks.map(function (t) {
    const done = Object.prototype.hasOwnProperty.call(doneMap, t.id) ? !!doneMap[t.id] : t.done
    return { id: t.id, label: t.label, done: done, tag: clone(t.tag) }
  })
  return {
    stats: clone(base.stats),
    schedule: clone(base.schedule),
    tasks: tasks,
    aiBrief: clone(base.aiBrief),
    tiles: clone(base.tiles)
  }
}

/* ---------- T-02 班级管理 ---------- */

function classInfo(klass: string) {
  const base = teacherData.classes[klass] || teacherData.classes['七年级2班（班主任）']
  const shop = mockDbGet<Record<string, NoticeItem[]>>(K.notices, {})
  const extra = (shop[klass] || []).map(function (n) { return clone(n) })
  return {
    stats: clone(base.stats),
    roster: clone(base.roster),
    duty: clone(base.duty),
    notices: extra.concat(clone(base.notices))
  }
}

/* ---------- T-03 课程与备课 ---------- */

interface StoredLesson { lesson: LessonItem; mine: LessonListRow }

function lessonsView() {
  const base = teacherData.lessons
  const created = mockDbGet<StoredLesson[]>(K.lessons, [])
  const lessons = clone(base.lessons)
  const mine = clone(base.mine)
  created.forEach(function (c) {
    lessons.unshift(clone(c.lesson))
    mine.unshift(clone(c.mine))
  })
  const tabs = clone(base.tabs).map(function (t) {
    if (t.key === 'mine') t.count = mine.length
    return t
  })
  return {
    tabs: tabs,
    gradeOptions: clone(base.gradeOptions),
    sortOptions: clone(base.sortOptions),
    lessons: lessons,
    mine: mine,
    school: clone(base.school),
    draft: clone(base.draft),
    courseOptions: clone(base.courseOptions),
    chapterOptions: clone(base.chapterOptions)
  }
}

/* ---------- T-04 作业与测评 ---------- */

const CLASS_SIZE: Record<string, number> = { '七年级2班': 45, '七年级1班': 44, '七年级3班': 44 }
const TYPE_TONE: Record<string, 'warn' | 'info' | 'ok' | 'outline'> = { '课后作业': 'warn', '单元测试': 'info', '随堂练习': 'ok', '假期作业': 'outline' }

function homeworkView() {
  const base = teacherData.homework
  const created = mockDbGet<HomeworkItem[]>(K.homeworkCreated, [])
  const edits = mockDbGet<Record<string, HomeworkItem>>(K.homeworkEdits, {})
  const items = clone(created).concat(base.items.map(function (it) {
    return edits[it.id] ? clone(edits[it.id]) : clone(it)
  }))
  return {
    stats: clone(base.stats),
    chips: clone(base.chips),
    sortOptions: clone(base.sortOptions),
    items: items,
    classOptions: clone(base.classOptions),
    typeOptions: clone(base.typeOptions)
  }
}

/* ---------- T-06 题库与组卷 ---------- */

function questionBankView() {
  const base = teacherData.questionBank
  const stored = mockDbGet<BasketItem[] | null>(K.basket, null)
  return {
    versions: clone(base.versions),
    grades: clone(base.grades),
    types: clone(base.types),
    difficulties: clone(base.difficulties),
    sortOptions: clone(base.sortOptions),
    questions: clone(base.questions),
    basket: Array.isArray(stored) ? clone(stored) : clone(base.basket)
  }
}

/* ---------- T-08 教研社区 ---------- */

type InteractType = 'like' | 'mark' | 'book' | 'follow'
interface Interactions {
  like: Record<string, boolean>
  mark: Record<string, boolean>
  book: Record<string, boolean>
  follow: Record<string, boolean>
}
function emptyInteractions(): Interactions { return { like: {}, mark: {}, book: {}, follow: {} } }
function flag(map: Record<string, boolean>, id: string, fallback: boolean): boolean {
  return Object.prototype.hasOwnProperty.call(map, id) ? !!map[id] : fallback
}

function communityView() {
  const base = teacherData.community
  const created = mockDbGet<PostItem[]>(K.topics, [])
  const inter = mockDbGet<Interactions>(K.interactions, emptyInteractions())
  const basePosts = clone(created).concat(clone(base.posts))
  const posts = basePosts.map(function (p) {
    const liked = flag(inter.like, p.id, !!p.liked)
    const marked = flag(inter.mark, p.id, !!p.marked)
    // 演示种子数据与新建话题的初始态均为未点赞 / 未收藏，计数按当前开关 +1 修正
    return {
      ...p,
      liked: liked,
      marked: marked,
      likes: p.likes + (liked && !p.liked ? 1 : 0),
      marks: p.marks + (marked && !p.marked ? 1 : 0)
    }
  })
  const previews = clone(base.previews).map(function (lv) {
    return { ...lv, booked: flag(inter.book, lv.id, !!lv.booked) }
  })
  const mentors = clone(base.mentors).map(function (m) {
    return { ...m, followed: flag(inter.follow, m.id, !!m.followed) }
  })
  return {
    chips: clone(base.chips),
    posts: posts,
    previews: previews,
    mentors: mentors,
    categories: clone(base.categories)
  }
}

/* ---------- T-09 家校沟通 ---------- */

interface StoredMessage {
  sessionId: string
  id: string
  from: 'parent' | 'me'
  text?: string
  image?: string
  fileName?: string
  fileSize?: number
  fileType?: string
  at: string
}

function messageSummary(m: { text?: string; image?: string; fileName?: string }): string {
  const text = String(m.text || '').trim()
  if (text) return text
  if (m.image) return '[图片]'
  if (m.fileName) return '[文件] ' + m.fileName
  return ''
}

function messagesView() {
  const base = teacherData.messages
  const sent = mockDbGet<StoredMessage[]>(K.messagesSent, [])
  const notices = mockDbGet<StoredMessage[]>(K.messagesNotices, [])
  const sessions = clone(base.sessions).map(function (s) {
    sent.forEach(function (m) {
      if (m.sessionId !== s.id) return
      const msg: ChatMsg = { id: m.id, from: m.from, text: m.text || '' }
      if (m.image) msg.image = m.image
      if (m.fileName) { msg.fileName = m.fileName; msg.fileSize = m.fileSize || 0; msg.fileType = m.fileType || '' }
      s.messages.push(msg)
      const summary = messageSummary(m)
      if (summary) s.last = summary
      s.time = clockOf(m.at)
    })
    if (s.kind === 'group') {
      notices.forEach(function (m) {
        const text = '【班级通知】' + (m.text || '')
        s.messages.push({ id: m.id, from: 'me', text: text } as ChatMsg)
        s.last = text
        s.time = clockOf(m.at)
      })
    }
    return s
  })
  return {
    chips: clone(base.chips),
    sessions: sessions,
    quickReplies: clone(base.quickReplies),
    classOptions: clone(base.classOptions)
  }
}

/* ---------- T-10 个人中心 ---------- */

interface StoredProfile { name?: string; subject?: string; liveRemind?: boolean; signature?: string }

function profileView() {
  const base = teacherData.profile
  const saved = mockDbGet<StoredProfile>(K.profile, {})
  return {
    ...clone(base),
    realName: saved.name || base.realName,
    subject: saved.subject || base.subject,
    liveRemind: typeof saved.liveRemind === 'boolean' ? saved.liveRemind : base.liveRemind
  }
}

// 教师端接口注册：GET 取数 + POST 写操作（写操作由 client 统一带幂等键）
export function setupTeacherApi() {
  /* ---------- 取数 ---------- */
  register('/v1/teacher/assistant', function () { return aiAssistants.teacher })
  register('/v1/teacher/home', function () { return homeView() })

  // 班级相关接口按会话里的「当前班级」返回对应数据（切换班级后全屏数据随之刷新）
  register('/v1/teacher/classes', function () {
    return classInfo(useSession().klass)
  })
  register('/v1/teacher/analytics', function () {
    const klass = useSession().klass
    const data = teacherData.analytics[klass] || teacherData.analytics['七年级2班（班主任）']
    return clone(data)
  })

  register('/v1/teacher/lessons', function () { return lessonsView() })
  register('/v1/teacher/homework', function () { return homeworkView() })
  register('/v1/teacher/question-bank', function () { return questionBankView() })
  register('/v1/teacher/live', function () { return clone(teacherData.live) })
  register('/v1/teacher/community', function () { return communityView() })
  register('/v1/teacher/messages', function () { return messagesView() })
  register('/v1/teacher/profile', function () { return profileView() })

  /* ---------- 写操作 ---------- */
  register('/v1/teacher/home/tasks', function (p) {
    const id = String(p.id || '')
    const done = !!p.done
    const map = mockDbGet<Record<string, boolean>>(K.tasks, {})
    if (id) {
      map[id] = done
      mockDbSet(K.tasks, map)
    }
    return { id: id, done: done }
  })

  register('/v1/teacher/classes/notice', function (p) {
    const klass = String(p.klass || '七年级2班（班主任）')
    const title = String(p.title || '').trim() || '班级公告'
    const notice: NoticeItem = {
      id: 'n-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1000),
      title: title,
      time: cnDateTime()
    }
    const all = mockDbGet<Record<string, NoticeItem[]>>(K.notices, {})
    const list = all[klass] || []
    list.unshift(notice)
    all[klass] = list
    mockDbSet(K.notices, all)
    return clone(notice)
  })

  register('/v1/teacher/lessons/create', function (p) {
    const name = String(p.name || '').trim() || '未命名教案'
    const course = String(p.course || '')
    const chapter = String(p.chapter || '')
    const isChinese = course.indexOf('语文') >= 0
    const grade: LessonItem['grade'] = course.indexOf('八年级') === 0 ? '八年级' : '七年级'
    const now = new Date()
    const today = isoDate(now).replace(/-/g, '.')
    const stamp = now.getTime().toString(36) + '-' + Math.floor(Math.random() * 1000)
    const lesson: LessonItem = {
      id: 'l-' + stamp,
      title: name,
      subject: isChinese ? 'chinese' : 'math',
      coverLabel: '教案封面',
      kind: 'course',
      status: { text: '备课中', tone: 'warn' },
      collab: false,
      chapters: '0 节',
      updated: today,
      created: today,
      grade: grade,
      subjectName: isChinese ? '语文' : '数学',
      previewLabel: '预览课件'
    }
    const mine: LessonListRow = {
      id: 'm-' + stamp,
      title: name,
      sub: '最近编辑 ' + today,
      tag: { text: '备课中', tone: 'warn' }
    }
    const created = mockDbGet<StoredLesson[]>(K.lessons, [])
    created.unshift({ lesson: clone(lesson), mine: clone(mine) })
    mockDbSet(K.lessons, created)
    return { lesson: clone(lesson), mine: clone(mine), chapter: chapter }
  })

  register('/v1/teacher/homework/create', function (p) {
    const title = String(p.title || '').trim() || '未命名作业'
    const klass = String(p.klass || '七年级2班')
    const type = String(p.type || '课后作业')
    const datePart = String(p.deadline || '').slice(0, 10)
    const id = String(p.editingId || '')
    const created = mockDbGet<HomeworkItem[]>(K.homeworkCreated, [])
    const edits = mockDbGet<Record<string, HomeworkItem>>(K.homeworkEdits, {})
    const baseItem = teacherData.homework.items.find(function (x) { return x.id === id })
    const createdIdx = created.findIndex(function (x) { return x.id === id })
    const total = CLASS_SIZE[klass] || (baseItem && baseItem.total) || (createdIdx >= 0 ? created[createdIdx].total : 45)
    const item: HomeworkItem = {
      id: id || ('h-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1000)),
      title: title,
      typeTag: { text: type, tone: TYPE_TONE[type] || 'outline' },
      klass: klass,
      deadline: datePart ? datePart + ' 18:00' : '',
      submitted: 0,
      total: total,
      statusTag: { text: '已发布', tone: 'ok' },
      category: 'pending',
      action: 'grade',
      actionLabel: '进入批改',
      publishedAt: isoDate()
    }
    if (id && createdIdx >= 0) {
      created[createdIdx] = clone(item)
      mockDbSet(K.homeworkCreated, created)
    } else if (id && baseItem) {
      edits[id] = clone(item)
      mockDbSet(K.homeworkEdits, edits)
    } else {
      created.unshift(clone(item))
      mockDbSet(K.homeworkCreated, created)
    }
    return clone(item)
  })

  register('/v1/teacher/question-bank/basket', function (p) {
    const raw = Array.isArray(p.basket) ? p.basket : []
    const basket: BasketItem[] = raw.map(function (b: any) {
      const type: BasketItem['type'] = b && (b.type === '单选' || b.type === '填空') ? b.type : '解答'
      return { id: String((b && b.id) || ''), type: type, difficultyValue: Number((b && b.difficultyValue) || 0) }
    })
    mockDbSet(K.basket, basket)
    return { basket: clone(basket) }
  })

  register('/v1/teacher/community/topics', function (p) {
    const session = useSession()
    const title = String(p.title || '').trim()
    const body = String(p.body || '').trim()
    const categoryName = String(p.category || '教案分享')
    const KEY_MAP: Record<string, PostItem['category']> = { '教案分享': 'lesson', '公开课观摩': 'open', '命题研讨': 'topic', '课题研究': 'research' }
    const post: PostItem = {
      id: 'p-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1000),
      category: KEY_MAP[categoryName] || 'lesson',
      title: title,
      author: session.user.name,
      avatar: session.user.avatar,
      meta: session.user.role + ' · 刚刚',
      body: body,
      tags: [categoryName],
      comments: 0,
      likes: 0,
      marks: 0,
      liked: false,
      marked: false
    }
    const created = mockDbGet<PostItem[]>(K.topics, [])
    created.unshift(clone(post))
    mockDbSet(K.topics, created)
    return clone(post)
  })

  register('/v1/teacher/community/interact', function (p) {
    const type = String(p.type || '')
    const id = String(p.id || '')
    const on = !!p.on
    const inter = mockDbGet<Interactions>(K.interactions, emptyInteractions())
    if (type === 'like' || type === 'mark' || type === 'book' || type === 'follow') {
      const castType = type as InteractType
      inter[castType][id] = on
      mockDbSet(K.interactions, inter)
    }
    return { type: type, id: id, on: on }
  })

  register('/v1/teacher/messages/send', function (p) {
    const sessionId = String(p.sessionId || '')
    const text = String(p.text || '').trim()
    const image = typeof p.image === 'string' && p.image.trim() ? p.image.trim() : ''
    const fileName = typeof p.fileName === 'string' ? p.fileName.trim().slice(0, 160) : ''
    const rawSize = Number(p.fileSize)
    const fileSize = Number.isFinite(rawSize) && rawSize > 0 ? Math.floor(rawSize) : 0
    const fileType = fileName ? String(p.fileType || '').slice(0, 120) : ''
    if (!text && !image && !fileName) throw new Error('MPE-01-001')
    if (image && image.length > 720000) throw new Error('MPE-01-001')
    const now = Date.now()
    const stamp = now.toString(36) + '-' + Math.floor(Math.random() * 1000)
    const at = new Date(now).toISOString()
    const mine: ChatMsg = { id: 'me-' + stamp, from: 'me', text: text }
    if (image) mine.image = image
    if (fileName) { mine.fileName = fileName; mine.fileSize = fileSize; mine.fileType = fileType }
    const stored = mockDbGet<StoredMessage[]>(K.messagesSent, [])
    const storedItem: StoredMessage = { sessionId: sessionId, id: mine.id, from: 'me', text: text, at: at }
    if (image) storedItem.image = image
    if (fileName) { storedItem.fileName = fileName; storedItem.fileSize = fileSize; storedItem.fileType = fileType }
    stored.push(storedItem)
    const session = teacherData.messages.sessions.find(function (s) { return s.id === sessionId })
    let reply: ChatMsg | null = null
    if (session) {
      reply = { id: 're-' + stamp, from: 'parent', text: session.reply }
      stored.push({ sessionId: sessionId, id: reply.id, from: 'parent', text: session.reply, at: at })
    }
    mockDbSet(K.messagesSent, stored)
    return { mine: clone(mine), reply: reply ? clone(reply) : null }
  })

  register('/v1/teacher/messages/broadcast', function (p) {
    const content = String(p.content || '').trim()
    const now = Date.now()
    const stamp = now.toString(36) + '-' + Math.floor(Math.random() * 1000)
    const item: StoredMessage = {
      sessionId: 'group',
      id: 'bc-' + stamp,
      from: 'me',
      text: content,
      at: new Date(now).toISOString()
    }
    const list = mockDbGet<StoredMessage[]>(K.messagesNotices, [])
    list.push(item)
    mockDbSet(K.messagesNotices, list)
    return { message: { id: item.id, from: 'me', text: '【班级通知】' + content } as ChatMsg, klass: String(p.klass || '') }
  })

  register('/v1/teacher/analytics/export', function () { return { ok: true, simulated: true } })
  register('/v1/teacher/live/quiz', function () { return { ok: true, simulated: true } })
  register('/v1/teacher/live/end', function () { return { ok: true, simulated: true } })

  register('/v1/teacher/profile/save', function (p) {
    const saved: StoredProfile = {
      name: String(p.name || '').trim() || teacherData.profile.realName,
      subject: String(p.subject || '').trim() || teacherData.profile.subject,
      liveRemind: !!p.liveRemind,
      signature: String(p.signature || '')
    }
    mockDbSet(K.profile, saved)
    return profileView()
  })
}
