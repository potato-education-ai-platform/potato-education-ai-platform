import type { AuthRole } from '@/data/accounts'

// 仅用于单文件本地登录体验：账号资料保存在当前浏览器 localStorage，
// 密码只存 SHA-256 摘要。它不构成真实的服务端认证或权限隔离；真实上线必须接入后端认证。
export interface LocalAccount {
  account: string
  name: string
  passwordHash: string
  updatedAt: string
}

const KEY_PREFIX = 'mpe-local-account-v1:'
export const DEFAULT_ACCOUNTS: Record<AuthRole, { account: string; password: string; name: string }> = {
  student: { account: 'STU12345', password: '123456', name: '马小薯' },
  teacher: { account: 'TEA12345', password: '12345678', name: '王老师' },
  parent: { account: 'PAR12345', password: '1234567', name: '马妈妈' },
  admin: { account: 'admin', password: '12345', name: '张校长' }
}

export const MIN_PASSWORD_LENGTH = 6
export const MAX_PASSWORD_LENGTH = 64
export const MAX_ACCOUNT_LENGTH = 40
export const MAX_NAME_LENGTH = 30

export class LocalAuthValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'LocalAuthValidationError'
  }
}

export class LocalAuthStorageError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'LocalAuthStorageError'
  }
}

function storageKey(role: AuthRole): string {
  return KEY_PREFIX + role
}

function fallbackHash(text: string): string {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) }
  return 'fnv1a:' + (h >>> 0).toString(16)
}

async function hashPassword(password: string): Promise<string> {
  const data = new TextEncoder().encode('mpe-edu-local:' + password)
  try {
    const buf = await crypto.subtle.digest('SHA-256', data)
    return Array.from(new Uint8Array(buf)).map(function (b) { return b.toString(16).padStart(2, '0') }).join('')
  } catch (e) {
    return fallbackHash(new TextDecoder().decode(data))
  }
}

export function normalizeAccount(value: string): string {
  return value.trim()
}

export function normalizeDisplayName(value: string): string {
  return value.trim().slice(0, MAX_NAME_LENGTH)
}

export function validateAccountFields(account: string, name: string): string | null {
  const acc = normalizeAccount(account)
  const display = name.trim()
  if (acc.length < 3) return '账号至少需要 3 个字符。'
  if (acc.length > MAX_ACCOUNT_LENGTH) return '账号不能超过 ' + MAX_ACCOUNT_LENGTH + ' 个字符。'
  if (/\s/.test(acc)) return '账号不能包含空格。'
  if (display.length < 1) return '请填写姓名或显示名称。'
  if (display.length > MAX_NAME_LENGTH) return '显示名称不能超过 ' + MAX_NAME_LENGTH + ' 个字符。'
  return null
}

export function validatePasswordPair(password: string, confirmPassword: string): string | null {
  if (!password) return '请设置登录密码。'
  if (password.length < MIN_PASSWORD_LENGTH) return '登录密码至少需要 ' + MIN_PASSWORD_LENGTH + ' 位。'
  if (password.length > MAX_PASSWORD_LENGTH) return '登录密码不能超过 ' + MAX_PASSWORD_LENGTH + ' 位。'
  if (password !== confirmPassword) return '两次输入的密码不一致。'
  return null
}

function isPlausibleHash(value: unknown): value is string {
  return typeof value === 'string' && /^(?:[0-9a-f]{64}|fnv1a:[0-9a-f]{1,8})$/.test(value)
}

// 只读取格式有效的已保存记录；损坏 JSON、缺字段、空账号、畸形摘要都按“无有效记录”处理（回退内置账号，不锁死用户）。
function readStoredAccount(role: AuthRole): LocalAccount | null {
  try {
    const raw = localStorage.getItem(storageKey(role))
    if (!raw || raw.length > 4096) return null
    const saved = JSON.parse(raw) as Partial<LocalAccount> | null
    if (!saved || typeof saved !== 'object') return null
    if (typeof saved.account !== 'string' || !isPlausibleHash(saved.passwordHash)) return null
    const account = saved.account.trim()
    if (!account) return null
    const name = typeof saved.name === 'string' && saved.name.trim() ? saved.name.trim().slice(0, MAX_NAME_LENGTH) : account
    const updatedAt = typeof saved.updatedAt === 'string' ? saved.updatedAt : ''
    return { account, name, passwordHash: saved.passwordHash, updatedAt }
  } catch (e) {
    return null
  }
}

function writeStoredAccount(role: AuthRole, record: LocalAccount): void {
  try {
    localStorage.setItem(storageKey(role), JSON.stringify(record))
  } catch (e) {
    throw new LocalAuthStorageError('账号保存失败：浏览器本地存储不可用或空间不足，请检查隐私设置后重试。')
  }
}

export async function readLocalAccount(role: AuthRole): Promise<LocalAccount | null> {
  const saved = readStoredAccount(role)
  if (saved) return saved
  const seed = DEFAULT_ACCOUNTS[role]
  if (seed) {
    return { account: seed.account, name: seed.name, passwordHash: await hashPassword(seed.password), updatedAt: '' }
  }
  return null
}

export async function saveLocalAccount(role: AuthRole, account: string, name: string, password: string): Promise<void> {
  if (!DEFAULT_ACCOUNTS[role]) throw new LocalAuthValidationError('不支持的账号身份。')
  const fieldError = validateAccountFields(account, name)
  if (fieldError) throw new LocalAuthValidationError(fieldError)
  const passwordError = validatePasswordPair(password, password)
  if (passwordError) throw new LocalAuthValidationError(passwordError)
  const record: LocalAccount = {
    account: normalizeAccount(account),
    name: normalizeDisplayName(name),
    passwordHash: await hashPassword(password),
    updatedAt: new Date().toISOString()
  }
  writeStoredAccount(role, record)
}

// 修改账号或显示名称时保留原密码摘要；只有显式传入非空 newPassword 时才重算摘要。
// 必须已有格式有效的本机账号记录，否则抛出校验错误（不会用内置默认密码摘要悄悄建号）。
export async function updateLocalAccount(role: AuthRole, account: string, name: string, newPassword?: string): Promise<void> {
  const fieldError = validateAccountFields(account, name)
  if (fieldError) throw new LocalAuthValidationError(fieldError)
  const existing = readStoredAccount(role)
  if (!existing) throw new LocalAuthValidationError('尚未设置本机账号，请先完成首次账号设置。')
  let passwordHash = existing.passwordHash
  if (typeof newPassword === 'string' && newPassword.length > 0) {
    const passwordError = validatePasswordPair(newPassword, newPassword)
    if (passwordError) throw new LocalAuthValidationError(passwordError)
    passwordHash = await hashPassword(newPassword)
  }
  writeStoredAccount(role, {
    account: normalizeAccount(account),
    name: normalizeDisplayName(name),
    passwordHash,
    updatedAt: new Date().toISOString()
  })
}

export async function verifyLocalAccount(role: AuthRole, account: string, password: string): Promise<'ok' | 'missing' | 'bad'> {
  const saved = await readLocalAccount(role)
  if (!saved) return 'missing'
  const hash = await hashPassword(password)
  if (saved.account.trim().toLowerCase() !== normalizeAccount(account).toLowerCase()) return 'bad'
  return saved.passwordHash === hash ? 'ok' : 'bad'
}

// 仅当存在格式有效的自定义账号记录时为 true；损坏数据回退内置账号并重新走首次设置，避免半损坏状态跳过改密。
export function hasCustomLocalAccount(role: AuthRole): boolean {
  return readStoredAccount(role) !== null
}
