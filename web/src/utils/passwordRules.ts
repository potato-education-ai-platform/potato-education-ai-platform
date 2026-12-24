// 生产环境可用的共享密码规则：不依赖演示账号模块，也不包含任何明文初始密码。
// 内置初始密码只以 SHA-256 摘要形式参与比对；环境缺少 Web Crypto 时跳过黑名单，由服务端兜底。
export const MIN_PASSWORD_LENGTH = 6
export const MAX_PASSWORD_LENGTH = 64

const MIN_LENGTH_MESSAGE = '登录密码至少需要 ' + MIN_PASSWORD_LENGTH + ' 位。'
const MAX_LENGTH_MESSAGE = '登录密码不能超过 ' + MAX_PASSWORD_LENGTH + ' 位。'
const MISMATCH_MESSAGE = '两次输入的密码不一致。'
const BUILTIN_INITIAL_MESSAGE = '新密码不能与内置初始密码相同，请设置只有你知道的新密码。'

// 四个内置初始密码的 SHA-256 摘要（只保存摘要，不保存明文）。
const BUILTIN_INITIAL_PASSWORD_SHA256: readonly string[] = [
  '8d969eef6ecad3c29a3a629280e686cf0c3f5d5a86aff3ca12020c923adc6c92',
  'ef797c8118f02dfb649607dd5d3f8c7623048c9c063d532cc95c5ed7a898a64f',
  '8bb0cf6eb9b17d0f7d22b456f121257dc1254e1f01665370476383ea776df414',
  '41e5653fc7aeb894026d6bb7b2db7f65902b454945fa8fd65a6327047b5277fb'
]

function toHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let out = ''
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0')
  return out
}

// 返回 null 表示当前环境无法计算摘要（例如缺少 crypto.subtle），调用方按“无法判定”降级。
async function sha256Hex(text: string): Promise<string | null> {
  try {
    const cryptoApi = typeof globalThis !== 'undefined' ? (globalThis as any).crypto : undefined
    const subtle = cryptoApi && cryptoApi.subtle
    if (!subtle || typeof subtle.digest !== 'function' || typeof TextEncoder === 'undefined') return null
    const data = new TextEncoder().encode(text)
    const digest = await subtle.digest('SHA-256', data)
    return toHex(digest as ArrayBuffer)
  } catch (e) {
    return null
  }
}

// 同步格式校验：空 / 过短 / 过长。黑名单与两次一致性需要异步校验，见 validateNewPassword。
export function passwordFormatError(password: string): string | null {
  const value = typeof password === 'string' ? password : ''
  if (!value) return '请设置登录密码。'
  if (value.length < MIN_PASSWORD_LENGTH) return MIN_LENGTH_MESSAGE
  if (value.length > MAX_PASSWORD_LENGTH) return MAX_LENGTH_MESSAGE
  return null
}

export const validatePasswordFormat = passwordFormatError

// 与内置初始密码比对（SHA-256）。无法计算摘要时视为不匹配，不抛异常。
export async function isBuiltinInitialPassword(password: string): Promise<boolean> {
  const value = typeof password === 'string' ? password : ''
  if (!value) return false
  const digest = await sha256Hex(value)
  if (!digest) return false
  return BUILTIN_INITIAL_PASSWORD_SHA256.indexOf(digest) !== -1
}

// 新密码校验：空 → 至少 6 位 → 不超过 64 位 → 内置初始密码黑名单 → 两次输入是否一致。
// confirmPassword 省略时不做一致性校验。
export async function validateNewPassword(
  password: string,
  confirmPassword?: string
): Promise<{ field: 'password' | 'confirm'; message: string } | null> {
  const formatError = passwordFormatError(password)
  if (formatError) return { field: 'password', message: formatError }
  if (await isBuiltinInitialPassword(password)) return { field: 'password', message: BUILTIN_INITIAL_MESSAGE }
  if (confirmPassword !== undefined && password !== confirmPassword) return { field: 'confirm', message: MISMATCH_MESSAGE }
  return null
}
