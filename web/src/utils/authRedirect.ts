import { homeForRole, type AuthRole } from '@/data/accounts'
import { SCREENS } from '@/data/screens'

// 登录后回跳只允许进入当前角色自己的站内工作台路由（以 SCREENS 白名单精确匹配）：
// 拒绝外链、协议相对地址、目录穿越（含百分号编码变体）、反斜杠、控制字符与公共页。
function normalizePathname(pathname: string): string {
  return pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname
}

function hasDotSegments(pathname: string): boolean {
  return pathname.split('/').some(function (seg) { return seg === '.' || seg === '..' })
}

export function safeRedirectForRole(raw: unknown, role: AuthRole): string {
  const fallback = homeForRole(role)
  if (typeof raw !== 'string') return fallback
  const value = raw.trim()
  if (!value || value.length > 512) return fallback
  // 只接受站内绝对路径：单斜杠开头；拒绝协议相对 //、反斜杠（浏览器会把 /\ 当 //）、控制字符。
  if (value.charAt(0) !== '/' || value.startsWith('//') || value.includes('\\')) return fallback
  if (/[\u0000-\u001f\u007f]/.test(value)) return fallback
  const pathPart = value.split(/[?#]/, 1)[0] || ''
  if (!pathPart || pathPart.charAt(0) !== '/' || pathPart.startsWith('//')) return fallback
  // 工作台路由均为字面 ASCII 路径：路径部分出现空白、反斜杠、点段或任何百分号编码一律回退，
  // 从根上排除 .. / %2e%2e / %2f / %5c 等编码穿越变体。
  if (/\s/.test(pathPart) || pathPart.includes('\\') || pathPart.includes('%') || hasDotSegments(pathPart)) return fallback
  const pathname = normalizePathname(pathPart)
  // 精确命中当前角色名下已在 SCREENS 登记的工作台路由，杜绝跨端、公共页或未知路径。
  const allowed = SCREENS.some(function (screen) { return screen.role === role && screen.path === pathname })
  return allowed ? value : fallback
}
