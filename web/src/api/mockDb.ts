// mockDb：演示 / mock 模式专用的本地持久化（localStorage 前缀 mpe-mock-db-v1:，不可用时回退内存）。
// 仅在 __USE_MOCK__ 分支被 registry / 页面动态载入，正式构建不打包。
// 约定：严禁写入 AI Key 明文、密码明文或任何真实凭据；各模块按命名空间读写自己的 key。

export const MOCK_DB_PREFIX = 'mpe-mock-db-v1:'

const memory = new Map<string, string>()

function storage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined' || !localStorage) return null
    return localStorage
  } catch (e) {
    return null
  }
}

function fullKey(key: string): string {
  return MOCK_DB_PREFIX + String(key)
}

export function mockDbGet<T>(key: string, fallback: T): T {
  const k = String(key)
  let raw: string | null = null
  if (memory.has(k)) raw = memory.get(k) as string
  else {
    const s = storage()
    if (s) {
      try { raw = s.getItem(fullKey(k)) } catch (e) { raw = null }
    }
  }
  if (raw === null || raw === undefined) return fallback
  try {
    return JSON.parse(raw) as T
  } catch (e) {
    return fallback
  }
}

export function mockDbSet(key: string, value: unknown): void {
  const k = String(key)
  let raw: string
  try { raw = JSON.stringify(value) } catch (e) { return }
  if (raw === undefined) raw = 'null'
  memory.set(k, raw)
  const s = storage()
  if (s) {
    try { s.setItem(fullKey(k), raw) } catch (e) { /* 配额不足 / 隐私模式：保留内存副本 */ }
  }
}

export function mockDbRemove(key: string): void {
  const k = String(key)
  memory.delete(k)
  const s = storage()
  if (s) {
    try { s.removeItem(fullKey(k)) } catch (e) { /* 忽略 */ }
  }
}

export function resetMockDb(): void {
  memory.clear()
  const s = storage()
  if (s) {
    try {
      const keys: string[] = []
      for (let i = 0; i < s.length; i++) {
        const k = s.key(i)
        if (k && k.indexOf(MOCK_DB_PREFIX) === 0) keys.push(k)
      }
      keys.forEach(function (k) { try { s.removeItem(k) } catch (e) { /* 忽略 */ } })
    } catch (e) { /* 忽略 */ }
  }
}
