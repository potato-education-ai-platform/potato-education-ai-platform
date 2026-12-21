import { startStaticServer, launchBrowser, sleep, ROOT } from './lib/cdp.mjs'
import path from 'node:path'
const server = await startStaticServer(path.join(ROOT, process.env.BUILD || 'web/tests/.dist-current/index.html'))
const browser = await launchBrowser({ width: 390, height: 844, mobile: true }); const { page } = browser
try {
  await page.goto(server.url, 600); await page.eval('sessionStorage.setItem("mpe-authed-role", "student"); location.hash = "#/student/home"; location.reload()'); await sleep(1200)
  console.log(JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.hc-slide')].map((s, i) => { const r = s.getBoundingClientRect(); const c = s.querySelector('.hc-inner').getBoundingClientRect(); return { i, slideH: Math.round(r.height), contentH: Math.round(c.height), contentBottom: Math.round(c.bottom - r.top), title: s.querySelector('.hc-title').innerText, titleH: Math.round(s.querySelector('.hc-title').getBoundingClientRect().height), subH: Math.round(s.querySelector('.hc-sub').getBoundingClientRect().height) } })), null, 2))
} finally { await browser.close(); await server.close() }
