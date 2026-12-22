import { setupStudentApi } from './registry.student'
import { setupTeacherApi } from './registry.teacher'
import { setupParentApi } from './registry.parent'
import { setupAdminApi } from './registry.admin'
import { setupAiApi } from './registry.ai'

// 演示 / mock 模式专用的接口注册表：仅在 __USE_MOCK__ 为真时由 main.ts 动态 import。
// 路径遵循 /v1 前缀，返回结构由 client 统一包装为 code/message/traceId；正式构建不打包本文件及其依赖。
export function setupApi() {
  setupStudentApi()
  setupTeacherApi()
  setupParentApi()
  setupAdminApi()
  setupAiApi()
}
