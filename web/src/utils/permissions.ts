// 权限可见范围（规格书 Q-28）：唯一事实源，界面只从这里取，不各自判断
// 口径：需求要求分级可见（学生本人 / 家长授权 / 教师本班 / 管理员本校 / 区域仅汇总）。
// 前端按角色隐藏或降级展示；真正的鉴权在后端，这里描述的是「谁看得见、看哪一段数据」。

export type Role = 'student' | 'teacher' | 'parent' | 'admin'
export type ScopeKey = 'self' | 'authorized' | 'class' | 'school' | 'region'

export type Cap =
  | 'viewHomework'
  | 'submitHomework'
  | 'gradeHomework'
  | 'publishHomework'
  | 'viewOwnReport'
  | 'viewClassAnalytics'
  | 'viewSchoolAnalytics'
  | 'viewChildReport'
  | 'payFees'
  | 'bindChild'
  | 'manageUsers'
  | 'reviewContent'
  | 'exportData'

export const ROLES: Role[] = ['student', 'teacher', 'parent', 'admin']

// 每个角色能做什么：矩阵的行是能力，列是角色
export const ROLE_CAPS: Record<Role, Cap[]> = {
  student: ['viewHomework', 'submitHomework', 'viewOwnReport'],
  teacher: ['viewHomework', 'gradeHomework', 'publishHomework', 'viewClassAnalytics', 'exportData'],
  parent: ['viewChildReport', 'payFees', 'bindChild'],
  admin: ['viewSchoolAnalytics', 'manageUsers', 'reviewContent', 'exportData']
}

// 每个角色能看哪一段数据（Q-28 的分级口径）
export interface ScopeDef {
  key: ScopeKey
  label: string
  desc: string
}

export const ROLE_SCOPE: Record<Role, ScopeDef> = {
  student: { key: 'self', label: '仅本人', desc: '只看自己的作业、成绩与成长档案' },
  teacher: { key: 'class', label: '仅本班', desc: '所带班级的学生与作业，跨班需单独授权' },
  parent: { key: 'authorized', label: '授权孩子', desc: '仅已绑定并授权的孩子；撤回授权后立即降级' },
  admin: { key: 'school', label: '本校聚合', desc: '本校范围的用户与财务，不含外校明细' }
}

// 区域角色：需求里有「区域仅汇总」，原型未建该角色，只保留口径位
export const REGION_SCOPE: ScopeDef = {
  key: 'region',
  label: '区域仅汇总',
  desc: '区域管理员只看汇总指标，不下钻到学生个体；本期不建角色'
}

export const CAP_LABEL: Record<Cap, string> = {
  viewHomework: '查看作业',
  submitHomework: '提交作业',
  gradeHomework: '批改作业',
  publishHomework: '发布作业',
  viewOwnReport: '查看本人学情',
  viewClassAnalytics: '查看班级学情',
  viewSchoolAnalytics: '查看全校学情',
  viewChildReport: '查看孩子学情',
  payFees: '缴费与开票',
  bindChild: '绑定与授权孩子',
  manageUsers: '用户与班级管理',
  reviewContent: '内容审核',
  exportData: '导出（脱敏）'
}

export const ROLE_LABEL: Record<Role, string> = {
  student: '学生',
  teacher: '教师',
  parent: '家长',
  admin: '管理员'
}

export const CAPS: Cap[] = Object.keys(CAP_LABEL) as Cap[]

export function capsOf(role: string): Cap[] {
  return ROLE_CAPS[role as Role] || []
}

export function can(role: string, cap: Cap): boolean {
  return capsOf(role).indexOf(cap) > -1
}

export function scopeOf(role: string): ScopeDef | null {
  return ROLE_SCOPE[role as Role] || null
}
