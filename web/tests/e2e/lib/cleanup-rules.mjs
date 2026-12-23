// D-05：清理 E2E 占位词禁用规则（独立导出便于单测与复用）。
// 背景：admin-ai（AI 运营助手）屏内置的“演示模式”标签是界面真实说明，不应按占位词误伤；
// 因此提供窄豁免：仅 screen.id === 'admin-ai' 或 screen.path === '/admin/ai' 时放行“演示模式”一个词。
// 其它页面（含其它 admin 屏）与登录页仍使用完整 FORBIDDEN；“仅演示”“待接入”“暂不支持”等在 admin-ai 也照常拦截。

// 完整禁用词表（含 演示模式 / 仅演示）。
export const FORBIDDEN = /即将支持|暂未开放|待接入|暂未接|尚未开放|敬请期待|准备中|开发中|待实现|暂不支持|待开发|即将上线|暂未支持|正在准备|下个版本开放|演示模式|仅演示|用于展示.*交互/

// 仅除“演示模式”外的禁用词表：供 admin-ai 屏使用，保留 仅演示 及其它全部禁用词。
export const FORBIDDEN_EXCEPT_DEMO_MODE = /即将支持|暂未开放|待接入|暂未接|尚未开放|敬请期待|准备中|开发中|待实现|暂不支持|待开发|即将上线|暂未支持|正在准备|下个版本开放|仅演示|用于展示.*交互/

// D-05 窄豁免：仅按 id 或 path 精确匹配 admin-ai 屏，不做模糊/前缀匹配。
export function isDemoModeExemptScreen(screen) {
  if (!screen || typeof screen !== 'object') return false
  return screen.id === 'admin-ai' || screen.path === '/admin/ai'
}

// 返回命中的禁用词；未命中返回空字符串。screen 缺省（如登录页）按完整词表严格扫描。
export function findForbiddenPlaceholder(text, screen) {
  const source = typeof text === 'string' ? text : ''
  const re = isDemoModeExemptScreen(screen) ? FORBIDDEN_EXCEPT_DEMO_MODE : FORBIDDEN
  const m = source.match(re)
  return m ? m[0] : ''
}
