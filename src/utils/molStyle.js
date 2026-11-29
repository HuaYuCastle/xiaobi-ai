/* 结构图尺寸与倍率的唯一来源（v1.15 起）。
 *
 * 此前 chat.vue / history.vue 走 molsRender 内部的一套数字，大图页 mols.vue 另存
 * 一个 K=45，三处各自维护——改一处不改另一处，同一分子在两页的大小就会不一致。
 * 这里只放常量，不引入依赖，任何页面都可以直接引用。
 *
 * 高度上限是硬约束：936x280 屏扣除顶栏（约 58px）、AI 头（约 25px）、输入栏
 * （约 60px）后，消息区只剩约 135px。图卡高度一律 ≤110，否则分子下半截会被
 * 输入栏挡住（真机截图曾表现为「苯环只画出上半」）。
 */

export var BOX = {
  small: { w: 196, h: 88 },   // 并排三列
  two: { w: 300, h: 96 },     // 并排两列
  mid: { w: 420, h: 104 },    // 单列小分子
  wide: { w: 860, h: 106 },   // 单列，重原子 > 14
  big: { w: 860, h: 110 },    // 单列，重原子 > 20
  probe: { w: 300, h: 110 },  // 审计阶段试探布局用的尺寸
  eq: { w: 176, h: 92 }       // 方程式反应式行：4 物质 + 3 箭头 ≈ 836px < 908
}

// 大图页：1 个键长 = K 像素。45 时标签约 19px，与正文 18px 同级。
export var BIG_K = 45
export var ZOOM_MIN = 28
export var ZOOM_MAX = 76
export var ZOOM_STEP = 14

// 大图页缩放档位（按 K 递增，供 UI 逐个切换）
export function zoomLevels() {
  var out = []
  for (var k = ZOOM_MIN; k <= ZOOM_MAX; k += ZOOM_STEP) out.push(k)
  return out
}
