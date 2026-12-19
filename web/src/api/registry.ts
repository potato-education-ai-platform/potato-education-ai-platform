import { setupStudentApi } from './registry.student'
import { setupTeacherApi } from './registry.teacher'
import { setupParentApi } from './registry.parent'
import { setupAdminApi } from './registry.admin'

// 演示用接口注册表：路径遵循 /v1 前缀，返回结构由 client 统一包装为 code/message/traceId
export function setupApi() {
  setupStudentApi()
  setupTeacherApi()
  setupParentApi()
  setupAdminApi()
}
