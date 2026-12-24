import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  authProvider, loadDemoAccounts, bootstrapAuth, appLogout
} from '@/api/auth'
import {
  verifyLocalAccount, saveLocalAccount, updateLocalAccount, readLocalAccount, hasCustomLocalAccount,
  validatePasswordPair, validatePasswordRules, passwordRuleError, validateAccountFields,
  isBuiltinInitialPassword, LocalAuthValidationError, LocalAuthStorageError, DEFAULT_ACCOUNTS,
  MIN_PASSWORD_LENGTH
} from '@/utils/localAuth'
import { DEMO_ACCOUNTS, DEMO_INITIAL_PASSWORDS } from '@/utils/demoAccounts'
import { useSession } from '@/stores/session'
import { createPinia, setActivePinia } from 'pinia'

const INITIAL = ['123456', '12345678', '1234567', 'admin12345']
const NEW_PW = 'Strong#Pass2026'

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  const pinia = createPinia()
  setActivePinia(pinia)
})

describe('演示账号与 localAuth 基础', () => {
  it('内置四端账号：admin 初始密码提升为 admin12345（>=6 位），loadDemoAccounts 列出 4 端', async () => {
    expect(DEMO_ACCOUNTS.student).toMatchObject({ account: 'STU12345', password: '123456', name: '马小薯' })
    expect(DEMO_ACCOUNTS.teacher).toMatchObject({ account: 'TEA12345', password: '12345678' })
    expect(DEMO_ACCOUNTS.parent).toMatchObject({ account: 'PAR12345', password: '1234567' })
    expect(DEMO_ACCOUNTS.admin).toMatchObject({ account: 'admin', password: 'admin12345' })
    expect(DEMO_ACCOUNTS.admin.password.length).toBeGreaterThanOrEqual(6)
    expect(DEMO_INITIAL_PASSWORDS).toEqual(expect.arrayContaining(['123456', '12345678', '1234567', 'admin12345']))
    expect(authProvider.isDemo).toBe(true)
    const list = await loadDemoAccounts()
    expect(list.length).toBe(4)
    expect(list.map((a) => a.role).sort()).toEqual(['admin', 'parent', 'student', 'teacher'])
    for (const p of INITIAL) expect(isBuiltinInitialPassword(p)).toBe(true)
    expect(isBuiltinInitialPassword('12345')).toBe(false)
    expect(isBuiltinInitialPassword('Strong#Pass2026')).toBe(false)
    expect(DEFAULT_ACCOUNTS.admin.account).toBe('admin')
  })

  it('账号 / 名称 / 密码校验返回字段与中文提示', () => {
    expect(validateAccountFields('ab', '名字')).toContain('至少')
    expect(validateAccountFields('has space', '名字')).toContain('空格')
    expect(validateAccountFields('a'.repeat(41), '名字')).toContain('40')
    expect(validateAccountFields('valid-acc', '')).toContain('姓名')
    expect(validateAccountFields('valid-acc', '名'.repeat(31))).toContain('30')
    expect(validateAccountFields('valid-acc', '名字')).toBeNull()
    expect(validatePasswordPair('', '')).toContain('请设置')
    expect(validatePasswordPair('abc', 'abc')).toContain(String(MIN_PASSWORD_LENGTH))
    expect(validatePasswordPair('a'.repeat(65), 'a'.repeat(65))).toContain('64')
    expect(validatePasswordPair('abcdef', 'abcdefg')).toContain('不一致')
    expect(validatePasswordPair(NEW_PW, NEW_PW)).toBeNull()
    for (const p of INITIAL) {
      const e1 = passwordRuleError(p, p)
      expect(e1).toMatchObject({ field: 'password' })
      expect(e1?.message).toContain('初始密码')
      expect(validatePasswordRules(p, p)).not.toBeNull()
      expect(validatePasswordPair(p, p)).not.toBeNull()
    }
    expect(passwordRuleError(NEW_PW, 'other')).toMatchObject({ field: 'confirm' })
    expect(validatePasswordRules(NEW_PW, 'other')).toContain('不一致')
  })
})

describe('首次登录 / 改密 / 改密后原初始密码失效（M0-3）', () => {
  it('四端初始密码登录返回 first-login，不写入本地账号记录', async () => {
    for (const role of ['student', 'teacher', 'parent', 'admin'] as const) {
      const info = DEMO_ACCOUNTS[role]
      const res = await authProvider.login(role, info.account, info.password)
      expect(res.status).toBe('first-login')
      expect(res.name).toBe(info.name)
      expect(res.account).toBe(info.account)
      expect(hasCustomLocalAccount(role)).toBe(false)
      expect(localStorage.getItem('mpe-local-account-v1:' + role)).toBeNull()
    }
  })

  it('错误密码 / 未知账号 / 空输入返回 bad，不暴露明文与存储', async () => {
    expect((await authProvider.login('student', 'STU12345', 'wrong-pass')).status).toBe('bad')
    expect((await authProvider.login('student', 'NO_SUCH', '123456')).status).toBe('bad')
    expect((await authProvider.login('student', 'STU12345', '')).status).toBe('bad')
    expect((await authProvider.login('teacher', 'TEA12345', '123456')).status).toBe('bad')
    expect((await authProvider.login('admin', 'admin', '12345')).status).toBe('bad')
    expect((await authProvider.login('bogus' as any, 'x', '123456')).status).toBe('bad')
    expect(localStorage.length).toBe(0)
  })

  it('changePassword 拒绝任何内置初始密码（含 admin12345）：字段 password、不保存', async () => {
    for (const bad of INITIAL) {
      const res = await authProvider.changePassword('student', { account: 'STU12345', name: '马小薯', password: bad, confirmPassword: bad })
      expect(res.ok).toBe(false)
      expect(res.field).toBe('password')
      expect(res.message).toContain('初始密码')
      expect(hasCustomLocalAccount('student')).toBe(false)
      expect(localStorage.getItem('mpe-local-account-v1:student')).toBeNull()
    }
    // 其他角色同样拒绝所有内置初始密码
    for (const role of ['teacher', 'parent', 'admin'] as const) {
      const res = await authProvider.changePassword(role, { account: 'acc-' + role, name: '名字', password: 'admin12345', confirmPassword: 'admin12345' })
      expect(res.ok).toBe(false)
      expect(res.field).toBe('password')
      expect(hasCustomLocalAccount(role)).toBe(false)
    }
    // 低长度 / 不一致 / 空密码字段级拒绝
    expect(await authProvider.changePassword('student', { account: 'STU12345', name: '马小薯', password: '12345', confirmPassword: '12345' })).toMatchObject({ ok: false, field: 'password' })
    expect(await authProvider.changePassword('student', { account: 'STU12345', name: '马小薯', password: NEW_PW, confirmPassword: NEW_PW + 'x' })).toMatchObject({ ok: false, field: 'confirm' })
    expect(await authProvider.changePassword('student', { account: 'STU12345', name: '马小薯', password: '', confirmPassword: '' })).toMatchObject({ ok: false, field: 'password' })
    // 账号 / 名称字段错误
    expect(await authProvider.changePassword('student', { account: 'ab', name: '马小薯', password: NEW_PW, confirmPassword: NEW_PW })).toMatchObject({ ok: false, field: 'account' })
    expect(await authProvider.changePassword('student', { account: 'STU12345', name: '   ', password: NEW_PW, confirmPassword: NEW_PW })).toMatchObject({ ok: false, field: 'name' })
    expect(hasCustomLocalAccount('student')).toBe(false)
  })

  it('合法新密码保存成功；localStorage 只存摘要不含明文；原初始密码失效、新密码可登录', async () => {
    const res = await authProvider.changePassword('student', { account: 'STU12345', name: '马小薯', password: NEW_PW, confirmPassword: NEW_PW })
    expect(res.ok).toBe(true)
    expect(hasCustomLocalAccount('student')).toBe(true)
    const raw = localStorage.getItem('mpe-local-account-v1:student') || ''
    expect(raw.length).toBeGreaterThan(20)
    expect(raw).not.toContain(NEW_PW)
    expect(raw).not.toContain('"password"')
    const record = JSON.parse(raw)
    expect(record.passwordHash).toMatch(/^[0-9a-f]{64}$/)
    expect(record.account).toBe('STU12345')
    // 原初始密码失效
    expect((await authProvider.login('student', 'STU12345', '123456')).status).toBe('bad')
    // 新密码可登录（不再 first-login）
    const ok = await authProvider.login('student', 'STU12345', NEW_PW)
    expect(ok.status).toBe('ok')
    expect(ok.name).toBe('马小薯')
    // 其他角色不受影响，仍是 first-login
    expect((await authProvider.login('teacher', 'TEA12345', '12345678')).status).toBe('first-login')
    // localAuth 底层校验一致
    expect(await verifyLocalAccount('student', 'stu12345', NEW_PW)).toBe('ok')
    expect(await verifyLocalAccount('student', 'STU12345', '123456')).toBe('bad')
  })

  it('四端分别改密后旧初始密码均失效', async () => {
    for (const role of ['student', 'teacher', 'parent', 'admin'] as const) {
      const info = DEMO_ACCOUNTS[role]
      const np = 'New@' + role + '2026'
      expect((await authProvider.changePassword(role, { account: info.account, name: info.name, password: np, confirmPassword: np })).ok).toBe(true)
      expect((await authProvider.login(role, info.account, info.password)).status).toBe('bad')
      expect((await authProvider.login(role, info.account, np)).status).toBe('ok')
    }
  })

  it('updateAccount（账号设置）：留空保持密码；修改密码拒绝内置初始密码；改后旧密码失效', async () => {
    // 尚未首次设置：updateAccount 失败且不建号
    const before = await authProvider.updateAccount('teacher', { account: 'TEA12345', name: '王老师' })
    expect(before.ok).toBe(false)
    expect(hasCustomLocalAccount('teacher')).toBe(false)
    // 首次设置合法密码
    expect((await authProvider.changePassword('teacher', { account: 'TEA12345', name: '王老师', password: NEW_PW, confirmPassword: NEW_PW })).ok).toBe(true)
    // 只改显示名称（密码留空）：密码不变
    const renamed = await authProvider.updateAccount('teacher', { account: 'TEA12345', name: '王小明老师', password: '', confirmPassword: '' })
    expect(renamed.ok).toBe(true)
    expect((await authProvider.login('teacher', 'TEA12345', NEW_PW)).status).toBe('ok')
    expect((await readLocalAccount('teacher'))?.name).toBe('王小明老师')
    // 改成内置初始密码被拒，字段 password
    const bad = await authProvider.updateAccount('teacher', { account: 'TEA12345', name: '王老师', password: 'admin12345', confirmPassword: 'admin12345' })
    expect(bad).toMatchObject({ ok: false, field: 'password' })
    expect((await authProvider.login('teacher', 'TEA12345', NEW_PW)).status).toBe('ok')
    // 合法修改密码 + 账号
    const NEW_PW2 = 'Another#Pass2027'
    const changed = await authProvider.updateAccount('teacher', { account: 'TEA99999', name: '王老师', password: NEW_PW2, confirmPassword: NEW_PW2 })
    expect(changed.ok).toBe(true)
    expect((await authProvider.login('teacher', 'TEA99999', NEW_PW)).status).toBe('bad')
    expect((await authProvider.login('teacher', 'TEA99999', NEW_PW2)).status).toBe('ok')
    // 不一致 / 长度错误字段 confirm / password
    expect(await authProvider.updateAccount('teacher', { account: 'TEA99999', name: '王老师', password: 'Abcdef1!', confirmPassword: 'Abcdef2!' })).toMatchObject({ ok: false, field: 'confirm' })
    expect(await authProvider.updateAccount('teacher', { account: 'TEA99999', name: '王老师', password: '123', confirmPassword: '123' })).toMatchObject({ ok: false, field: 'password' })
    // D-19：账号留空 / 仅空格表示保持当前账号，不再报错
    expect(await authProvider.updateAccount('teacher', { account: '', name: '王老师' })).toMatchObject({ ok: true })
    expect((await readLocalAccount('teacher'))?.account).toBe('TEA99999')
    expect(await authProvider.updateAccount('teacher', { account: ' ', name: '王老师' })).toMatchObject({ ok: true })
    expect((await readLocalAccount('teacher'))?.account).toBe('TEA99999')
  })

  it('D-19 updateAccount：账号留空/空格沿用当前账号；非空非法账号仍报错；留空可改显示名与密码且旧密码失效', async () => {
    // 首次设置教师账号 TEA12345（首次设置仍必填账号）
    expect((await authProvider.changePassword('teacher', { account: 'TEA12345', name: '王老师', password: NEW_PW, confirmPassword: NEW_PW })).ok).toBe(true)
    // account 为 '' / 仅空格 / 缺省：均保持当前账号 TEA12345
    expect(await authProvider.updateAccount('teacher', { account: '', name: '王老师甲' })).toMatchObject({ ok: true })
    expect(await readLocalAccount('teacher')).toMatchObject({ account: 'TEA12345', name: '王老师甲' })
    expect((await authProvider.login('teacher', 'TEA12345', NEW_PW)).status).toBe('ok')
    expect(await authProvider.updateAccount('teacher', { account: '   ', name: '王老师乙' })).toMatchObject({ ok: true })
    expect(await readLocalAccount('teacher')).toMatchObject({ account: 'TEA12345', name: '王老师乙' })
    expect(await authProvider.updateAccount('teacher', { name: '王老师丙' })).toMatchObject({ ok: true })
    expect(await readLocalAccount('teacher')).toMatchObject({ account: 'TEA12345', name: '王老师丙' })
    // 非空非法账号（过短 / 含空格 / 超 40）仍字段级报错且不写盘
    const beforeBad = localStorage.getItem('mpe-local-account-v1:teacher')
    for (const bad of ['ab', 'has space', 'a'.repeat(41)]) {
      expect(await authProvider.updateAccount('teacher', { account: bad, name: '王老师丙' })).toMatchObject({ ok: false, field: 'account' })
    }
    expect(localStorage.getItem('mpe-local-account-v1:teacher')).toBe(beforeBad)
    // 留空账号改密码成功；旧密码失效、新密码可登录，账号仍为 TEA12345
    const NEW_PW2 = 'Another#Pass2027'
    expect(await authProvider.updateAccount('teacher', { account: '', name: '王老师丁', password: NEW_PW2, confirmPassword: NEW_PW2 })).toMatchObject({ ok: true })
    expect((await readLocalAccount('teacher'))?.account).toBe('TEA12345')
    expect((await authProvider.login('teacher', 'TEA12345', NEW_PW)).status).toBe('bad')
    const relogin = await authProvider.login('teacher', 'TEA12345', NEW_PW2)
    expect(relogin.status).toBe('ok')
    expect(relogin.name).toBe('王老师丁')
    // 底层 localAuth：空白沿用原账号；非空非法报 field account；显示名称仍校验；未建号时不得静默建号
    await updateLocalAccount('teacher', '', '王老师戊')
    expect(await readLocalAccount('teacher')).toMatchObject({ account: 'TEA12345', name: '王老师戊' })
    await expect(updateLocalAccount('teacher', 'ab', '王老师戊')).rejects.toMatchObject({ field: 'account' })
    await expect(updateLocalAccount('teacher', 'has space', '王老师戊')).rejects.toMatchObject({ field: 'account' })
    await expect(updateLocalAccount('teacher', 'a'.repeat(41), '王老师戊')).rejects.toMatchObject({ field: 'account' })
    await expect(updateLocalAccount('teacher', '', '   ')).rejects.toMatchObject({ field: 'name' })
    await expect(updateLocalAccount('parent', '', '家长')).rejects.toBeInstanceOf(LocalAuthValidationError)
    // 首次设置 saveLocalAccount 账号必填保持
    await expect(saveLocalAccount('student', '', '名', NEW_PW)).rejects.toMatchObject({ field: 'account' })
    await expect(saveLocalAccount('student', '  ', '名', NEW_PW)).rejects.toMatchObject({ field: 'account' })
    // 首次改密 changePassword 账号必填与校验不变
    expect(await authProvider.changePassword('student', { account: '', name: '马小薯', password: NEW_PW, confirmPassword: NEW_PW })).toMatchObject({ ok: false, field: 'account' })
  })

  it('底层 localAuth：saveLocalAccount/updateLocalAccount 抛 LocalAuthValidationError 并带字段', async () => {
    await expect(saveLocalAccount('student', 'ab', '名', NEW_PW)).rejects.toBeInstanceOf(LocalAuthValidationError)
    try {
      await saveLocalAccount('student', 'ab', '名', NEW_PW)
    } catch (e: any) {
      expect(e.field).toBe('account')
    }
    try {
      await saveLocalAccount('student', 'STU12345', '', NEW_PW)
    } catch (e: any) {
      expect(e.field).toBe('name')
    }
    await expect(saveLocalAccount('student', 'STU12345', '马小薯', 'admin12345')).rejects.toMatchObject({ field: 'password' })
    expect(hasCustomLocalAccount('student')).toBe(false)
    await expect(saveLocalAccount('bogus' as any, 'valid', '名', NEW_PW)).rejects.toBeInstanceOf(LocalAuthValidationError)
    await saveLocalAccount('student', 'STU12345', '马小薯', NEW_PW)
    await updateLocalAccount('student', 'STU12345', '马小薯2')
    expect((await verifyLocalAccount('student', 'STU12345', NEW_PW))).toBe('ok')
    await expect(updateLocalAccount('teacher', 'TEA12345', '王老师', NEW_PW)).rejects.toBeInstanceOf(LocalAuthValidationError)
  })

  it('本地存储不可用写入时抛出 LocalAuthStorageError', async () => {
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(function () { throw new Error('QuotaExceeded') })
    try {
      await expect(saveLocalAccount('student', 'STU12345', '马小薯', NEW_PW)).rejects.toBeInstanceOf(LocalAuthStorageError)
    } finally {
      spy.mockRestore()
    }
  })

  it('损坏的本地记录按未设置处理，不锁死登录', async () => {
    localStorage.setItem('mpe-local-account-v1:student', '{broken json')
    expect(hasCustomLocalAccount('student')).toBe(false)
    expect((await authProvider.login('student', 'STU12345', '123456')).status).toBe('first-login')
  })

  it('fetchProfile 本地读取已保存账号显示名称；appLogout 清理会话', async () => {
    expect(await authProvider.fetchProfile('student')).toMatchObject({ name: '马小薯', account: 'STU12345' })
    await authProvider.changePassword('student', { account: 'STU12345', name: '马小薯同学', password: NEW_PW, confirmPassword: NEW_PW })
    expect(await authProvider.fetchProfile('student')).toEqual({ name: '马小薯同学', account: 'STU12345' })
    const session = useSession()
    expect(session.signIn('student')).toBe(true)
    expect(session.authedRole).toBe('student')
    await appLogout()
    expect(session.authedRole).toBe('')
    expect(sessionStorage.getItem('mpe-authed-role')).toBeNull()
    // demo 模式 bootstrapAuth 不改变会话
    session.signIn('teacher')
    await bootstrapAuth()
    expect(session.authedRole).toBe('teacher')
  })

  it('D-17 演示模式新密码不能与当前密码相同：拒绝且不写盘，换其它强密码成功，账号/名称仍可改', async () => {
    expect((await authProvider.changePassword('student', { account: 'STU12345', name: '马小薯', password: NEW_PW, confirmPassword: NEW_PW })).ok).toBe(true)
    const before = localStorage.getItem('mpe-local-account-v1:student')
    expect(before).toBeTruthy()
    // 通过 API 再次把密码设为当前密码：被拒 field password，保存内容不变
    const same = await authProvider.updateAccount('student', { account: 'STU12345', name: '马小薯', password: NEW_PW, confirmPassword: NEW_PW })
    expect(same.ok).toBe(false)
    expect(same.field).toBe('password')
    expect(same.message).toContain('当前密码')
    expect(localStorage.getItem('mpe-local-account-v1:student')).toBe(before)
    expect((await authProvider.login('student', 'STU12345', NEW_PW)).status).toBe('ok')
    // 底层 localAuth 同样拒绝且不写盘
    await expect(updateLocalAccount('student', 'STU12345', '马小薯', NEW_PW)).rejects.toMatchObject({ field: 'password' })
    expect(localStorage.getItem('mpe-local-account-v1:student')).toBe(before)
    // 改成另一个强密码成功；旧密码失效、新密码可登录并返回实际账号
    const ANOTHER_PW = 'Another#Pass2027'
    const changed = await authProvider.updateAccount('student', { account: 'STU12345', name: '马小薯', password: ANOTHER_PW, confirmPassword: ANOTHER_PW })
    expect(changed.ok).toBe(true)
    expect((await authProvider.login('student', 'STU12345', NEW_PW)).status).toBe('bad')
    const relogin = await authProvider.login('student', 'STU12345', ANOTHER_PW)
    expect(relogin.status).toBe('ok')
    expect(relogin.account).toBe('STU12345')
    // 账号 / 名称修改仍成功（密码留空保持当前密码）
    const renamed = await authProvider.updateAccount('student', { account: 'STU99999', name: '马小薯同学' })
    expect(renamed.ok).toBe(true)
    const after = await authProvider.login('student', 'STU99999', ANOTHER_PW)
    expect(after.status).toBe('ok')
    expect(after.account).toBe('STU99999')
    expect((await readLocalAccount('student'))?.name).toBe('马小薯同学')
    expect(await authProvider.fetchProfile('student')).toMatchObject({ name: '马小薯同学', account: 'STU99999' })
  })

  it('demo updateAccount 的 confirmPassword 缺省语义与生产一致：仅 password 可改密，仅 confirm 报 field password', async () => {
    expect((await authProvider.changePassword('student', { account: 'STU12345', name: '马小薯', password: NEW_PW, confirmPassword: NEW_PW })).ok).toBe(true)
    const ONLY_PW = 'OnlyNew#Pass2027'
    // 仅传 password（不传 confirmPassword）：视为两次一致，改密成功
    const changed = await authProvider.updateAccount('student', { account: 'STU12345', name: '马小薯', password: ONLY_PW })
    expect(changed.ok).toBe(true)
    expect((await authProvider.login('student', 'STU12345', NEW_PW)).status).toBe('bad')
    expect((await authProvider.login('student', 'STU12345', ONLY_PW)).status).toBe('ok')
    // 仅传 confirmPassword（不传 password）：field password 请设置登录密码，密码保持不变
    const onlyConfirm = await authProvider.updateAccount('student', { account: 'STU12345', name: '马小薯', confirmPassword: 'Another#Pass2028' })
    expect(onlyConfirm.ok).toBe(false)
    expect(onlyConfirm.field).toBe('password')
    expect(onlyConfirm.message).toBe('请设置登录密码。')
    expect((await authProvider.login('student', 'STU12345', ONLY_PW)).status).toBe('ok')
    // 原显式传 confirm 的合法改密仍成功
    const BOTH_PW = 'Both#Pass2029'
    expect((await authProvider.updateAccount('student', { account: 'STU12345', name: '马小薯', password: BOTH_PW, confirmPassword: BOTH_PW })).ok).toBe(true)
    expect((await authProvider.login('student', 'STU12345', BOTH_PW)).status).toBe('ok')
  })
})
