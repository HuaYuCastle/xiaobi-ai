/* 电子式（Lewis 结构）渲染 —— v1.14.0
 *
 * 与结构式（mol.js）的分工：
 *   结构式 = 键线式，省略 H、用线表示键；
 *   电子式 = 所有原子写明元素符号，键画成"共用电子对"的圆点，孤对电子点
 *            在原子周围，离子外面套方括号并标电荷。
 *
 * 支持范围刻意收窄，只做高中题里真正会考的小分子/离子：
 *   - 单组分或 . 分隔的多组分（NaCl、Na2O2、NH4Cl）
 *   - 非环、非芳香（芳香环是离域电子，点阵写法本身有争议）
 *   - 重原子 <= 6、总原子 <= 13（再多在 300px 宽里必然糊成一团）
 * 超出范围一律返回 null 并给出可读原因，不做"画一半"。
 *
 * 孤对电子对数 = (价电子数 − 形式电荷 − Σ键级 − 隐式氢数) / 2，
 * 算出来是负数或半整数说明价态不合法，直接拒画——这比画错强。
 */
import { inspectSmiles, primsToSvg, svgUri } from './mol.js'
import { GLYPHS } from './glyphs.js'

// 价电子数。金属也收：离子化合物的电子式里，金属阳离子就是"符号 + 电荷"，
// 不画电子（Na⁺ 的 3s 电子已经失去），所以 lone 算出来正好是 0。
var VAL = {
  H: 1, Li: 1, Na: 1, K: 1, Be: 2, Mg: 2, Ca: 2, Ba: 2, B: 3, Al: 3,
  C: 4, Si: 4, N: 5, P: 5, O: 6, S: 6, F: 7, Cl: 7, Br: 7, I: 7, Zn: 2, Ag: 1
}

var LEN = 1.3        // 键长（与 mol.js 同一坐标单位）
var FS = 0.52        // 字号
var DOT_R = 0.035    // 圆点半径
var DOT_SEP = 0.105  // 共用电子对之间的间距
var LONE_R = 0.42    // 孤对电子离原子中心的距离

function failReason(smiles) {
  var chk = inspectSmiles(smiles)
  if (!chk || !chk.ok) return '电子式：SMILES 无法解析'
  var g = chk.graph
  if (g.rings && g.rings.length) return '电子式暂不画环状结构（芳香环的电子是离域的），请看结构简式'
  if (g.atoms.length > 6) return '电子式只画到 6 个重原子，这个结构请参考结构简式'
  return ''
}

export function lewisReason(smiles) {
  var s = String(smiles || '')
  if (!s) return '电子式：缺少结构'
  var parts = s.split('.')
  for (var i = 0; i < parts.length; i++) {
    if (!parts[i]) continue
    var r = failReason(parts[i])
    if (r) return r
    var chk = inspectSmiles(parts[i])
    if (chk && chk.ok && chk.graph.atoms.length > 13) return '电子式只画到 13 个原子，这个结构请参考结构简式'
  }
  return ''
}

// ---------------- 结构展开：显式写出氢 ----------------

function expand(g) {
  var atoms = []
  var adj = []
  var i
  for (i = 0; i < g.atoms.length; i++) {
    var a = g.atoms[i]
    if (!VAL[a.sym]) return { err: '电子式不支持该元素：' + a.sym }
    atoms.push({ sym: a.sym, charge: a.charge || 0, h: 0, heavy: true })
    adj.push([])
  }
  for (i = 0; i < g.bonds.length; i++) {
    var b = g.bonds[i]
    var ord = (g.order && g.order[i] !== undefined) ? g.order[i] : b.order
    var r = Math.round(ord)
    if (!r || r > 3) return { err: '电子式只画单、双、三键' }
    adj[b.a].push({ to: b.b, order: r })
    adj[b.b].push({ to: b.a, order: r })
  }
  for (i = 0; i < g.atoms.length; i++) {
    var hc = g.atoms[i].h || 0
    for (var k = 0; k < hc; k++) {
      var id = atoms.length
      atoms.push({ sym: 'H', charge: 0, h: 0, heavy: false })
      adj.push([{ to: i, order: 1 }])
      adj[i].push({ to: id, order: 1 })
    }
  }
  // 孤对电子
  for (i = 0; i < atoms.length; i++) {
    var at = atoms[i]
    if (at.sym === 'H') { at.lone = 0; continue }
    var used = 0
    for (var j = 0; j < adj[i].length; j++) used += adj[i][j].order
    var lone = VAL[at.sym] - at.charge - used
    if (lone < 0 || lone % 2) return { err: '价态不合法，无法画电子式（' + at.sym + '）' }
    at.lone = lone
  }
  return { atoms: atoms, adj: adj }
}

// ---------------- 布局：教科书网格 ----------------
//
// v1.17 之前这里按"键级之和最大的原子为根、扇区展开"摆放——那是键线式的
// 逻辑，电子式照搬后链式分子整条斜挂（H2O2 两个 O 一高一低，真机客户投诉
// "乱七八糟一点都不整齐"）。
//
// 教科书电子式是示意画法：重原子主链水平一字排开，H 与支链在上/下/外侧
// 90° 方向展开（乙酸就是 H-C-C(=O)-OH 那张标准图）。这里按同样的网格摆：
//   1. 重原子树取最长路径作主链，水平放在 y=0；
//   2. 从主链 BFS 放剩余原子，每个原子有上/下/左/右四个方向槽，
//      父方向已占，子原子按 [左, 右, 上, 下] 优先级取空槽；
//      目标格子已被别的原子占住时顺延到下一个空槽（支链分子的分支 O 的 H
//      和链端 C 的上 H 会抢同一格，不查占用就叠在一起，minDist=0）；
//   3. 四个格子全被占时才斜向放置（本范围内不应触发，兜底防重叠）；
//   4. 孤对方向由 loneDirs 按键角度空隙分布（多键时单个空隙放正中）。

function layout(atoms, adj) {
  var n = atoms.length
  var pos = new Array(n)
  var heavy = []
  for (var i = 0; i < n; i++) if (atoms[i].heavy) heavy.push(i)

  // 四个方向槽（屏幕坐标 y 向下为正，U 是 -y）
  var DIRS = [{ x: 0, y: -1 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 1, y: 0 }]

  if (!heavy.length) {
    // 全是 H（本实现范围外，兜底一字排开不重叠）
    for (var h0 = 0; h0 < n; h0++) pos[h0] = { x: h0 * LEN, y: 0 }
    return pos
  }

  // 每个原子已占用的方向槽（指向已放置的邻居）+ 全局格子占用表
  var used = []
  for (i = 0; i < n; i++) used.push({})
  var cellUsed = {}

  function cellKey(x, y) { return Math.round(x * 100) + ':' + Math.round(y * 100) }

  function markCell(p) { cellUsed[cellKey(p.x, p.y)] = 1 }

  function cellFree(px, py, d) {
    return !cellUsed[cellKey(px + DIRS[d].x * LEN, py + DIRS[d].y * LEN)]
  }

  function place(child, parent, d) {
    pos[child] = { x: pos[parent].x + DIRS[d].x * LEN, y: pos[parent].y + DIRS[d].y * LEN }
    used[parent][d] = 1
    used[child][(d + 2) % 4] = 1
    markCell(pos[child])
  }

  // 重原子树的最长路径（两次 BFS 取直径）
  function bfs(start) {
    var dist = {}, par = {}
    dist[start] = 0
    var q = [start], head = 0, best = start
    while (head < q.length) {
      var cur = q[head++]
      for (var k = 0; k < adj[cur].length; k++) {
        var to = adj[cur][k].to
        if (!atoms[to].heavy || dist[to] !== undefined) continue
        dist[to] = dist[cur] + 1
        par[to] = cur
        // 同距离时优先带 H 的端点（-OH 作链端比 =O 作链端更贴教科书排法）
        if (dist[to] > dist[best] ||
            (dist[to] === dist[best] && adj[to].length > adj[best].length)) best = to
        q.push(to)
      }
    }
    return { best: best, par: par }
  }

  var path = []
  if (heavy.length > 1) {
    var f1 = bfs(heavy[0]).best
    var f2 = bfs(f1)
    var cur = f2.best
    while (cur !== undefined) { path.push(cur); cur = f2.par[cur] }
    path.reverse()
  } else {
    path = [heavy[0]]
  }

  // 主链水平：y=0，从左到右
  for (var p = 0; p < path.length; p++) pos[path[p]] = { x: p * LEN, y: 0 }
  for (p = 0; p < path.length; p++) {
    if (p > 0) used[path[p]][2] = 1          // L 被主链前一个占用
    if (p < path.length - 1) used[path[p]][3] = 1  // R 被主链后一个占用
    markCell(pos[path[p]])
  }

  // 从主链出发 BFS 放完剩余原子；空槽优先级 [L, R, U, D]——
  // 水平优先，链端原子（H2O2 的 H、乙醇的 -OH）才不会翘上去。
  // 目标格子被占时顺延下一个空槽；全被占才斜向兜底。
  var DIR_ORDER = [2, 3, 0, 1]
  var queue = path.slice()
  var head = 0
  while (head < queue.length) {
    var at = queue[head++]
    var free = []
    for (var oi = 0; oi < 4; oi++) {
      var d0 = DIR_ORDER[oi]
      if (!used[at][d0]) free.push(d0)
    }
    var kid = 0
    for (var k2 = 0; k2 < adj[at].length; k2++) {
      var to2 = adj[at][k2].to
      if (pos[to2]) continue
      var d1 = -1
      for (var fi = 0; fi < free.length; fi++) {
        if (cellFree(pos[at].x, pos[at].y, free[fi])) { d1 = free.splice(fi, 1)[0]; break }
      }
      if (d1 < 0 && free.length) d1 = free.shift()      // 格子全占：退回第一个空槽
      if (d1 < 0) {
        // 超过 4 个方向（超出价态范围，兜底）：斜向摆放避免重叠
        var ang = -Math.PI / 2 + kid * Math.PI / 2
        pos[to2] = { x: pos[at].x + Math.cos(ang) * LEN, y: pos[at].y + Math.sin(ang) * LEN }
        used[to2][1] = 1
        markCell(pos[to2])
      } else {
        place(to2, at, d1)
      }
      kid++
      queue.push(to2)
    }
  }
  return pos
}

// ---------------- 出图 ----------------

// 标签半宽按字形表的实际字宽算，否则 'Na'、'Cl' 这类两字母符号会被包围盒裁掉
function labelHalf(sym) {
  var w = 0
  for (var i = 0; i < sym.length; i++) {
    var g = GLYPHS[sym.charAt(i)]
    if (g) w += g[0] * FS
  }
  return w / 2 + 0.05
}

function hillFormula(atoms) {
  var cnt = {}
  for (var i = 0; i < atoms.length; i++) cnt[atoms[i].sym] = (cnt[atoms[i].sym] || 0) + 1
  var out = ''
  if (cnt.C) { out += 'C' + (cnt.C > 1 ? cnt.C : ''); if (cnt.H) { out += 'H' + (cnt.H > 1 ? cnt.H : ''); } }
  else if (cnt.H) out += 'H' + (cnt.H > 1 ? cnt.H : '')
  var rest = []
  for (var k in cnt) if (k !== 'C' && k !== 'H') rest.push(k)
  rest.sort()
  for (var j = 0; j < rest.length; j++) out += rest[j] + (cnt[rest[j]] > 1 ? cnt[rest[j]] : '')
  return out
}

/** 孤对方向：优先放进"没有键"的角度空隙里。
 *  网格布局下键角都是 90° 的倍数，空隙干净：
 *  - 单键：孤对放 90°/270°/180°（绝不贴着键）；
 *  - 多键：每个空隙只分到一对时放空隙正中（H2O 的两对正好在上/下）。 */
function loneDirs(bondAngles, pairs) {
  var out = []
  if (!pairs) return out
  if (!bondAngles.length) {
    for (var i = 0; i < pairs; i++) out.push(-Math.PI / 2 + i * 2 * Math.PI / Math.max(pairs, 1))
    return out
  }
  if (bondAngles.length === 1) {
    var b0 = bondAngles[0]
    var cand = [Math.PI / 2, -Math.PI / 2, Math.PI]
    for (var j = 0; j < pairs && j < cand.length; j++) out.push(b0 + cand[j])
    return out
  }
  var a = bondAngles.slice().sort(function (x, y) { return x - y })
  var gaps = []
  for (var q = 0; q < a.length; q++) {
    var s = a[q]
    var e = (q + 1 < a.length) ? a[q + 1] : a[0] + Math.PI * 2
    gaps.push({ s: s, w: e - s })
  }
  gaps.sort(function (x, y) { return y.w - x.w })
  // 每个空隙分到几对（轮转），只有一对时放正中
  var counts = []
  for (var g0 = 0; g0 < gaps.length; g0++) counts.push(0)
  for (var k = 0; k < pairs; k++) counts[k % gaps.length]++
  var placed = []
  for (var g1 = 0; g1 < gaps.length; g1++) placed.push(0)
  for (var k2 = 0; k2 < pairs; k2++) {
    var gi = k2 % gaps.length
    var g = gaps[gi]
    if (counts[gi] === 1) {
      out.push(g.s + g.w / 2)
    } else {
      var step = g.w / (counts[gi] + 1)
      out.push(g.s + step * (placed[gi] + 1))
    }
    placed[gi]++
  }
  return out
}

function build(smiles) {
  var parts = String(smiles).split('.')
  var comps = []
  for (var i = 0; i < parts.length; i++) {
    if (!parts[i]) continue
    var chk = inspectSmiles(parts[i])
    if (!chk || !chk.ok) return { err: '电子式：SMILES 无法解析' }
    if (chk.graph.rings && chk.graph.rings.length) {
      return { err: '电子式暂不画环状结构（芳香环的电子是离域的），请看结构简式' }
    }
    if (chk.graph.atoms.length > 6) {
      return { err: '电子式只画到 6 个重原子，这个结构请参考结构简式' }
    }
    var ex = expand(chk.graph)
    if (ex.err) return { err: ex.err }
    if (ex.atoms.length > 13) return { err: '电子式只画到 13 个原子，这个结构请参考结构简式' }
    ex.graph = chk.graph
    ex.pos = layout(ex.atoms, ex.adj)
    comps.push(ex)
  }
  if (!comps.length) return { err: '电子式：缺少结构' }
  return { comps: comps }
}

export function lewisInfo(smiles, color, boxW, boxH) {
  var r = build(smiles)
  if (r.err) return null
  var comps = r.comps
  var prims = []
  var minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9
  function markDot(x, y, rad) {
    if (x - rad < minX) minX = x - rad
    if (y - rad < minY) minY = y - rad
    if (x + rad > maxX) maxX = x + rad
    if (y + rad > maxY) maxY = y + rad
  }
  function markBox(x, y, hw, hh) {
    if (x - hw < minX) minX = x - hw
    if (y - hh < minY) minY = y - hh
    if (x + hw > maxX) maxX = x + hw
    if (y + hh > maxY) maxY = y + hh
  }

  var offsetX = 0
  var totalCharge = 0
  var allAtoms = []
  for (var ci = 0; ci < comps.length; ci++) {
    var c = comps[ci]
    var pos = c.pos
    var atoms = c.atoms
    var chg = 0
    for (var q0 = 0; q0 < atoms.length; q0++) chg += atoms[q0].charge
    totalCharge += chg
    for (var q1 = 0; q1 < atoms.length; q1++) allAtoms.push(atoms[q1])

    // 本组分包围盒（用于方括号与横向排列）
    var cx0 = 1e9, cy0 = 1e9, cx1 = -1e9, cy1 = -1e9
    var cbox = function (x, y, hw, hh) {
      if (x - hw < cx0) cx0 = x - hw
      if (y - hh < cy0) cy0 = y - hh
      if (x + hw > cx1) cx1 = x + hw
      if (y + hh > cy1) cy1 = y + hh
    }

    // 键：画成共用电子对
    for (var b = 0; b < c.graph.bonds.length; b++) {
      var bd = c.graph.bonds[b]
      var ord = Math.round((c.graph.order && c.graph.order[b] !== undefined) ? c.graph.order[b] : bd.order)
      var p1 = pos[bd.a]
      var p2 = pos[bd.b]
      if (!p1 || !p2) continue
      var dx = p2.x - p1.x
      var dy = p2.y - p1.y
      var len = Math.sqrt(dx * dx + dy * dy) || 1
      var ux = dx / len
      var uy = dy / len
      var mx = (p1.x + p2.x) / 2 + offsetX
      var my = (p1.y + p2.y) / 2
      var rows = ord === 1 ? [0] : (ord === 2 ? [-0.075, 0.075] : [-0.13, 0, 0.13])
      for (var rr = 0; rr < rows.length; rr++) {
        for (var ss = 0; ss < 2; ss++) {
          var along = rows[rr]
          var perp = ss === 0 ? -DOT_SEP / 2 : DOT_SEP / 2
          var px = mx + ux * along - uy * perp
          var py = my + uy * along + ux * perp
          prims.push({ t: 'd', x: px, y: py, r: DOT_R })
          markDot(px, py, DOT_R)
          cbox(px, py, DOT_R, DOT_R)
        }
      }
    }
    // 重原子之间的键也要覆盖 H：上面只遍历了 graph.bonds（重-重），H 的键单独画
    for (var ai = 0; ai < atoms.length; ai++) {
      var A = atoms[ai]
      if (A.heavy) continue
      var par = c.adj[ai][0]
      if (!par) continue
      var ph = pos[ai]
      var pp = pos[par.to]
      if (!ph || !pp) continue
      var hx = ph.x + offsetX
      var hy = ph.y
      var qx = pp.x + offsetX
      var qy = pp.y
      var ddx = qx - hx
      var ddy = qy - hy
      var ln = Math.sqrt(ddx * ddx + ddy * ddy) || 1
      var mx2 = (hx + qx) / 2
      var my2 = (hy + qy) / 2
      var nx = -ddy / ln
      var ny = ddx / ln
      for (var s2 = 0; s2 < 2; s2++) {
        var perp2 = s2 === 0 ? -DOT_SEP / 2 : DOT_SEP / 2
        var ex = mx2 + nx * perp2
        var ey = my2 + ny * perp2
        prims.push({ t: 'd', x: ex, y: ey, r: DOT_R })
        markDot(ex, ey, DOT_R)
        cbox(ex, ey, DOT_R, DOT_R)
      }
    }

    // 原子符号 + 孤对
    for (var k = 0; k < atoms.length; k++) {
      var at = atoms[k]
      var P = pos[k]
      if (!P) continue
      var ax = P.x + offsetX
      var ay = P.y
      // 元素符号必须逐字符拆成 token：字形表是按单字符索引的，
      // 整串 'Na' 查不到，会画出一个空方括号（真机实测）。
      var stoks = []
      for (var sc = 0; sc < at.sym.length; sc++) stoks.push([at.sym.charAt(sc), 0])
      prims.push({ t: 'g', toks: stoks, x: ax, y: ay })
      var hw = labelHalf(at.sym) + 0.06
      var hh = FS * 0.55
      markBox(ax, ay, hw, hh)
      cbox(ax, ay, hw, hh)

      var angs = []
      for (var m = 0; m < c.adj[k].length; m++) {
        var nb = c.adj[k][m].to
        var P2 = pos[nb]
        if (!P2) continue
        angs.push(Math.atan2(P2.y - P.y, P2.x - P.x))
      }
      var dirs = loneDirs(angs, (at.lone || 0) / 2)
      for (var d = 0; d < dirs.length; d++) {
        var ux2 = Math.cos(dirs[d])
        var uy2 = Math.sin(dirs[d])
        for (var t = 0; t < 2; t++) {
          var side = t === 0 ? -0.055 : 0.055
          var lx = ax + ux2 * LONE_R - uy2 * side
          var ly = ay + uy2 * LONE_R + ux2 * side
          prims.push({ t: 'd', x: lx, y: ly, r: DOT_R })
          markDot(lx, ly, DOT_R)
          cbox(lx, ly, DOT_R, DOT_R)
        }
      }

      // 原子上的电荷（如 NH4+ 的 N、OH- 的 O）
      if (at.charge) {
        var toks = []
        if (Math.abs(at.charge) > 1) toks.push([String(Math.abs(at.charge)), 1])
        toks.push([at.charge > 0 ? '+' : '-', 1])
        prims.push({ t: 'g', toks: toks, x: ax + 0.34, y: ay - 0.3 })
        markBox(ax + 0.34, ay - 0.3, 0.2, 0.2)
        cbox(ax + 0.34, ay - 0.3, 0.2, 0.2)
      }
    }

    // 离子：套方括号 + 外标电荷
    if (chg !== 0) {
      var pad = 0.24
      var x0 = cx0 - pad
      var x1 = cx1 + pad
      var y0 = cy0 - pad
      var y1 = cy1 + pad
      var tick = 0.16
      prims.push({ t: 'l', x1: x0 + tick, y1: y0, x2: x0, y2: y0 })
      prims.push({ t: 'l', x1: x0, y1: y0, x2: x0, y2: y1 })
      prims.push({ t: 'l', x1: x0, y1: y1, x2: x0 + tick, y2: y1 })
      prims.push({ t: 'l', x1: x1 - tick, y1: y0, x2: x1, y2: y0 })
      prims.push({ t: 'l', x1: x1, y1: y0, x2: x1, y2: y1 })
      prims.push({ t: 'l', x1: x1, y1: y1, x2: x1 - tick, y2: y1 })
      markBox(x0, y0, 0.02, 0.02)
      markBox(x1, y1, 0.02, 0.02)
      var ctoks = []
      if (Math.abs(chg) > 1) ctoks.push([String(Math.abs(chg)), 1])
      ctoks.push([chg > 0 ? '+' : '-', 1])
      prims.push({ t: 'g', toks: ctoks, x: x1 + 0.3, y: y0 + 0.06 })
      markBox(x1 + 0.3, y0 + 0.06, 0.24, 0.24)
      offsetX = x1 + 0.62 - cx0
    } else {
      offsetX = cx1 + 0.5 - cx0
    }
  }

  if (minX > maxX) return null
  var bbox = { x: minX, y: minY, w: Math.max(0.6, maxX - minX), h: Math.max(0.6, maxY - minY) }
  var geo = {
    bbox: bbox,
    color: color || '#eef2fa',
    lw: 0.055,
    fs: FS,
    prims: prims,
    atoms: allAtoms.length,
    formula: hillFormula(allAtoms),
    charge: totalCharge,
    issues: [],
    graph: comps.length === 1 ? comps[0].graph : null
  }
  var cw = bbox.w + 0.5
  var chh = bbox.h + 0.5
  var scale = Math.min(boxW / cw, boxH / chh)
  var pw = Math.max(16, Math.round(cw * scale))
  var ph = Math.max(16, Math.round(chh * scale))
  return {
    uri: svgUri(primsToSvg(geo, pw, ph)),
    w: pw,
    h: ph,
    ar: cw / chh,
    atoms: allAtoms.length,
    formula: geo.formula,
    charge: totalCharge,
    issues: [],
    graph: geo.graph
  }
}

/** 调试/测试用：返回每个组分的原子坐标（网格布局的几何断言靠它）。
 *  返回 [{ sym, x, y }] 的数组（按组分），拒画时返回 null。 */
export function lewisPositions(smiles) {
  var r = build(smiles)
  if (r.err) return null
  var out = []
  for (var ci = 0; ci < r.comps.length; ci++) {
    var c = r.comps[ci]
    var comp = []
    for (var k = 0; k < c.atoms.length; k++) {
      comp.push({ sym: c.atoms[k].sym, x: c.pos[k].x, y: c.pos[k].y })
    }
    out.push(comp)
  }
  return out
}
