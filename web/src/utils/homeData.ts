// 首页派生数据：把页头与提示文案依赖的数值计算抽成纯函数，便于单测，
// 并保证文案口径与页面实际渲染的数据同源。只依赖入参，不读取全局状态。

/** 把字符串或数字解析为非负有限数值；空值、非数字、负数与 Infinity 一律视为无效。 */
function parseNonNegativeNumber(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? raw : null
  }
  if (typeof raw === 'string') {
    const text = raw.trim()
    if (!/^\d+(?:\.\d+)?$/.test(text)) return null
    const value = Number(text)
    return Number.isFinite(value) ? value : null
  }
  return null
}

/** 从指标数组中找指定 label 的 value；value 可能是字符串或数字，缺失 / 非法返回 null。 */
function findMetricValue(items: unknown, label: string): number | null {
  if (!Array.isArray(items)) return null
  for (const item of items) {
    if (!item || typeof item !== 'object') continue
    const row = item as { label?: unknown; value?: unknown }
    if (row.label !== label) continue
    return parseNonNegativeNumber(row.value)
  }
  return null
}

/**
 * 学生首页「连续学习」天数：
 * - 优先取 data.metrics 中 label === '连续学习' 的 value（字符串或数字）；
 * - 指标缺失 / 值非法时兜底 data.streak；
 * - data 尚未加载或没有有效数值时返回 null（页面隐藏徽章，绝不回退到写死数值）；
 * - 0 是有效值，应显示「连续学习 0 天」。
 */
export function deriveStreakDays(data: unknown): number | null {
  if (!data || typeof data !== 'object') return null
  const source = data as { metrics?: unknown; streak?: unknown }
  const fromMetrics = findMetricValue(source.metrics, '连续学习')
  if (fromMetrics !== null) return fromMetrics
  return parseNonNegativeNumber(source.streak)
}

export interface TeacherWelcome {
  /** data 是否已加载（未加载时页头只显示日期） */
  loaded: boolean
  dateLabel: string
  /** 今日课表条数（ui.state === 'empty' 时页面不渲染课表，按 0 计） */
  scheduleCount: number
  /** stats 中「待批改作业」的数值（字符串或数字，缺失 / 非法按 0） */
  pendingHomework: number
  /** 页头副标题全文 */
  subtitle: string
}

/**
 * 教师首页页头副标题，口径与页面卡片一致：
 * - data 尚未加载：只显示日期；
 * - 已加载：`日期 · 今天有 N 节授课安排，M 份作业待批改`；
 *   N 取页面课表实际渲染条数（empty 时 schedule 计算为 []，按 0）；
 *   M 取 data.stats 中「待批改作业」的 value（菜单统计卡始终渲染 data.stats）。
 */
export function deriveTeacherWelcome(
  dateLabel: string,
  data: unknown,
  empty = false
): TeacherWelcome {
  const date = typeof dateLabel === 'string' ? dateLabel : ''
  if (!data || typeof data !== 'object') {
    return { loaded: false, dateLabel: date, scheduleCount: 0, pendingHomework: 0, subtitle: date }
  }
  const source = data as { schedule?: unknown; stats?: unknown }
  const scheduleCount = !empty && Array.isArray(source.schedule) ? source.schedule.length : 0
  const pendingHomework = findMetricValue(source.stats, '待批改作业') ?? 0
  const prefix = date ? date + ' · ' : ''
  const subtitle = prefix + '今天有 ' + scheduleCount + ' 节授课安排，' + pendingHomework + ' 份作业待批改'
  return { loaded: true, dateLabel: date, scheduleCount, pendingHomework, subtitle }
}
