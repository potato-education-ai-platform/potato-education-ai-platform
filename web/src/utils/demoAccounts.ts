import type { AuthRole } from '@/data/accounts'

// 演示 / 开发构建专用的内置演示账号与统一演示标注。
// 正式构建（production）不得静态或动态引入本模块。
export interface DemoAccount {
  role: AuthRole
  label: string
  account: string
  password: string
  name: string
}

export const DEMO_ACCOUNTS: Record<AuthRole, DemoAccount> = {
  student: { role: 'student', label: '学生端', account: 'STU12345', password: '123456', name: '马小薯' },
  teacher: { role: 'teacher', label: '教师端', account: 'TEA12345', password: '12345678', name: '王老师' },
  parent: { role: 'parent', label: '家长端', account: 'PAR12345', password: '1234567', name: '马妈妈' },
  admin: { role: 'admin', label: '管理后台', account: 'admin', password: 'admin12345', name: '张校长' }
}

export const DEMO_ACCOUNT_LIST: DemoAccount[] = [
  DEMO_ACCOUNTS.student, DEMO_ACCOUNTS.teacher, DEMO_ACCOUNTS.parent, DEMO_ACCOUNTS.admin
]

// 任何内置初始密码都不得作为新密码再次使用（含 admin 提升后的 admin12345）。
export const DEMO_INITIAL_PASSWORDS: string[] = DEMO_ACCOUNT_LIST.map(function (a) { return a.password })

