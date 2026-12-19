export interface ThemeOption { key: string; label: string; dot: string }

// 面向中小学生的可爱配色方案；key 对应 main.css 里的 html[data-theme="<key>"]
export const THEMES: ThemeOption[] = [
  { key: 'indigo', label: '靛蓝', dot: '#3457E0' },
  { key: 'mint', label: '薄荷', dot: '#12A594' },
  { key: 'peach', label: '蜜桃', dot: '#F2688C' },
  { key: 'lemon', label: '柠檬', dot: '#E0A21B' },
  { key: 'sky', label: '晴空', dot: '#1F8BE0' },
  { key: 'grape', label: '葡萄', dot: '#7C5CE0' }
]

const KEY = 'mpe-theme'

export function applyTheme(key: string) {
  const html = document.documentElement
  if (key === 'indigo') html.removeAttribute('data-theme')
  else html.setAttribute('data-theme', key)
  try { localStorage.setItem(KEY, key) } catch (e) { /* 隐私模式下忽略 */ }
}

export function initTheme() {
  let key = 'indigo'
  try { key = localStorage.getItem(KEY) || 'indigo' } catch (e) { key = 'indigo' }
  applyTheme(key)
}

export function currentTheme(): string {
  try { return localStorage.getItem(KEY) || 'indigo' } catch (e) { return 'indigo' }
}
