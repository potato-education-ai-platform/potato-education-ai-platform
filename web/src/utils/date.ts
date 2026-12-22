// 演示日期的统一推算工具：所有日期按“当天”推算，不写死具体日期，也不修改入参。

function pad2(n: number): string {
  return n < 10 ? '0' + n : String(n)
}

export function addDays(base: Date, days: number): Date {
  const d = new Date(base.getTime())
  d.setDate(d.getDate() + days)
  return d
}

export function isoDate(d?: Date): string {
  const date = d instanceof Date ? d : new Date()
  if (isNaN(date.getTime())) return ''
  return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate())
}

export function cnDate(d?: Date): string {
  const date = d instanceof Date ? d : new Date()
  if (isNaN(date.getTime())) return ''
  const y = date.getFullYear()
  const m = date.getMonth() + 1
  const day = date.getDate()
  const now = new Date()
  if (y !== now.getFullYear()) return y + '年' + m + '月' + day + '日'
  return m + '月' + day + '日'
}

export function todayOffset(n: number): string {
  return isoDate(addDays(new Date(), n))
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

export function cnWeekday(d?: Date): string {
  const date = d instanceof Date ? d : new Date()
  if (isNaN(date.getTime())) return ''
  return WEEKDAYS[date.getDay()]
}

export function cnDateTime(d?: Date): string {
  const date = d instanceof Date ? d : new Date()
  if (isNaN(date.getTime())) return ''
  return isoDate(date) + ' ' + pad2(date.getHours()) + ':' + pad2(date.getMinutes())
}
