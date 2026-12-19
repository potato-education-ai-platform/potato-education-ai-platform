// 教师端 10 屏按屏懒加载（屏号见 src/data/screens.ts）
export const teacherLoaders: Record<string, () => Promise<unknown>> = {
  'teacher-home': () => import('@/views/teacher/HomeView.vue'),
  'teacher-class': () => import('@/views/teacher/ClassView.vue'),
  'teacher-lessons': () => import('@/views/teacher/LessonsView.vue'),
  'teacher-homework': () => import('@/views/teacher/HomeworkView.vue'),
  'teacher-analytics': () => import('@/views/teacher/AnalyticsView.vue'),
  'teacher-question-bank': () => import('@/views/teacher/QuestionBankView.vue'),
  'teacher-live': () => import('@/views/teacher/LiveView.vue'),
  'teacher-community': () => import('@/views/teacher/CommunityView.vue'),
  'teacher-message': () => import('@/views/teacher/MessageView.vue'),
  'teacher-profile': () => import('@/views/teacher/ProfileView.vue'),
  'teacher-ai': () => import('@/views/common/AiAssistantView.vue'),
}
