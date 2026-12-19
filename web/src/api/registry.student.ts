import { register } from './client'
import { studentMessages } from '@/data/extra'
import { studentData } from '@/data/student'

export function setupStudentApi() {
  register('/v1/student/messages', function () { return studentMessages })
  register('/v1/student/home', function () { return studentData.home })
  register('/v1/student/courses', function () { return studentData.courses })
  register('/v1/student/course-detail', function () { return studentData.courseDetail })
  register('/v1/student/homework', function () { return studentData.homework })
  register('/v1/student/practice', function () { return studentData.practice })
  register('/v1/student/classroom', function () { return studentData.classroom })
  register('/v1/student/live', function () { return studentData.live })
  register('/v1/student/ai-tutor', function () { return studentData.aiTutor })
  register('/v1/student/tools', function () { return studentData.tools })
  register('/v1/student/growth', function () { return studentData.growth })
  register('/v1/student/explore', function () { return studentData.explore })
  register('/v1/student/community', function () { return studentData.community })
  register('/v1/student/schedule', function () { return studentData.schedule })
  register('/v1/student/portfolio', function () { return studentData.portfolio })
  register('/v1/student/profile', function () { return studentData.profile })
}
