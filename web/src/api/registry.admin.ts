import { register } from './client'
import { aiAssistants } from '@/data/ai'
import { adminClasses } from '@/data/extra'
import { adminData } from '@/data/admin'

// 管理后台接口：读接口返回演示数据，写接口由 client 统一带幂等键并包装 code / message / traceId
export function setupAdminApi() {
  // 读
  register('/v1/admin/assistant', function () { return aiAssistants.admin })
  register('/v1/admin/classes', function () { return adminClasses })
  register('/v1/admin/dashboard', function (params) {
    const key = String((params && params.range) || '7d')
    const map = adminData.dashboard.byRange
    return map[key] || map['7d']
  })
  register('/v1/admin/users', function () { return adminData.users })
  register('/v1/admin/teachers', function () { return adminData.teachers })
  register('/v1/admin/courses', function () { return adminData.courses })
  register('/v1/admin/review', function () { return adminData.review })
  register('/v1/admin/finance', function () { return adminData.finance })
  register('/v1/admin/settings', function () { return adminData.settings })

  // 写
  register('/v1/admin/dashboard/export', function () { return { ok: true, taskId: 'export-dashboard' } })
  register('/v1/admin/users/create', function () { return { ok: true } })
  register('/v1/admin/users/import', function () { return { ok: true, taskId: 'import-users' } })
  register('/v1/admin/users/status', function () { return { ok: true } })
  register('/v1/admin/teachers/create', function () { return { ok: true } })
  register('/v1/admin/teachers/export', function () { return { ok: true, taskId: 'export-teachers' } })
  register('/v1/admin/courses/create', function () { return { ok: true } })
  register('/v1/admin/courses/status', function () { return { ok: true } })
  register('/v1/admin/courses/review', function () { return { ok: true } })
  register('/v1/admin/review/decision', function () { return { ok: true } })
  register('/v1/admin/finance/export', function () { return { ok: true, taskId: 'export-finance' } })
  register('/v1/admin/finance/refund', function () { return { ok: true } })
  register('/v1/admin/settings/save', function () { return { ok: true } })
  register('/v1/admin/settings/toggle', function () { return { ok: true } })
}
