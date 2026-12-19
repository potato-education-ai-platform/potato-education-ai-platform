import { register } from './client'
import { aiAssistants } from '@/data/ai'
import { useSession } from '@/stores/session'
import { teacherData, teacherWriteResult } from '@/data/teacher'

// 教师端接口注册：GET 取数 + POST 写操作（写操作由 client 统一带幂等键）
export function setupTeacherApi() {
  /* ---------- 取数 ---------- */
  register('/v1/teacher/assistant', function () { return aiAssistants.teacher })
  register('/v1/teacher/home', function () { return teacherData.home })

  // 班级相关接口按会话里的「当前班级」返回对应数据（切换班级后全屏数据随之刷新）
  register('/v1/teacher/classes', function () {
    const klass = useSession().klass
    return teacherData.classes[klass] || teacherData.classes['七年级2班（班主任）']
  })
  register('/v1/teacher/analytics', function () {
    const klass = useSession().klass
    return teacherData.analytics[klass] || teacherData.analytics['七年级2班（班主任）']
  })

  register('/v1/teacher/lessons', function () { return teacherData.lessons })
  register('/v1/teacher/homework', function () { return teacherData.homework })
  register('/v1/teacher/question-bank', function () { return teacherData.questionBank })
  register('/v1/teacher/live', function () { return teacherData.live })
  register('/v1/teacher/community', function () { return teacherData.community })
  register('/v1/teacher/messages', function () { return teacherData.messages })
  register('/v1/teacher/profile', function () { return teacherData.profile })

  /* ---------- 写操作 ---------- */
  register('/v1/teacher/classes/notice', function () { return teacherWriteResult })
  register('/v1/teacher/lessons/create', function () { return teacherWriteResult })
  register('/v1/teacher/homework/create', function () { return teacherWriteResult })
  register('/v1/teacher/analytics/export', function () { return teacherWriteResult })
  register('/v1/teacher/question-bank/paper', function () { return teacherWriteResult })
  register('/v1/teacher/live/quiz', function () { return teacherWriteResult })
  register('/v1/teacher/live/end', function () { return teacherWriteResult })
  register('/v1/teacher/community/topics', function () { return teacherWriteResult })
  register('/v1/teacher/messages/send', function () { return teacherWriteResult })
  register('/v1/teacher/messages/broadcast', function () { return teacherWriteResult })
  register('/v1/teacher/profile/save', function () { return teacherWriteResult })
}
