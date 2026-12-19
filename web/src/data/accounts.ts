import type { Role } from '@/types'

// 前端演示身份：只负责角色与工作台入口的映射，不做任何身份凭据校验。
// 真实身份认证待接入后端 / 学校认证服务。
export type AuthRole = Exclude<Role, 'public'>

export const AUTH_ROLES: AuthRole[] = ['student', 'teacher', 'parent', 'admin']

export const ROLE_HOME: Record<AuthRole, string> = {
  student: '/student/home',
  teacher: '/teacher/home',
  parent: '/parent/home',
  admin: '/admin/dashboard'
}

export function isAuthRole(value: unknown): value is AuthRole {
  return typeof value === 'string' && (AUTH_ROLES as string[]).includes(value)
}

export function homeForRole(role: string): string {
  return isAuthRole(role) ? ROLE_HOME[role] : '/'
}
