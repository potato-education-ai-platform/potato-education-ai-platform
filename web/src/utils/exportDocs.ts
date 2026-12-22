// 本地文档导出：把页面上的课程/档案/报告/发票数据生成可阅读、可打印的 HTML 文件（Blob 下载）。
import { escapeHtml, downloadHtml, downloadText, safeFilename } from './localStore'

function pad2(n: number): string { return (n < 10 ? '0' : '') + n }
export function stamp(): string { const d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) }
export function dateStamp(): string { const d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) }

export function infoTable(rows: [string, string][]): string {
  const cells = rows.map(function (r) { return '<tr><th>' + escapeHtml(r[0]) + '</th><td>' + escapeHtml(r[1]) + '</td></tr>' }).join('')
  return '<table>' + cells + '</table>'
}
export function bulletList(items: string[]): string {
  if (!items.length) return ''
  return '<ul>' + items.map(function (x) { return '<li>' + escapeHtml(x) + '</li>' }).join('') + '</ul>'
}
export function section(title: string, inner: string): string {
  return '<h2>' + escapeHtml(title) + '</h2>' + inner
}
export function metaLine(text: string): string { return '<p class="meta">' + escapeHtml(text) + '</p>' }

export interface CoursewareOutlineItem { title: string; lines?: string[] }
export interface CoursewareOptions {
  courseTitle: string
  lessonNo?: number | string
  lessonTitle: string
  duration?: string
  outline: CoursewareOutlineItem[]
  files?: { name: string; size?: string }[]
  note?: string
}

function coursewareHeading(o: CoursewareOptions): string {
  const no = o.lessonNo !== undefined && o.lessonNo !== '' ? '第 ' + o.lessonNo + ' 节 · ' : ''
  return o.courseTitle + (o.lessonTitle ? ' · ' + no + o.lessonTitle : '')
}

export function buildCoursewareMarkdown(o: CoursewareOptions): string {
  const out: string[] = ['# ' + coursewareHeading(o), '']
  if (o.duration) out.push('- 课时时长：' + o.duration)
  out.push('- 生成时间：' + stamp(), '- 来源：马铃薯教育学习空间', '')
  o.outline.forEach(function (item, i) {
    out.push('## ' + (i + 1) + '. ' + item.title)
    ;(item.lines || []).forEach(function (l) { out.push('- ' + l) })
    out.push('')
  })
  if (o.files && o.files.length) { out.push('## 配套资料', ''); o.files.forEach(function (f) { out.push('- ' + f.name + (f.size ? '（' + f.size + '）' : '')) }); out.push('') }
  if (o.note) out.push('> ' + o.note)
  return out.join('\n')
}

export function coursewareBody(o: CoursewareOptions): string {
  const no = o.lessonNo !== undefined && o.lessonNo !== '' ? '第 ' + escapeHtml(o.lessonNo) + ' 节 · ' : ''
  let body = '<h1>' + escapeHtml(o.courseTitle) + '</h1>'
  body += '<p class="meta">' + no + escapeHtml(o.lessonTitle) + (o.duration ? ' · 时长 ' + escapeHtml(o.duration) : '') + '</p>'
  body += section('学习提纲', o.outline.map(function (item, i) {
    let h = '<h3>' + (i + 1) + '. ' + escapeHtml(item.title) + '</h3>'
    if (item.lines && item.lines.length) h += bulletList(item.lines)
    return h
  }).join(''))
  if (o.files && o.files.length) body += section('配套资料', bulletList(o.files.map(function (f) { return f.name + (f.size ? '（' + f.size + '）' : '') })))
  if (o.note) body += '<p class="meta">' + escapeHtml(o.note) + '</p>'
  body += '<p class="meta">生成时间：' + escapeHtml(stamp()) + ' · 马铃薯教育</p>'
  return body
}

export function downloadCourseware(o: CoursewareOptions): boolean {
  const heading = coursewareHeading(o)
  const fileBase = safeFilename(heading + '-课件提纲', '课件提纲')
  return downloadHtml(fileBase + '.html', coursewareBody(o), heading + ' · 课件提纲')
}

export function downloadCoursewareMarkdown(o: CoursewareOptions): boolean {
  return downloadText(safeFilename(coursewareHeading(o) + '-课件提纲', '课件提纲') + '.md', buildCoursewareMarkdown(o), 'text/markdown;charset=utf-8')
}

export interface PortfolioExportRecord { catLabel?: string; title: string; time?: string; desc?: string }
export interface PortfolioExportOptions {
  owner: string
  term?: string
  metrics?: { label: string; value: string }[]
  records: PortfolioExportRecord[]
  generatedAt?: string
}

export function portfolioBody(o: PortfolioExportOptions): string {
  let body = '<h1>' + escapeHtml(o.owner) + ' · 成长档案</h1>'
  body += '<p class="meta">' + escapeHtml(o.term || '本学期') + ' · 导出时间 ' + escapeHtml(o.generatedAt || stamp()) + '</p>'
  if (o.metrics && o.metrics.length) {
    body += section('综合素质评价', '<table><tr>' + o.metrics.map(function (m) { return '<th>' + escapeHtml(m.label) + '</th>' }).join('') + '</tr><tr>' + o.metrics.map(function (m) { return '<td>' + escapeHtml(m.value) + '</td>' }).join('') + '</tr></table>')
  }
  body += section('成长记录（' + o.records.length + ' 条）', o.records.length ? o.records.map(function (r) {
    return '<div style="margin:0 0 12px"><span class="badge">' + escapeHtml(r.catLabel || '记录') + '</span> <b>' + escapeHtml(r.title) + '</b>' + (r.time ? ' <span class="meta">' + escapeHtml(r.time) + '</span>' : '') + (r.desc ? '<div>' + escapeHtml(r.desc) + '</div>' : '') + '</div>'
  }).join('') : '<p class="meta">暂无记录</p>')
  body += '<p class="meta">马铃薯教育 · 本档案由本机数据生成</p>'
  return body
}

export function downloadPortfolio(o: PortfolioExportOptions): boolean {
  const name = safeFilename('成长档案-' + o.owner + '-' + dateStamp(), '成长档案') + '.html'
  return downloadHtml(name, portfolioBody(o), o.owner + ' · 成长档案')
}

export interface ReportExportOptions {
  childName: string
  title: string
  rangeLabel?: string
  metrics?: { label: string; value: string }[]
  subjects?: { name: string; score?: string | number; level?: string; comment?: string }[]
  sections?: { title: string; lines: string[] }[]
  generatedAt?: string
}

export function reportBody(o: ReportExportOptions): string {
  let body = '<h1>' + escapeHtml(o.childName) + ' · ' + escapeHtml(o.title) + '</h1>'
  body += '<p class="meta">' + escapeHtml(o.rangeLabel || '本学期') + ' · 生成时间 ' + escapeHtml(o.generatedAt || stamp()) + '</p>'
  if (o.metrics && o.metrics.length) body += section('关键指标', '<table><tr>' + o.metrics.map(function (m) { return '<th>' + escapeHtml(m.label) + '</th>' }).join('') + '</tr><tr>' + o.metrics.map(function (m) { return '<td>' + escapeHtml(m.value) + '</td>' }).join('') + '</tr></table>')
  if (o.subjects && o.subjects.length) body += section('学科表现', '<table><tr><th>学科</th><th>成绩 / 等级</th><th>评语</th></tr>' + o.subjects.map(function (s) { return '<tr><td>' + escapeHtml(s.name) + '</td><td>' + escapeHtml(s.score !== undefined ? String(s.score) : (s.level || '')) + '</td><td>' + escapeHtml(s.comment || '') + '</td></tr>' }).join('') + '</table>')
  ;(o.sections || []).forEach(function (sec) { body += section(sec.title, bulletList(sec.lines)) })
  body += '<p class="meta">马铃薯教育 · 本报告由本机数据生成</p>'
  return body
}

export function downloadReport(o: ReportExportOptions): boolean {
  const name = safeFilename(o.childName + '-' + o.title + '-' + dateStamp(), '学情报告') + '.html'
  return downloadHtml(name, reportBody(o), o.childName + ' · ' + o.title)
}

export interface InvoiceExportOptions {
  invoiceNo: string
  title: string
  amount: string
  status?: string
  paidAt?: string
  issuedAt?: string
  buyer?: string
  student?: string
  school?: string
  items?: { name: string; amount: string }[]
}

export function invoiceBody(o: InvoiceExportOptions): string {
  let body = '<h1>电子发票（学费 / 服务费）</h1>'
  body += infoTable([
    ['发票编号', o.invoiceNo],
    ['项目名称', o.title],
    ['金额', o.amount],
    ['状态', o.status || '已开具'],
    ['缴费时间', o.paidAt || '—'],
    ['开票时间', o.issuedAt || stamp()],
    ['购买方', o.buyer || '—'],
    ['学生', o.student || '—']
  ])
  if (o.items && o.items.length) body += section('费用明细', '<table><tr><th>项目</th><th>金额</th></tr>' + o.items.map(function (it) { return '<tr><td>' + escapeHtml(it.name) + '</td><td>' + escapeHtml(it.amount) + '</td></tr>' }).join('') + '</table>')
  body += '<p class="meta">开票单位：' + escapeHtml(o.school || '马铃薯教育') + ' · 本电子发票为本地缴费记录生成的凭证，可打印留存。</p>'
  return body
}

export function downloadInvoice(o: InvoiceExportOptions): boolean {
  const name = safeFilename('电子发票-' + o.invoiceNo, '电子发票') + '.html'
  return downloadHtml(name, invoiceBody(o), '电子发票 ' + o.invoiceNo)
}
