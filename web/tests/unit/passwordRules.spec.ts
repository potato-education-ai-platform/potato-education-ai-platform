import { describe, it, expect, afterEach, vi } from 'vitest'
import {
  MIN_PASSWORD_LENGTH, MAX_PASSWORD_LENGTH, passwordFormatError, validatePasswordFormat,
  isBuiltinInitialPassword, validateNewPassword
} from '@/utils/passwordRules'

const BUILTIN = ['123456', '12345678', '1234567', 'admin12345']
const STRONG = 'Strong#Pass2026'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('共享密码规则（生产可用）', () => {
  it('常量与消息与现有页面一致', async () => {
    expect(MIN_PASSWORD_LENGTH).toBe(6)
    expect(MAX_PASSWORD_LENGTH).toBe(64)
    await expect(validateNewPassword('', '')).resolves.toEqual({ field: 'password', message: '请设置登录密码。' })
    await expect(validateNewPassword('abc', 'abc')).resolves.toEqual({ field: 'password', message: '登录密码至少需要 6 位。' })
    await expect(validateNewPassword('a'.repeat(65), 'a'.repeat(65))).resolves.toEqual({ field: 'password', message: '登录密码不能超过 64 位。' })
    await expect(validateNewPassword(STRONG, STRONG + 'x')).resolves.toEqual({ field: 'confirm', message: '两次输入的密码不一致。' })
  })

  it('同步格式校验：空 / 过短 / 过长 / 合法边界', () => {
    expect(passwordFormatError('')).toBe('请设置登录密码。')
    expect(passwordFormatError('12345')).toBe('登录密码至少需要 6 位。')
    expect(passwordFormatError('a'.repeat(64))).toBeNull()
    expect(passwordFormatError('a'.repeat(65))).toBe('登录密码不能超过 64 位。')
    expect(validatePasswordFormat('abcdef')).toBeNull()
    expect(validatePasswordFormat('')).toBe('请设置登录密码。')
  })

  it('四个内置初始密码均经 SHA-256 黑名单判定：字段 password 且提示含“初始密码”', async () => {
    for (const p of BUILTIN) {
      await expect(isBuiltinInitialPassword(p)).resolves.toBe(true)
      const err = await validateNewPassword(p, p)
      expect(err).toMatchObject({ field: 'password' })
      expect(err?.message).toContain('初始密码')
      const err2 = await validateNewPassword(p)
      expect(err2).toMatchObject({ field: 'password' })
      expect(err2?.message).toContain('初始密码')
      // 黑名单优先于两次一致性校验
      await expect(validateNewPassword(p, 'different-value')).resolves.toMatchObject({ field: 'password', message: expect.stringContaining('初始密码') })
    }
    await expect(isBuiltinInitialPassword(STRONG)).resolves.toBe(false)
    await expect(isBuiltinInitialPassword('12345')).resolves.toBe(false)
    await expect(isBuiltinInitialPassword('')).resolves.toBe(false)
  })

  it('强密码通过；confirmPassword 省略时不做一致性校验；confirm 为空时报不一致', async () => {
    await expect(validateNewPassword(STRONG, STRONG)).resolves.toBeNull()
    await expect(validateNewPassword(STRONG)).resolves.toBeNull()
    await expect(validateNewPassword(STRONG, '')).resolves.toEqual({ field: 'confirm', message: '两次输入的密码不一致。' })
    await expect(validateNewPassword('a'.repeat(64), 'a'.repeat(64))).resolves.toBeNull()
  })

  it('环境缺少 crypto.subtle 时按降级跳过黑名单，不抛异常', async () => {
    vi.stubGlobal('crypto', {})
    await expect(isBuiltinInitialPassword('123456')).resolves.toBe(false)
    await expect(validateNewPassword('123456', '123456')).resolves.toBeNull()
    // 格式校验仍生效
    await expect(validateNewPassword('', '')).resolves.toEqual({ field: 'password', message: '请设置登录密码。' })
    await expect(validateNewPassword('abc', 'abc')).resolves.toEqual({ field: 'password', message: '登录密码至少需要 6 位。' })
  })

  it('crypto.subtle.digest 抛错时同样降级，不向外抛异常', async () => {
    const subtle = { digest: vi.fn().mockRejectedValue(new Error('crypto unavailable')) }
    vi.stubGlobal('crypto', { subtle })
    await expect(isBuiltinInitialPassword('123456')).resolves.toBe(false)
    await expect(validateNewPassword('123456', '123456')).resolves.toBeNull()
    expect(subtle.digest).toHaveBeenCalled()
  })
})
