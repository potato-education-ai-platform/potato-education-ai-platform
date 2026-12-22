// 家长端本机持久化辅助：孩子资料覆盖、监护人/邀请本地状态与手机号工具。
// 仅依赖 localStore（localStorage）纯前端持久化，不引入 mockDb。
import { readLocal, writeLocal } from '@/utils/localStore'

export interface ChildProfileOverride {
  name?: string
  school?: string
  klass?: string
}

export interface ChildLike {
  id: string
  name: string
  klass: string
  studentNo: string
  school: string
  avatar: string
}

export interface GuardianItem {
  id: string
  name: string
  avatar: string
  role: string
  roleTone: string
  phone: string
  primary: boolean
}

export interface GuardianInvite {
  id: string
  phoneMasked: string
  relation: string
  createdAt: string
  status: '待接受'
}

export const CHILD_PROFILE_KEY = 'parent.children.profile'
export const LOCAL_PROFILE_KEY = 'parent.profile'
export const GUARDIANS_PREFIX = 'parent.guardians.'
export const INVITES_PREFIX = 'parent.guardianInvites.'
export const FEES_SERVICES_KEY = 'parent.fees.services'
export const EDUCATION_READ_KEY = 'parent.education.read'
export const INVOICE_TITLE_KEY = 'parent.invoiceTitle'
export const FEEDBACK_KEY = 'parent.feedback'

function safeTrim(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

export function readChildProfileOverrides(): Record<string, ChildProfileOverride> {
  const raw = readLocal<Record<string, ChildProfileOverride>>(CHILD_PROFILE_KEY, {})
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  return raw
}

export function saveChildProfileOverride(childId: string, data: ChildProfileOverride): Record<string, ChildProfileOverride> {
  if (!childId) return readChildProfileOverrides()
  const all = readChildProfileOverrides()
  const next: Record<string, ChildProfileOverride> = { ...all }
  next[childId] = {
    name: safeTrim(data.name),
    school: safeTrim(data.school),
    klass: safeTrim(data.klass)
  }
  writeLocal(CHILD_PROFILE_KEY, next)
  return next
}

export function mergeChildProfile<T extends ChildLike>(child: T, overrides?: Record<string, ChildProfileOverride>): T {
  const map = overrides || readChildProfileOverrides()
  const o = map[child.id]
  if (!o) return child
  const name = safeTrim(o.name) || child.name
  const school = safeTrim(o.school) || child.school
  const klass = safeTrim(o.klass) || child.klass
  if (name === child.name && school === child.school && klass === child.klass) return child
  return {
    ...child,
    name: name,
    school: school,
    klass: klass,
    avatar: name.slice(0, 1) || child.avatar
  }
}

/** 把本机保存的孩子资料覆盖同步到 session.children（内存态）；刷新后由启动同步与进入页面时再次应用。 */
export function applyChildProfileOverrides(children: ChildLike[]): void {
  const map = readChildProfileOverrides()
  if (!Array.isArray(children)) return
  children.forEach(function (c) {
    const merged = mergeChildProfile(c, map)
    if (merged === c) return
    c.name = merged.name
    c.school = merged.school
    c.klass = merged.klass
    c.avatar = merged.avatar
  })
}

export function maskPhone(phone: string): string {
  const value = safeTrim(phone)
  const digits = value.replace(/\D/g, '')
  if (digits.length === 11) return digits.slice(0, 3) + '****' + digits.slice(7)
  return value
}

export function isValidMobile(phone: string): boolean {
  return /^1\d{10}$/.test(safeTrim(phone))
}

/** 标准时间标签：YYYY-MM-DD HH:mm */
export function localTimeLabel(d?: Date): string {
  const date = d instanceof Date ? d : new Date()
  const pad = function (n: number) { return n < 10 ? '0' + n : String(n) }
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes())
}
