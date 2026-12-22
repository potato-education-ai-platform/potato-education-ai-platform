// AI 密钥与接口地址安全辅助：明文 Key 不落存储、不进日志、不回显。
export const AI_KEY_MASK = '••••••••'
// 本机模拟密钥的脱敏标记：不伪造任何真实密钥样式
export const AI_KEY_DEMO_MASK = '本机模拟'

/**
 * 密钥脱敏：8 位及以上显示「••••••••」+ 末 4 位，其余一律只显示「••••••••」。
 * 无论输入是否为空、是否过短，都不会回显任何明文字符。
 */
export function maskKey(key: string): string {
  const raw = typeof key === 'string' ? key.trim() : ''
  if (raw.length >= 8) return AI_KEY_MASK + raw.slice(-4)
  return AI_KEY_MASK
}

/**
 * 日志 / 诊断辅助：任何需要提及密钥的地方只输出脱敏值，绝不输出明文。
 */
export function neverLog(key: unknown): string {
  return typeof key === 'string' && key.trim() ? maskKey(key) : ''
}

/**
 * 校验 AI 接口地址：默认必须为 https://；仅本机调试允许 http://localhost、http://127.0.0.1、http://[::1]。
 * 合法返回 null，非法返回中文字段级错误（可直接展示在输入框下方）。
 */
export function validateAiBaseUrl(url: string): string | null {
  const raw = typeof url === 'string' ? url.trim() : ''
  if (!raw) return '请输入接口地址（以 https:// 开头）'
  if (/\s/.test(raw)) return '接口地址不能包含空格'
  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch (e) {
    return '接口地址格式不正确，请填写以 https:// 开头的完整地址'
  }
  const protocol = parsed.protocol.toLowerCase()
  const host = parsed.hostname.toLowerCase()
  const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]'
  if (parsed.username || parsed.password) return '接口地址不要包含账号或密码'
  if (protocol === 'https:') {
    if (!host) return '接口地址缺少主机名'
    return null
  }
  if (protocol === 'http:') {
    if (!isLocal) return '仅支持 https:// 接口地址（本机调试可使用 http://localhost 或 http://127.0.0.1）'
    return null
  }
  return '接口地址请使用 https://（本机调试可用 http://localhost 或 http://127.0.0.1）'
}
