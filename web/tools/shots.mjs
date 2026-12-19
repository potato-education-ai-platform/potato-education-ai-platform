// 逐屏验收辅助（开发用，不属于交付物）
// node tools/shots.mjs grid|single <routes...>   源文件可用 SRC 环境变量指定（默认 dist/index.html）
import fs from 'node:fs'
import path from 'node:path'

const srcFile = process.env.SRC || path.resolve('dist/index.html')
const outDir = path.resolve(process.env.OUT || '.shots')
fs.mkdirSync(outDir, { recursive: true })
const src = fs.readFileSync(srcFile, 'utf8')
const mode = process.argv[2] || 'single'
const routes = process.argv.slice(3)

function idOf(r) { const p = r.split('@'); return p[0].replace(/^\//, '').replace(/\//g, '-') + (p[1] ? '-' + p[1] : '') }
function stateOf(r) { const p = r.split('@'); return p[1] || '' }
function routeOf(r) { return r.split('@')[0] }

for (const r of routes) {
  const st = stateOf(r)
  const inject = '<script>window.__MPE_FAST__=true;window.__MPE_ROUTE__=' + JSON.stringify(routeOf(r)) + (st ? ';window.__MPE_STATE__=' + JSON.stringify(st) : '') + '<\/script>'
  const out = src.replace('<div id="app"></div>', inject + '<div id="app"></div>')
  fs.writeFileSync(path.join(outDir, idOf(r) + '.html'), out)
}

if (mode === 'grid') {
  const cells = routes.map(function (r) {
    return '<figure class="cell"><figcaption>' + r + '</figcaption>' +
      '<div class="frame"><iframe src="' + idOf(r) + '.html"></iframe></div></figure>'
  }).join('')
  const html = '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">' +
    '<meta name="dsh-design" content="web">' +
    '<title>验收网格</title><style>' +
    'body{margin:0;background:#D9E1DC;font:12px/1.4 system-ui,sans-serif;color:#1F2A26}' +
    '.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;padding:16px}' +
    '.cell{margin:0;background:#fff;border-radius:8px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,.1)}' +
    'figcaption{padding:8px 12px;font-weight:600;background:#F4F6F4;border-bottom:1px solid #E4EAE6}' +
    '.frame{position:relative;width:100%;height:560px;overflow:hidden;background:#fff}' +
    'iframe{position:absolute;left:0;top:0;width:1440px;height:1120px;border:0;transform:scale(.5);transform-origin:0 0}' +
    '</style></head><body><div class="grid">' + cells + '</div></body></html>'
  fs.writeFileSync(path.join(outDir, 'index.html'), html)
  console.log('grid -> ' + outDir + '/index.html (' + routes.length + ' 屏)')
} else {
  console.log('single -> ' + outDir + '/' + idOf(routes[0]) + '.html')
}
