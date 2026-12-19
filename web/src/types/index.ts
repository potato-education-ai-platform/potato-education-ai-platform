// 共享类型：接口契约与业务实体
// 契约依据《系统概要设计》：/v1 前缀、HTTPS + JSON、令牌放 Authorization 头、
// 写操作带幂等键；返回 code / message / traceId；错误码 MPE-类别-序号

export type Role = 'student' | 'teacher' | 'parent' | 'admin' | 'public'

export interface ApiResponse<T> {
  code: string
  message: string
  traceId: string
  data: T
}

export interface ApiError {
  code: string
  message: string
  traceId: string
  userMessage: string
}

export interface NavItem {
  key: string
  label: string
  icon: string
  route?: string
  todo?: boolean
}

export interface PageMeta {
  title: string
  subtitle?: string
  hero?: boolean
  heroTheme?: 'campus' | 'data' | 'live'
}

export type PageState = 'default' | 'empty' | 'error' | 'loading' | 'degraded' | 'paid' | 'locked'

export interface StatItem {
  label: string
  value: string
  unit?: string
  icon: string
  trend?: 'up' | 'down' | 'flat'
  trendText?: string
  dark?: boolean
}

export interface MetricItem {
  label: string
  value: string
  unit?: string
  icon: string
}

export interface TagItem {
  text: string
  tone?: 'ok' | 'warn' | 'bad' | 'info' | 'solid' | 'outline'
}

export interface TimelineItem {
  time?: string
  title: string
  sub?: string
  tag?: TagItem
  muted?: boolean
  accent?: boolean
  icon?: string
}

export interface ListRow {
  id: string
  title: string
  sub?: string
  meta?: string
  tag?: TagItem
  avatar?: string
  active?: boolean
  route?: string
}

export interface BarItem {
  label: string
  value: number
  text: string
  peak?: boolean
  light?: boolean
}

export interface UserProfile {
  name: string
  role: string
  avatar: string
}

export interface ChildProfile {
  id: string
  name: string
  klass: string
  studentNo: string
  school: string
  avatar: string
}
