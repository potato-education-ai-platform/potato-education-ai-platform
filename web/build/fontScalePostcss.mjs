// 全站字号构建期插件：所有 px 字号统一乘 --font-scale，标准/大/特大只改 html[data-font] 的缩放变量。
// 跳过 html / :root 根规则，避免把根字号本身再次放大（rem 字号会随根字号自然联动）。
const ROOT_SELECTOR = /^(?::root|html)(?:\[[^\]]*\]|:[a-z-]+(?:\([^)]*\))?)*$/i

function isRootOnlyRule(rule) {
  if (!rule || rule.type !== 'rule' || typeof rule.selector !== 'string') return false
  const selectors = rule.selector.split(',').map(function (s) { return s.trim() }).filter(Boolean)
  return selectors.length > 0 && selectors.every(function (s) { return ROOT_SELECTOR.test(s) })
}

export function fontScalePostcss() {
  return {
    postcssPlugin: 'mpe-font-scale',
    Declaration(decl) {
      if (decl.prop.toLowerCase() !== 'font-size') return
      if (isRootOnlyRule(decl.parent)) return
      const value = decl.value
      if (!value || !/\d(?:\.\d+)?px/.test(value) || value.includes('--font-scale')) return
      decl.value = value.replace(/(\d+(?:\.\d+)?)px/g, 'calc($1px * var(--font-scale, 1))')
    }
  }
}
fontScalePostcss.postcss = true
