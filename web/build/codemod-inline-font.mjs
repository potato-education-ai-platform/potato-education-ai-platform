// 把 .vue 模板/脚本里静态 style="font-size: Npx" 字号接入全站缩放变量（不碰 <style> 块，CSS 由 PostCSS 插件处理）
import fs from 'node:fs'
import path from 'node:path'

function walk(dir) {
  const out = []
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name); const st = fs.statSync(p)
    if (st.isDirectory()) out.push(...walk(p))
    else if (p.endsWith('.vue')) out.push(p)
  }
  return out
}

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../src')
let changed = 0, replaced = 0
for (const file of walk(root)) {
  const src = fs.readFileSync(file, 'utf8')
  const idx = src.search(/<style[\s>]/)
  const head = idx >= 0 ? src.slice(0, idx) : src
  const tail = idx >= 0 ? src.slice(idx) : ''
  let count = 0
  const nextHead = head.replace(/\bstyle="([^"]*)"/g, function (m, css) {
    return 'style="' + css.replace(/font-size:\s*(\d+(?:\.\d+)?)px/g, function (mm, n) { count++; return 'font-size: calc(' + n + 'px * var(--font-scale, 1))' }) + '"'
  })
  if (count > 0) {
    fs.writeFileSync(file, nextHead + tail)
    changed++; replaced += count
    console.log(file.slice(root.length + 1).replace(/\\/g, '/') + ': ' + count)
  }
}
console.log('changed files=' + changed + ' replaced=' + replaced)
