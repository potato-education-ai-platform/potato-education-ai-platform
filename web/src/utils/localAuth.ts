import type { AuthRole } from '@/data/accounts'

// 仅用于单文件前端的本地登录体验：账号资料保存在当前浏览器 localStorage，
// 密码只存 SHA-256 摘要。它不构成真实的服务端认证或权限隔离；真实登录须接入后端。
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

export async function readLocalAccount(role: AuthRole): Promise<LocalAccount | null> {
  try {
    const raw = localStorage.getItem(KEY_PREFIX + role)
    if (raw) {
      const saved = JSON.parse(raw) as Partial<LocalAccount>
      if (saved && typeof saved.account === 'string' && typeof saved.passwordHash === 'string') {
        return { account: saved.account, name: saved.name || saved.account, passwordHash: saved.passwordHash, updatedAt: saved.updatedAt || '' }
      }
    }
  } catch (e) { /* 本地存储不可用时退回默认管理员账号 */ }
  const seed = DEFAULT_ACCOUNTS[role]
  if (seed) {
    return { account: seed.account, name: seed.name, passwordHash: await hashPassword(seed.password), updatedAt: '' }
  }
  return null
}

export async function saveLocalAccount(role: AuthRole, account: string, name: string, password: string): Promise<void> {
  const record: LocalAccount = {
    account: account.trim(),
    name: name.trim(),
    passwordHash: await hashPassword(password),
    updatedAt: new Date().toISOString()
  }
  localStorage.setItem(KEY_PREFIX + role, JSON.stringify(record))
}

export async function verifyLocalAccount(role: AuthRole, account: string, password: string): Promise<'ok' | 'missing' | 'bad'> {
  const saved = await readLocalAccount(role)
  if (!saved) return 'missing'
  const hash = await hashPassword(password)
  if (saved.account.trim().toLowerCase() !== account.trim().toLowerCase()) return 'bad'
  return saved.passwordHash === hash ? 'ok' : 'bad'
}

export function hasCustomLocalAccount(role: AuthRole): boolean {
  try { return !!localStorage.getItem(KEY_PREFIX + role) } catch (e) { return false }
}
