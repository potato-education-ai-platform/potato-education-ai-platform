<script setup lang="ts">
import { computed } from 'vue'
import { toRects, P, type Rect, type Shape } from './pixel'

// 场景像素插画：空态 / 错误 / 庆祝 / 书桌 / 太空
// 重新画在 40×30 的粗整数栅格上（不是把旧线稿缩小）：
//   · 1 个栅格在 132px 空态图里 ≈3.3px，在 180~200px 场景里 ≈4.5~5px，像素块看得清；
//   · 全部主体经 pixel.ts 的 toRects 统一展开为「先并集描边、再填充」，1 单位粗描边 = 3~5px；
//   · 配色取 P 调色板与 CoverArt 的 BG 色系，小薯造型沿用 MascotArt 的像素块茎；
//   · shape-rendering="crispEdges"，无渐变、无动画（减少动效与主题切换零影响）。
type SceneKey = 'empty' | 'error' | 'celebrate' | 'desk' | 'space'

const props = withDefaults(defineProps<{ scene?: SceneKey; size?: number }>(), { scene: 'empty', size: 120 })
defineOptions({ name: 'common-art-SceneArt' })

type Flat = { x: number; y: number; w: number; h: number; c: string; k: string; o?: number }
type Spot = [number, number, number, number, string]
type ShadowRow = [number, number, number]
type Mood = 'calm' | 'happy'

const BG: Record<SceneKey, string> = {
  empty: '#EEF2FF',
  error: '#FDECEC',
  celebrate: '#FFF4DC',
  desk: '#FFF4DC',
  space: '#E4EAFF'
}
const DOT: Record<SceneKey, string> = {
  empty: P.sky,
  error: P.redLt,
  celebrate: P.amberLt,
  desk: P.amberLt,
  space: P.sky
}
const HALO: Record<SceneKey, [number, number, number, number]> = {
  empty: [20, 14, 14, 11],
  error: [20, 13, 14, 11],
  celebrate: [20, 14, 15, 11],
  desk: [20, 14, 17, 11],
  space: [20, 14, 16, 11]
}

/** 像素椭圆背景（无描边）：逐行 1 单位的整数宽矩形叠成阶梯弧。 */
function ellipseFlat(prefix: string, cx: number, cy: number, rx: number, ry: number, c: string, opacity = 1): Flat[] {
  const out: Flat[] = []
  for (let dy = -ry; dy <= ry; dy++) {
    const half = Math.floor(rx * Math.sqrt(1 - (dy / (ry + 0.5)) ** 2))
    if (half <= 0) continue
    out.push({ x: cx - half, y: cy + dy, w: half * 2 + 1, h: 1, c: c, k: prefix + dy, o: opacity })
  }
  return out
}

/** 全画布的 1×1 点阵（步长 5，共 8×6 个点；在主体之后被遮挡，像纸面底纹）。 */
function gridDots(color: string, opacity = 1): Flat[] {
  const out: Flat[] = []
  for (let y = 2; y <= 27; y += 5) {
    for (let x = 2; x <= 37; x += 5) {
      out.push({ x: x, y: y, w: 1, h: 1, c: color, k: 'd' + x + '_' + y, o: opacity })
    }
  }
  return out
}

function spots(prefix: string, list: Spot[], opacity = 1): Flat[] {
  return list.map(function (s, i) {
    return { x: s[0], y: s[1], w: s[2], h: s[3], c: s[4], k: prefix + i, o: opacity }
  })
}

/** 无描边十字星芒：中心 (x,y)，臂长 arm，粗细 thick。 */
function plus(prefix: string, x: number, y: number, arm: number, c: string, thick = 1): Flat[] {
  return spots(prefix, [
    [x, y - arm, thick, arm * 2 + thick, c],
    [x - arm, y, arm * 2 + thick, thick, c]
  ])
}

function shadowRows(prefix: string, list: ShadowRow[]): Flat[] {
  return list.map(function (s, i) {
    return { x: s[0], y: s[1], w: s[2], h: 1, c: P.shadow, k: prefix + i, o: 0.9 }
  })
}

/** 像素圆盘：逐行整数宽矩形；用 Shape 推入以参与 toRects 的并集描边。 */
function discShapes(s: Shape[], cx: number, cy: number, rx: number, ry: number, c: string): void {
  for (let dy = -ry; dy <= ry; dy++) {
    const half = Math.floor(rx * Math.sqrt(1 - (dy / (ry + 0.5)) ** 2))
    if (half <= 0) continue
    s.push({ x: cx - half, y: cy + dy, w: half * 2 + 1, h: 1, c: c })
  }
}

// 小薯的块茎行宽表与 MascotArt / PotatoAvatar 完全一致，只是外面再叠场景元素。
const BODY: Array<[number, number, number]> = [
  [5, 6, 5], [6, 5, 7], [7, 4, 9], [8, 3, 11], [9, 3, 11],
  [10, 2, 13], [11, 2, 13], [12, 2, 13], [13, 3, 11], [14, 3, 11],
  [15, 4, 9], [16, 5, 7], [17, 6, 5]
]

function addPotato(s: Shape[], ox: number, oy: number, mood: Mood): void {
  BODY.forEach(function (r) { s.push({ x: ox + r[1], y: oy + r[0], w: r[2], h: 1, c: P.orange }) })
  // 顶部受光 / 底部暗部
  s.push({ x: ox + 4, y: oy + 7, w: 5, h: 1, c: P.orangeLt })
  s.push({ x: ox + 3, y: oy + 8, w: 3, h: 1, c: P.orangeLt })
  s.push({ x: ox + 4, y: oy + 16, w: 7, h: 1, c: P.orangeDk })
  s.push({ x: ox + 5, y: oy + 17, w: 5, h: 1, c: P.orangeDk })
  // 奶油腹部（表情画在其上）
  s.push({ x: ox + 5, y: oy + 9, w: 7, h: 1, c: P.cream })
  s.push({ x: ox + 4, y: oy + 10, w: 9, h: 3, c: P.cream })
  s.push({ x: ox + 5, y: oy + 13, w: 7, h: 1, c: P.cream })
  // 双色芽叶
  s.push({ x: ox + 8, y: oy + 2, w: 1, h: 3, c: P.greenDk })
  s.push({ x: ox + 5, y: oy + 1, w: 3, h: 1, c: P.green })
  s.push({ x: ox + 4, y: oy + 2, w: 4, h: 1, c: P.green })
  s.push({ x: ox + 9, y: oy + 0, w: 3, h: 1, c: P.green })
  s.push({ x: ox + 9, y: oy + 1, w: 4, h: 1, c: P.green })
  s.push({ x: ox + 10, y: oy + 2, w: 3, h: 1, c: P.greenLt })
  // 芽眼与腮红
  s.push({ x: ox + 4, y: oy + 10, w: 1, h: 1, c: P.orangeDeep })
  s.push({ x: ox + 12, y: oy + 13, w: 1, h: 1, c: P.orangeDeep })
  s.push({ x: ox + 3, y: oy + 12, w: 2, h: 1, c: P.pinkLt })
  s.push({ x: ox + 12, y: oy + 12, w: 2, h: 1, c: P.pinkLt })
  if (mood === 'happy') {
    // 与 MascotArt happy 一致：左眼方块高光，右眼弯眼，张口笑
    s.push({ x: ox + 5, y: oy + 10, w: 2, h: 2, c: P.outline })
    s.push({ x: ox + 5, y: oy + 10, w: 1, h: 1, c: P.white })
    s.push({ x: ox + 9, y: oy + 11, w: 3, h: 1, c: P.outline })
    s.push({ x: ox + 10, y: oy + 10, w: 1, h: 1, c: P.outline })
    s.push({ x: ox + 7, y: oy + 13, w: 3, h: 1, c: P.outline })
    s.push({ x: ox + 8, y: oy + 14, w: 1, h: 1, c: P.red })
  } else {
    s.push({ x: ox + 5, y: oy + 10, w: 2, h: 2, c: P.outline })
    s.push({ x: ox + 5, y: oy + 10, w: 1, h: 1, c: P.white })
    s.push({ x: ox + 10, y: oy + 10, w: 2, h: 2, c: P.outline })
    s.push({ x: ox + 10, y: oy + 10, w: 1, h: 1, c: P.white })
    s.push({ x: ox + 6, y: oy + 13, w: 1, h: 1, c: P.outline })
    s.push({ x: ox + 7, y: oy + 14, w: 3, h: 1, c: P.outline })
    s.push({ x: ox + 10, y: oy + 13, w: 1, h: 1, c: P.outline })
  }
}

/** 空态：小薯从打开的纸箱里探出头，箱子是空的（箱口有暗部与空标签）。 */
function buildEmpty(): { shapes: Shape[]; extra: Flat[] } {
  const s: Shape[] = []
  addPotato(s, 12, 3, 'calm')
  // 纸箱：后沿 → 空箱内壁暗部 → 向外张开的左右翻盖 → 正面
  s.push({ x: 12, y: 18, w: 16, h: 2, c: P.sand })
  s.push({ x: 13, y: 20, w: 14, h: 2, c: P.orangeDeep })
  const flapL: Array<[number, number, number]> = [[15, 10, 3], [16, 9, 4], [17, 8, 5], [18, 7, 6], [19, 8, 5]]
  const flapR: Array<[number, number, number]> = [[15, 27, 3], [16, 27, 4], [17, 27, 5], [18, 27, 6], [19, 27, 5]]
  flapL.forEach(function (r) { s.push({ x: r[1], y: r[0], w: r[2], h: 1, c: P.cream2 }) })
  flapR.forEach(function (r) { s.push({ x: r[1], y: r[0], w: r[2], h: 1, c: P.cream2 }) })
  s.push({ x: 12, y: 22, w: 16, h: 5, c: P.cream })
  s.push({ x: 13, y: 22, w: 14, h: 1, c: P.white })
  s.push({ x: 25, y: 23, w: 3, h: 3, c: P.cream2 })
  s.push({ x: 12, y: 26, w: 16, h: 1, c: P.cream2 })
  // 正面琥珀封箱胶带（竖贴，左列提亮）
  s.push({ x: 19, y: 22, w: 3, h: 5, c: P.amber })
  s.push({ x: 19, y: 22, w: 3, h: 1, c: P.amberLt })
  s.push({ x: 19, y: 23, w: 1, h: 4, c: P.amberLt })
  const extra: Flat[] = []
  extra.push(...plus('e-star-', 33, 6, 3, P.amber))
  extra.push(...plus('e-plus-', 6, 10, 2, P.amberLt))
  extra.push(...spots('e-dot-', [[35, 16, 2, 2, P.amberLt], [4, 22, 2, 2, P.amberLt], [27, 4, 2, 2, P.amber]]))
  return { shapes: s, extra: extra }
}

/** 错误：担忧脸的像素云 + 琥珀警示三角（！）。 */
function buildError(): { shapes: Shape[]; extra: Flat[] } {
  const s: Shape[] = []
  const cloud: Array<[number, number, number, string]> = [
    [4, 15, 8, P.white], [5, 13, 12, P.white], [6, 11, 16, P.white],
    [7, 9, 19, P.white], [8, 8, 22, P.white], [9, 7, 23, P.white],
    [10, 6, 27, P.white], [11, 6, 27, P.white], [12, 6, 27, P.white],
    [13, 7, 25, P.white], [14, 9, 21, P.gray], [15, 12, 16, P.gray]
  ]
  cloud.forEach(function (r) { s.push({ x: r[1], y: r[0], w: r[2], h: 1, c: r[3] }) })
  // 担忧脸
  s.push({ x: 13, y: 9, w: 2, h: 2, c: P.outline })
  s.push({ x: 13, y: 9, w: 1, h: 1, c: P.white })
  s.push({ x: 25, y: 9, w: 2, h: 2, c: P.outline })
  s.push({ x: 25, y: 9, w: 1, h: 1, c: P.white })
  s.push({ x: 10, y: 11, w: 2, h: 1, c: P.pinkLt })
  s.push({ x: 28, y: 11, w: 2, h: 1, c: P.pinkLt })
  s.push({ x: 18, y: 12, w: 4, h: 1, c: P.outline })
  s.push({ x: 17, y: 13, w: 1, h: 1, c: P.outline })
  s.push({ x: 22, y: 13, w: 1, h: 1, c: P.outline })
  // 警示三角：浅琥珀面 + 深琥珀底边
  const tri: Array<[number, number, number]> = [
    [15, 19, 2], [16, 18, 4], [17, 18, 4], [18, 17, 6], [19, 17, 6],
    [20, 16, 8], [21, 16, 8], [22, 15, 10], [23, 15, 10], [24, 14, 12],
    [25, 13, 14], [26, 13, 14]
  ]
  tri.forEach(function (r, i) { s.push({ x: r[1], y: r[0], w: r[2], h: 1, c: i >= 10 ? P.amber : P.amberLt }) })
  // 感叹号（深棕）
  s.push({ x: 19, y: 17, w: 2, h: 5, c: P.outline })
  s.push({ x: 19, y: 23, w: 2, h: 2, c: P.outline })
  const extra: Flat[] = []
  extra.push(...plus('er-star-', 34, 5, 2, P.amber))
  extra.push(...plus('er-plus-', 5, 19, 2, P.redLt))
  extra.push(...spots('er-dot-', [[35, 18, 2, 2, P.amberLt], [4, 11, 2, 2, P.redLt], [33, 24, 2, 2, P.amber]]))
  return { shapes: s, extra: extra }
}

/** 庆祝：开心的小薯 + 蓝色绶带 + 琥珀奖章（奶油星心）+ 彩色纸屑。 */
function buildCelebrate(): { shapes: Shape[]; extra: Flat[] } {
  const s: Shape[] = []
  addPotato(s, 12, 4, 'happy')
  // 蓝色蝴蝶结挂带：只露在奖章左右两侧（画在奖章之前，由奖章压住中间）
  s.push({ x: 15, y: 19, w: 4, h: 2, c: P.blue })
  s.push({ x: 22, y: 19, w: 4, h: 2, c: P.blue })
  s.push({ x: 15, y: 19, w: 1, h: 2, c: P.blueLt })
  s.push({ x: 25, y: 19, w: 1, h: 2, c: P.blueDk })
  // 奖章：深琥珀外圈 + 琥珀内盘 + 左上受光 + 奶油星心
  discShapes(s, 20, 23, 4, 4, P.orangeDeep)
  discShapes(s, 20, 23, 3, 3, P.amber)
  s.push({ x: 18, y: 21, w: 2, h: 1, c: P.amberLt })
  s.push({ x: 20, y: 21, w: 1, h: 5, c: P.cream })
  s.push({ x: 18, y: 23, w: 5, h: 1, c: P.cream })
  const extra: Flat[] = []
  extra.push(...spots('conf-', [
    [5, 5, 2, 2, P.red], [10, 3, 1, 3, P.blue], [30, 4, 2, 2, P.green],
    [35, 7, 1, 3, P.amber], [4, 12, 2, 2, P.blue], [34, 13, 2, 2, P.pink],
    [4, 18, 1, 3, P.green], [33, 18, 2, 2, P.blue], [3, 23, 2, 1, P.amber],
    [36, 23, 2, 2, P.red], [9, 8, 1, 2, P.amber], [29, 8, 2, 1, P.red],
    [31, 14, 1, 2, P.green], [7, 14, 1, 2, P.amber], [36, 28, 2, 1, P.blue]
  ]))
  extra.push(...plus('c-star1-', 9, 11, 2, P.amber))
  extra.push(...plus('c-star2-', 31, 6, 2, P.amberLt))
  extra.push(...spots('c-dot-', [[35, 16, 2, 2, P.amberLt], [4, 26, 2, 2, P.amberLt]]))
  return { shapes: s, extra: extra }
}

/** 书桌：小薯伏案看摊开的书，右侧台灯 + 热饮马克杯，蓝色书桌带抽屉。 */
function buildDesk(): { shapes: Shape[]; extra: Flat[] } {
  const s: Shape[] = []
  addPotato(s, 8, 2, 'calm')
  // 桌腿（先画，桌面压住上端）→ 桌面（受光边 / 面 / 下沿）→ 抽屉
  s.push({ x: 5, y: 25, w: 3, h: 4, c: P.blueDk })
  s.push({ x: 32, y: 25, w: 3, h: 4, c: P.blueDk })
  s.push({ x: 2, y: 22, w: 36, h: 1, c: P.blueLt })
  s.push({ x: 2, y: 23, w: 36, h: 2, c: P.blue })
  s.push({ x: 2, y: 25, w: 36, h: 1, c: P.blueDk })
  s.push({ x: 24, y: 23, w: 8, h: 2, c: P.blueDk })
  s.push({ x: 27, y: 23, w: 2, h: 1, c: P.blueLt })
  // 台灯：琥珀灯罩（阶梯增量）+ 深蓝灯杆与底座
  s.push({ x: 31, y: 5, w: 4, h: 1, c: P.amber })
  s.push({ x: 30, y: 6, w: 6, h: 1, c: P.amber })
  s.push({ x: 29, y: 7, w: 8, h: 1, c: P.amber })
  s.push({ x: 28, y: 8, w: 10, h: 1, c: P.amber })
  s.push({ x: 27, y: 9, w: 12, h: 2, c: P.amber })
  s.push({ x: 28, y: 11, w: 10, h: 1, c: P.orangeDk })
  s.push({ x: 30, y: 6, w: 3, h: 1, c: P.amberLt })
  s.push({ x: 29, y: 7, w: 4, h: 1, c: P.amberLt })
  s.push({ x: 29, y: 8, w: 2, h: 1, c: P.amberLt })
  s.push({ x: 32, y: 11, w: 2, h: 10, c: P.blueDk })
  s.push({ x: 32, y: 12, w: 1, h: 8, c: P.blue })
  s.push({ x: 28, y: 21, w: 9, h: 2, c: P.blueDk })
  s.push({ x: 30, y: 21, w: 5, h: 1, c: P.blue })
  // 书桌左中：摊开的书（红封面 + 奶油书页 + 蓝灰行线，顶部白高光）
  s.push({ x: 7, y: 21, w: 17, h: 2, c: P.red })
  s.push({ x: 8, y: 18, w: 7, h: 4, c: P.cream })
  s.push({ x: 16, y: 18, w: 7, h: 4, c: P.cream })
  s.push({ x: 14, y: 18, w: 2, h: 4, c: P.sand })
  s.push({ x: 9, y: 18, w: 5, h: 1, c: P.white })
  s.push({ x: 17, y: 18, w: 5, h: 1, c: P.white })
  s.push({ x: 10, y: 19, w: 3, h: 1, c: P.blueLt })
  s.push({ x: 10, y: 20, w: 3, h: 1, c: P.blueLt })
  s.push({ x: 18, y: 19, w: 3, h: 1, c: P.blueLt })
  s.push({ x: 18, y: 20, w: 2, h: 1, c: P.blueLt })
  // 马克杯（白杯 + 蓝条纹 + 深色热饮 + 小把手）
  s.push({ x: 27, y: 17, w: 4, h: 5, c: P.white })
  s.push({ x: 28, y: 17, w: 2, h: 1, c: P.orangeDk })
  s.push({ x: 27, y: 19, w: 4, h: 1, c: P.blue })
  s.push({ x: 31, y: 18, w: 1, h: 3, c: P.white })
  s.push({ x: 32, y: 19, w: 1, h: 1, c: P.white })
  const extra: Flat[] = []
  // 灯下光束（两列琥珀浅光）与杯口蒸汽
  extra.push(...spots('ray-', [[29, 13, 1, 3, P.amberLt], [35, 13, 1, 3, P.amberLt]]))
  extra.push(...spots('steam-', [[28, 14, 1, 2, P.white], [30, 13, 1, 2, P.white]]))
  extra.push(...plus('d-star-', 5, 6, 2, P.amber))
  extra.push(...spots('d-dot-', [[7, 10, 2, 2, P.amberLt], [36, 16, 2, 2, P.amberLt]]))
  return { shapes: s, extra: extra }
}

/** 太空：斜向星环行星（蓝 + 绿陆块，前后环分两层）+ 红头小火箭（舷窗里露出小薯脸）+ 星星。 */
function buildSpace(): { shapes: Shape[]; extra: Flat[] } {
  const s: Shape[] = []
  // 星环采样点（中心 26,10 的斜椭圆，按 15° 步进取整成整数块）；前段在行星后重绘提亮
  const ringFront: Array<[number, number]> = [
    [36, 5], [36, 6], [35, 8], [34, 9], [32, 10], [30, 12], [27, 13],
    [25, 14], [22, 15], [20, 15], [18, 16], [17, 15], [16, 15]
  ]
  const ringBack: Array<[number, number]> = [
    [16, 14], [17, 12], [18, 11], [20, 10], [22, 8], [25, 7], [27, 6],
    [30, 5], [32, 5], [34, 4], [35, 5]
  ]
  ringBack.forEach(function (p) { s.push({ x: p[0] - 1, y: p[1] - 1, w: 3, h: 2, c: P.amber }) })
  ringFront.forEach(function (p) { s.push({ x: p[0] - 1, y: p[1] - 1, w: 3, h: 2, c: P.amber }) })
  // 行星（蓝）
  discShapes(s, 26, 10, 6, 6, P.blue)
  s.push({ x: 23, y: 6, w: 4, h: 1, c: P.blueLt })
  s.push({ x: 22, y: 7, w: 2, h: 1, c: P.blueLt })
  s.push({ x: 21, y: 8, w: 2, h: 1, c: P.blueLt })
  s.push({ x: 21, y: 9, w: 1, h: 2, c: P.blueLt })
  s.push({ x: 28, y: 13, w: 4, h: 2, c: P.blueDk })
  s.push({ x: 26, y: 15, w: 4, h: 1, c: P.blueDk })
  s.push({ x: 24, y: 16, w: 4, h: 1, c: P.blueDk })
  // 绿色陆块
  s.push({ x: 25, y: 11, w: 3, h: 1, c: P.greenLt })
  s.push({ x: 28, y: 10, w: 2, h: 1, c: P.greenLt })
  s.push({ x: 22, y: 12, w: 2, h: 1, c: P.greenLt })
  // 前段星环（压过行星前缘，用浅琥珀与后段区分）
  ringFront.forEach(function (p) { s.push({ x: p[0] - 1, y: p[1] - 1, w: 3, h: 2, c: P.amberLt }) })
  // 小火箭：红色阶梯鼻锥、白色船身、蓝环、蓝尾翼、底部奶油阴影
  s.push({ x: 9, y: 10, w: 2, h: 1, c: P.red })
  s.push({ x: 8, y: 11, w: 4, h: 1, c: P.red })
  s.push({ x: 7, y: 12, w: 6, h: 1, c: P.red })
  s.push({ x: 6, y: 13, w: 8, h: 1, c: P.red })
  s.push({ x: 9, y: 10, w: 1, h: 2, c: P.redLt })
  s.push({ x: 6, y: 14, w: 8, h: 10, c: P.white })
  s.push({ x: 6, y: 15, w: 8, h: 2, c: P.blue })
  s.push({ x: 6, y: 22, w: 8, h: 2, c: P.cream2 })
  s.push({ x: 3, y: 19, w: 3, h: 5, c: P.blue })
  s.push({ x: 3, y: 19, w: 3, h: 1, c: P.blueLt })
  s.push({ x: 14, y: 19, w: 3, h: 5, c: P.blue })
  s.push({ x: 14, y: 19, w: 3, h: 1, c: P.blueLt })
  // 舷窗（深蓝外圈 + 浅蓝玻璃 + 小薯橘脸与两点眼睛）
  discShapes(s, 10, 18, 3, 3, P.blueDk)
  discShapes(s, 10, 18, 2, 2, P.sky)
  s.push({ x: 9, y: 16, w: 1, h: 1, c: P.white })
  s.push({ x: 8, y: 17, w: 4, h: 3, c: P.orange })
  s.push({ x: 9, y: 18, w: 1, h: 1, c: P.outline })
  s.push({ x: 11, y: 18, w: 1, h: 1, c: P.outline })
  // 尾焰（橙 + 琥珀芯）
  s.push({ x: 8, y: 24, w: 4, h: 2, c: P.orange })
  s.push({ x: 9, y: 26, w: 2, h: 2, c: P.orange })
  s.push({ x: 9, y: 24, w: 2, h: 2, c: P.amberLt })
  const extra: Flat[] = []
  extra.push(...plus('sp-star1-', 7, 5, 2, P.amberLt))
  extra.push(...plus('sp-star2-', 35, 22, 2, P.amber))
  extra.push(...spots('sp-dot-', [[3, 8, 2, 2, P.amberLt], [34, 26, 2, 2, P.amberLt], [20, 25, 2, 2, P.amber]]))
  return { shapes: s, extra: extra }
}

function buildScene(key: SceneKey): { halo: Flat[]; back: Flat[]; rects: Rect[] } {
  const h = HALO[key]
  const halo = ellipseFlat('halo-', h[0], h[1], h[2], h[3], BG[key])
  const back: Flat[] = []
  back.push(...gridDots(DOT[key], 0.55))
  let built: { shapes: Shape[]; extra: Flat[] }
  if (key === 'error') {
    back.push(...shadowRows('sh-', [[9, 27, 22], [6, 28, 28], [10, 29, 20]]))
    built = buildError()
  } else if (key === 'celebrate') {
    back.push(...shadowRows('sh-', [[10, 27, 20], [6, 28, 28], [10, 29, 20]]))
    built = buildCelebrate()
  } else if (key === 'desk') {
    back.push(...shadowRows('sh-', [[8, 27, 24], [5, 28, 30], [10, 29, 20]]))
    built = buildDesk()
  } else if (key === 'space') {
    built = buildSpace()
  } else {
    back.push(...shadowRows('sh-', [[8, 27, 24], [5, 28, 30], [9, 29, 22]]))
    built = buildEmpty()
  }
  back.push(...built.extra)
  return { halo: halo, back: back, rects: toRects(built.shapes) }
}

const view = computed(function () { return buildScene(props.scene) })
</script>

<template>
  <svg
    class="scene"
    :style="{ width: props.size + 'px', height: Math.round(props.size * 0.75) + 'px' }"
    viewBox="0 0 40 30"
    shape-rendering="crispEdges"
    aria-hidden="true"
  >
    <!-- 场景底色光晕（像素椭圆） -->
    <rect
      v-for="h in view.halo"
      :key="h.k"
      :x="h.x"
      :y="h.y"
      :width="h.w"
      :height="h.h"
      :fill="h.c"
    />
    <!-- 点阵 / 落地阴影 / 星芒与彩屑（无描边） -->
    <rect
      v-for="b in view.back"
      :key="b.k"
      :x="b.x"
      :y="b.y"
      :width="b.w"
      :height="b.h"
      :fill="b.c"
      :opacity="b.o"
    />
    <!-- 主体：toRects 统一展开：先全部粗描边、再全部填充 -->
    <rect
      v-for="r in view.rects"
      :key="r.k"
      :x="r.x"
      :y="r.y"
      :width="r.w"
      :height="r.h"
      :fill="r.c"
    />
  </svg>
</template>

<style scoped>
.scene { display: block; margin: 0 auto; flex-shrink: 0; }
</style>
