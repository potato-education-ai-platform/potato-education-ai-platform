import { describe, it, expect, beforeEach } from 'vitest'
import { safeRedirectForRole } from '@/utils/authRedirect'
import { addDays, isoDate, cnDate, todayOffset, cnWeekday, cnDateTime } from '@/utils/date'
import { maskKey, neverLog, validateAiBaseUrl, AI_KEY_MASK } from '@/utils/aiKeyMask'
import { mockDbGet, mockDbSet, mockDbRemove, resetMockDb, MOCK_DB_PREFIX } from '@/api/mockDb'
import { validateUpload, uploadError, UPLOAD_RULES, UPLOAD_ACCEPT, UPLOAD_HINT } from '@/utils/upload'
import { SCREENS } from '@/data/screens'

describe('authRedirect 回跳白名单', () => {
  const home = { student: '/student/home', teacher: '/teacher/home', parent: '/parent/home', admin: '/admin/dashboard' }

  it('允许当前角色已登记的工作台路由（含 query/hash）', () => {
    expect(safeRedirectForRole('/student/homework', 'student')).toBe('/student/homework')
    expect(safeRedirectForRole('/student/homework?tab=pending#top', 'student')).toBe('/student/homework?tab=pending#top')
    expect(safeRedirectForRole('/admin/settings', 'admin')).toBe('/admin/settings')
    for (const s of SCREENS.filter((x) => x.role === 'parent')) {
      expect(safeRedirectForRole(s.path, 'parent')).toBe(s.path)
      expect(safeRedirectForRole(s.path + '?from=login', 'parent')).toBe(s.path + '?from=login')
    }
  })

  it('拒绝外链、协议相对、反斜杠、控制字符、空白与空值', () => {
    for (const bad of ['https://evil.example/x', '//evil.example/x', '/\\evil.example', '/student/home\\..', '/student/home\n', '/student/home ', ' /student/home', '', '   ', null, undefined, 123, {}]) {
      expect(safeRedirectForRole(bad as any, 'student')).toBe(home.student)
    }
    expect(safeRedirectForRole('/' + 'a'.repeat(600), 'student')).toBe(home.student)
  })

  it('拒绝目录穿越与任何百分号编码变体', () => {
    for (const bad of ['/student/../admin/users', '/student/./home', '/student/%2e%2e/admin/users', '/student%2fhome', '/student/home%00', '/student/..%2fadmin', '/%2e%2e/teacher/home']) {
      expect(safeRedirectForRole(bad, 'student')).toBe(home.student)
    }
  })

  it('拒绝跨角色、公共页与未知路径', () => {
    expect(safeRedirectForRole('/teacher/home', 'student')).toBe(home.student)
    expect(safeRedirectForRole('/admin/users', 'parent')).toBe(home.parent)
    expect(safeRedirectForRole('/login', 'student')).toBe(home.student)
    expect(safeRedirectForRole('/account-setup?role=student&first=1', 'student')).toBe(home.student)
    expect(safeRedirectForRole('/', 'student')).toBe(home.student)
    expect(safeRedirectForRole('/student/not-a-screen', 'student')).toBe(home.student)
  })
})

describe('date 推算工具（M1-8 不写死日期）', () => {
  it('isoDate / cnDate / cnDateTime 格式化且不修改入参', () => {
    const base = new Date(2026, 11, 22, 9, 5, 0)
    expect(isoDate(base)).toBe('2026-12-22')
    expect(cnDateTime(base)).toBe('2026-12-22 09:05')
    const next = addDays(base, 1)
    expect(isoDate(next)).toBe('2026-12-23')
    expect(base.getDate()).toBe(22)
    expect(isoDate(addDays(new Date(2026, 11, 31), 1))).toBe('2027-01-01')
    expect(isoDate(new Date('invalid'))).toBe('')
    expect(cnDate(new Date('invalid'))).toBe('')
    expect(cnWeekday(new Date('invalid'))).toBe('')
  })

  it('cnDate 当年显示月日，跨年带年份', () => {
    const year = new Date().getFullYear()
    expect(cnDate(new Date(year, 0, 5))).toBe('1月5日')
    expect(cnDate(new Date(year - 1, 0, 5))).toBe((year - 1) + '年1月5日')
  })

  it('todayOffset 按当天推算 0 / -1 / +1', () => {
    const today = new Date()
    expect(todayOffset(0)).toBe(isoDate(today))
    expect(todayOffset(1)).toBe(isoDate(addDays(today, 1)))
    expect(todayOffset(-1)).toBe(isoDate(addDays(today, -1)))
  })

  it('cnWeekday 与 Date.getDay 对应', () => {
    const map = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
    for (let d = 0; d < 7; d++) {
      const date = new Date(2026, 11, 20 + d)
      expect(cnWeekday(date)).toBe(map[date.getDay()])
    }
  })
})

describe('aiKeyMask 密钥脱敏与接口地址校验（M3）', () => {
  it('maskKey 不泄漏明文，长 Key 仅露末 4 位，短 Key 全遮罩', () => {
    const key = 'sk-abcdef1234567890wxyz'
    const masked = maskKey(key)
    expect(masked).toBe(AI_KEY_MASK + 'wxyz')
    expect(masked).not.toContain('abcdef')
    expect(masked).not.toContain('sk-')
    expect(maskKey('abc')).toBe(AI_KEY_MASK)
    expect(maskKey('1234567')).toBe(AI_KEY_MASK)
    expect(maskKey('')).toBe(AI_KEY_MASK)
    expect(maskKey(undefined as any)).toBe(AI_KEY_MASK)
    expect(neverLog(key)).not.toContain('abcdef')
    expect(neverLog('')).toBe('')
    expect(neverLog(undefined)).toBe('')
  })

  it('validateAiBaseUrl：https 通过；http 仅 localhost / 127.0.0.1 / [::1] 通过', () => {
    expect(validateAiBaseUrl('https://api.example.com/v1')).toBeNull()
    expect(validateAiBaseUrl('https://api.example.com:8443/v1')).toBeNull()
    expect(validateAiBaseUrl('  https://api.example.com  ')).toBeNull()
    expect(validateAiBaseUrl('http://localhost')).toBeNull()
    expect(validateAiBaseUrl('http://localhost:11434/v1')).toBeNull()
    expect(validateAiBaseUrl('http://127.0.0.1:8080/v1')).toBeNull()
    expect(validateAiBaseUrl('http://[::1]:8080/v1')).toBeNull()
  })

  it('validateAiBaseUrl：拒绝 http 外网、非 http(s)、空、带账号密码或空格', () => {
    const bads = ['http://api.example.com', 'http://192.168.1.10/v1', 'http://localhost.evil.com/', 'ftp://example.com', '', '   ', 'not-a-url', 'api.example.com', 'https://user:pass@api.example.com', 'https://', 'https://api. example.com', 'javascript:alert(1)', '//api.example.com']
    for (const bad of bads) {
      const res = validateAiBaseUrl(bad)
      expect(typeof res).toBe('string')
      expect((res as string).length).toBeGreaterThan(1)
    }
  })
})

describe('mockDb 持久化（M2，仅 mock 层）', () => {
  beforeEach(() => {
    resetMockDb()
    localStorage.clear()
  })

  it('按 mpe-mock-db-v1: 前缀读写 localStorage，并可读取', () => {
    mockDbSet('student.leave', [{ id: 'l1', days: 2 }])
    expect(localStorage.getItem(MOCK_DB_PREFIX + 'student.leave')).toBe(JSON.stringify([{ id: 'l1', days: 2 }]))
    expect(mockDbGet('student.leave', [])).toEqual([{ id: 'l1', days: 2 }])
    expect(mockDbGet('student.missing', { fallback: true })).toEqual({ fallback: true })
  })

  it('损坏 JSON 返回 fallback；remove 与 resetMockDb 清理且不影响其他键', () => {
    localStorage.setItem(MOCK_DB_PREFIX + 'broken', '{bad json')
    expect(mockDbGet('broken', 7)).toBe(7)
    mockDbSet('a', 1)
    mockDbSet('b', 2)
    localStorage.setItem('mpe-font', 'xl')
    mockDbRemove('a')
    expect(mockDbGet('a', null)).toBeNull()
    expect(mockDbGet('b', null)).toBe(2)
    resetMockDb()
    expect(mockDbGet('b', null)).toBeNull()
    expect(localStorage.getItem('mpe-font')).toBe('xl')
    expect(localStorage.getItem(MOCK_DB_PREFIX + 'broken')).toBeNull()
  })
})

describe('upload 统一上传校验（5.4 / M2）', () => {
  const file = (name: string, type: string, size: number) => ({ name, type, size } as unknown as File)
  const MB = 1024 * 1024

  it('logo：PNG/JPG/WebP ≤ 2MB', () => {
    expect(validateUpload(file('a.png', 'image/png', 2 * MB), 'logo')).toBeNull()
    expect(validateUpload(file('a.webp', 'image/webp', 1024), 'logo')).toBeNull()
    expect(validateUpload(file('a.png', 'image/png', 2 * MB + 1), 'logo')).toContain('2MB')
    expect(validateUpload(file('a.pdf', 'application/pdf', 1024), 'logo')).toContain('仅支持')
    expect(validateUpload(file('a.exe', 'application/octet-stream', 10), 'logo')).not.toBeNull()
    expect(validateUpload(file('a.png', '', 10), 'logo')).toBeNull()
  })

  it('ppt：PPT/PPTX/PDF ≤ 20MB；image ≤ 5MB；pdf ≤ 10MB', () => {
    expect(validateUpload(file('a.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 20 * MB), 'ppt')).toBeNull()
    expect(validateUpload(file('a.ppt', 'application/vnd.ms-powerpoint', 20 * MB + 1), 'ppt')).toContain('20MB')
    expect(validateUpload(file('a.pdf', 'application/pdf', 1024), 'ppt')).toBeNull()
    expect(validateUpload(file('a.png', 'image/png', 5 * MB), 'image')).toBeNull()
    expect(validateUpload(file('a.png', 'image/png', 5 * MB + 1), 'image')).toContain('5MB')
    expect(validateUpload(file('a.pdf', 'application/pdf', 10 * MB), 'pdf')).toBeNull()
    expect(validateUpload(file('a.pdf', 'application/pdf', 10 * MB + 1), 'pdf')).toContain('10MB')
  })

  it('homework：图片 ≤ 5MB 或 PDF ≤ 10MB，其余类型拒绝', () => {
    expect(validateUpload(file('hw.jpg', 'image/jpeg', 5 * MB), 'homework')).toBeNull()
    expect(validateUpload(file('hw.jpg', 'image/jpeg', 5 * MB + 1), 'homework')).toContain('5MB')
    expect(validateUpload(file('hw.pdf', 'application/pdf', 10 * MB), 'homework')).toBeNull()
    expect(validateUpload(file('hw.pdf', 'application/pdf', 10 * MB + 1), 'homework')).toContain('10MB')
    expect(validateUpload(file('hw.docx', 'application/msword', 100), 'homework')).not.toBeNull()
    expect(validateUpload(file('hw.png', 'image/png', 1024), 'homework')).toBeNull()
  })

  it('空文件与错误提示；规则/HINT/ACCEPT 一致', () => {
    expect(validateUpload(null as any, 'logo')).toBeTruthy()
    expect(uploadError(null, 'pdf')).toBeTruthy()
    expect(uploadError(file('a.pdf', 'application/pdf', 10), 'pdf')).toBeNull()
    for (const k of ['logo', 'ppt', 'homework', 'image', 'pdf'] as const) {
      expect(UPLOAD_RULES[k]).toBeTruthy()
      expect(UPLOAD_ACCEPT[k].length).toBeGreaterThan(0)
      expect(UPLOAD_HINT[k]).toMatch(/MB/)
    }
  })
})
