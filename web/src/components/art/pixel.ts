// 像素风插画工具集
// 约定：图形由「像素块」拼成，块坐标是整数栅格；先铺全部描边（并集），再铺填充，
// 这样相邻块之间不会出现多余黑缝，外轮廓得到统一的粗描边。

export type Shape = { x: number; y: number; w: number; h: number; c: string }
export type Rect = { x: number; y: number; w: number; h: number; c: string; k: string }

/** 深棕描边，与 p2 像素猫一致 */
export const OUTLINE = '#3B2412'

/** 把像素块展开为可渲染的 rect 序列（描边 → 填充） */
export function toRects(shapes: Shape[]): Rect[] {
  const outlines: Rect[] = []
  const fills: Rect[] = []
  shapes.forEach(function (s, i) {
    outlines.push({ x: s.x - 1, y: s.y - 1, w: s.w + 2, h: s.h + 2, c: OUTLINE, k: 'o' + i })
  })
  shapes.forEach(function (s, i) {
    fills.push({ x: s.x, y: s.y, w: s.w, h: s.h, c: s.c, k: 'f' + i })
  })
  return outlines.concat(fills)
}

/** 由「行宽表」生成堆叠像素块：每行给出起始 x 与宽度 */
export function rows(list: Array<[number, number, number]>, c: string): Shape[] {
  return list.map(function (r) { return { x: r[1], y: r[0], w: r[2], h: 1, c: c } })
}

/** 暖色主调 */
export const P = {
  outline: OUTLINE,
  cream: '#FFF6E4',
  cream2: '#FFE9C4',
  sand: '#F6DDB4',
  orange: '#F7A83C',
  orangeLt: '#FFC15E',
  orangeDk: '#E58C22',
  orangeDeep: '#C97721',
  green: '#7BC142',
  greenDk: '#4E9A2A',
  greenLt: '#A5DB6A',
  pink: '#F58A6B',
  pinkLt: '#FFB3A0',
  blue: '#4D6BFE',
  blueLt: '#8FA4FF',
  blueDk: '#2E4AC4',
  navy: '#22307A',
  sky: '#CDE0FF',
  red: '#D9473F',
  redLt: '#F58A82',
  gray: '#D8DCE6',
  grayDk: '#A9B0C0',
  white: '#FFFFFF',
  shadow: '#D9E1F2',
  amber: '#F5A524',
  amberLt: '#FBD27A',
  teal: '#3FB9A3',
  purple: '#8A6BE0'
}
