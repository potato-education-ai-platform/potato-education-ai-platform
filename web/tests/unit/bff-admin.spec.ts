import { beforeEach, describe, expect, it } from 'vitest'
import { apiGet, resetClientForTests } from '@/api/client'
import { setupAdminApi } from '@/api/registry.admin'

beforeEach(() => {
  resetClientForTests()
  setupAdminApi()
})

describe('管理员 BFF 路径与演示 Mock 兼容', () => {
  it('演示模式把 /v1/bff/admin/... 映射到既有 /v1/admin/... resolver', async () => {
    const res = await apiGet<any>('/v1/bff/admin/users')
    expect(res.data.list.length).toBeGreaterThan(0)
    expect(res.data.roleOptions).toContain('学生')
    expect(res.data.list[0].name).toBe('马小薯')
  })
})
