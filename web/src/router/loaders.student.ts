export const studentLoaders: Record<string, () => Promise<unknown>> = {
  'student-home': () => import('@/views/student/HomeView.vue'),
  'student-courses': () => import('@/views/student/CoursesView.vue'),
  'student-course-detail': () => import('@/views/student/CourseDetailView.vue'),
  'student-homework': () => import('@/views/student/HomeworkView.vue'),
  'student-homework-submit': () => import('@/views/student/HomeworkSubmitView.vue'),
  'student-practice': () => import('@/views/student/PracticeView.vue'),
  'student-classroom': () => import('@/views/student/ClassroomView.vue'),
  'student-live': () => import('@/views/student/LiveView.vue'),
  'student-ai-tutor': () => import('@/views/student/AiTutorView.vue'),
  'student-tools': () => import('@/views/student/ToolsView.vue'),
  'student-growth': () => import('@/views/student/GrowthView.vue'),
  'student-explore': () => import('@/views/student/ExploreView.vue'),
  'student-community': () => import('@/views/student/CommunityView.vue'),
  'student-schedule': () => import('@/views/student/ScheduleView.vue'),
  'student-portfolio': () => import('@/views/student/PortfolioView.vue'),
  'student-message': () => import('@/views/student/MessageView.vue'),
  'student-profile': () => import('@/views/student/ProfileView.vue')
}
