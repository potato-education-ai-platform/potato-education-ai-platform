// 本机浏览器持久化与本地文件导出工具：纯前端功能数据保存在 localStorage（项目数据仍由各自 mockDb / API 承担）。
// 仅保存非敏感数据；不用于凭据或 API Key。所有读取对损坏 JSON / 存储不可用做容错回退。

const PREFIX = 'mpe-local-v1:'

function safeStorage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null
    return localStorage
  } catch (e) { return null }
}

export function readLocal<T>(key: string, fallback: T): T {
  const store = safeStorage()
  if (!store) return fallback
  try {
    const raw = store.getItem(PREFIX + key)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as T
    return parsed === null || parsed === undefined ? fallback : parsed
  } catch (e) { return fallback }
}

export function writeLocal(key: string, value: unknown): boolean {
  const store = safeStorage()
  if (!store) return false
  try { store.setItem(PREFIX + key, JSON.stringify(value)); return true } catch (e) { return false }
}

export function removeLocal(key: string): void {
  const store = safeStorage()
  if (!store) return
  try { store.removeItem(PREFIX + key) } catch (e) { /* 忽略 */ }
}

export function updateLocal<T>(key: string, fallback: T, updater: (prev: T) => T): T {
  const prev = readLocal<T>(key, fallback)
  const next = updater(prev)
  writeLocal(key, next)
  return next
}

export function newLocalId(prefix = 'id'): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return prefix + '-' + crypto.randomUUID()
  } catch (e) { /* 回退 */ }
  return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8)
}

export function escapeHtml(value: unknown): string {
  return String(value === null || value === undefined ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

/** 触发本地文件下载（Blob + a[download]）；返回是否成功发起。 */
export function downloadBlob(filename: string, blob: Blob): boolean {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return false
  try {
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.rel = 'noopener'
    a.style.display = 'none'
    document.body.appendChild(a)
    a.click()
    window.setTimeout(function () {
      try { a.remove() } catch (e) { /* 忽略 */ }
      try { URL.revokeObjectURL(url) } catch (e) { /* 忽略 */ }
    }, 800)
    return true
  } catch (e) { return false }
}

export function downloadText(filename: string, text: string, mime = 'text/plain;charset=utf-8'): boolean {
  return downloadBlob(filename, new Blob([text], { type: mime }))
}

export function downloadHtml(filename: string, bodyHtml: string, title = '马铃薯教育'): boolean {
  const html = '<!doctype html>\n<html lang="zh-CN"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>' +
    escapeHtml(title) + '</title><style>body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;max-width:820px;margin:32px auto;padding:0 20px;color:#101728;line-height:1.7}h1{font-size:24px}h2{font-size:18px;margin-top:28px}table{width:100%;border-collapse:collapse;margin:12px 0}td,th{border:1px solid #d9dee8;padding:8px 10px;text-align:left;vertical-align:top}th{background:#f4f6fa}small{color:#5b6880}.meta{color:#5b6880}.badge{display:inline-block;padding:2px 8px;border-radius:99px;background:#eaf2ee;color:#1d5b45;font-size:12px}ul{padding-left:20px}@media print{body{margin:16px}}</style></head><body>' + bodyHtml + '</body></html>'
  return downloadText(filename, html, 'text/html;charset=utf-8')
}

export function downloadJson(filename: string, data: unknown): boolean {
  return downloadText(filename, JSON.stringify(data, null, 2), 'application/json;charset=utf-8')
}

/** 文件名安全化：移除路径分隔符与控制字符，保留中文与常用符号。 */
export function safeFilename(name: string, fallback = 'download'): string {
  const cleaned = String(name || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim().slice(0, 80)
  return cleaned || fallback
}
