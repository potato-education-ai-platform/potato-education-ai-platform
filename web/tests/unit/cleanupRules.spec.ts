import { describe, it, expect } from 'vitest'
import {
  FORBIDDEN, FORBIDDEN_EXCEPT_DEMO_MODE, isDemoModeExemptScreen, findForbiddenPlaceholder
} from '../e2e/lib/cleanup-rules.mjs'

// D-05：清理 E2E 禁用占位词规则与 admin-ai 屏“演示模式”窄豁免。
describe('D-05 cleanup 禁用占位词与 admin-ai“演示模式”窄豁免', () => {
  it('FORBIDDEN 完整词表含“演示模式”与“仅演示”；EXCEPT 仅去掉“演示模式”并保留其它全部禁用词', () => {
    expect(FORBIDDEN.test('演示模式')).toBe(true)
    expect(FORBIDDEN.test('仅演示')).toBe(true)
    expect(FORBIDDEN_EXCEPT_DEMO_MODE.test('演示模式')).toBe(false)
    expect(FORBIDDEN_EXCEPT_DEMO_MODE.test('仅演示')).toBe(true)
    const terms = [
      '即将支持', '暂未开放', '待接入', '暂未接', '尚未开放', '敬请期待', '准备中', '开发中', '待实现',
      '暂不支持', '待开发', '即将上线', '暂未支持', '正在准备', '下个版本开放', '仅演示', '用于展示真实交互'
    ]
    for (const term of terms) {
      expect(FORBIDDEN.test(term)).toBe(true)
      expect(FORBIDDEN_EXCEPT_DEMO_MODE.test(term)).toBe(true)
    }
  })

  it('isDemoModeExemptScreen 仅精确匹配 admin-ai 的 id 或 /admin/ai 路径', () => {
    expect(isDemoModeExemptScreen({ id: 'admin-ai', path: '/admin/ai' })).toBe(true)
    expect(isDemoModeExemptScreen({ id: 'admin-ai', path: '/admin/other' })).toBe(true)
    expect(isDemoModeExemptScreen({ id: 'other', path: '/admin/ai' })).toBe(true)
    expect(isDemoModeExemptScreen({ id: 'admin-ai-x', path: '/admin/ai/x' })).toBe(false)
    expect(isDemoModeExemptScreen({ id: 'admin-dashboard', path: '/admin/dashboard' })).toBe(false)
    expect(isDemoModeExemptScreen(null)).toBe(false)
    expect(isDemoModeExemptScreen(undefined)).toBe(false)
    expect(isDemoModeExemptScreen('admin-ai')).toBe(false)
  })

  it('登录页 / 普通页面 / 其它 admin 屏含“演示模式”命中；仅 admin-ai（id 或 path）不命中', () => {
    expect(findForbiddenPlaceholder('本页为演示模式，数据仅供参考')).toBe('演示模式')
    expect(findForbiddenPlaceholder('本页为演示模式，数据仅供参考', { id: 'student-home', path: '/student/home' })).toBe('演示模式')
    expect(findForbiddenPlaceholder('本页为演示模式，数据仅供参考', { id: 'admin-dashboard', path: '/admin/dashboard' })).toBe('演示模式')
    expect(findForbiddenPlaceholder('本页为演示模式，数据仅供参考', { id: 'admin-ai', path: '/admin/ai' })).toBe('')
    expect(findForbiddenPlaceholder('本页为演示模式，数据仅供参考', { id: 'admin-ai' })).toBe('')
    expect(findForbiddenPlaceholder('本页为演示模式，数据仅供参考', { path: '/admin/ai' })).toBe('')
  })

  it('admin-ai 含“仅演示”/“待接入”/“暂不支持”等仍命中并返回命中词', () => {
    const adminAi = { id: 'admin-ai', path: '/admin/ai' }
    expect(findForbiddenPlaceholder('演示模式（仅演示）', adminAi)).toBe('仅演示')
    expect(findForbiddenPlaceholder('该指标待接入', adminAi)).toBe('待接入')
    expect(findForbiddenPlaceholder('暂不支持导出', adminAi)).toBe('暂不支持')
    expect(findForbiddenPlaceholder('即将支持批量操作', adminAi)).toBe('即将支持')
    expect(findForbiddenPlaceholder('用于展示真实交互效果', adminAi)).toBe('用于展示真实交互')
  })

  it('findForbiddenPlaceholder 命中返回禁用词，未命中或空文本返回空字符串', () => {
    expect(findForbiddenPlaceholder('这里全部是正常内容', { id: 'admin-ai', path: '/admin/ai' })).toBe('')
    expect(findForbiddenPlaceholder('', { id: 'admin-ai' })).toBe('')
    expect(findForbiddenPlaceholder(null)).toBe('')
    expect(findForbiddenPlaceholder(undefined)).toBe('')
    expect(findForbiddenPlaceholder('准备中...', { id: 'teacher-home', path: '/teacher/home' })).toBe('准备中')
    expect(findForbiddenPlaceholder('演示模式', { path: '/admin/ai' })).toBe('')
  })
})
