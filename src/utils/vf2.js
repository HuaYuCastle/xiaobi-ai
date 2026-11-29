/* 图同构引擎（VF2）——v1.18.1
 *
 * 用途：把「中文名称解析出的参照结构」与「模型画的 SMILES 结构」做同构比对。
 * 名称是异丙醇、骨架画成丙醇这类硬伤，分子式与价态审计都发现不了
 * （两者分子式相同、价态正常），只有图同构能抓住。
 *
 * 匹配口径：
 *   - 原子：元素符号 + 电荷。隐式 H 不参与（重原子图 + 键级已足以区分
 *     高中命名的异构体：丙醛/丙酮、乙酸/甲酸甲酯靠连接性区分）。
 *   - 键：芳香环内一律归为「芳香键」（两侧原子都带 arom 标记时），
 *     其余按键级 1/2/3 精确匹配。这样苯环无论写成 c1ccccc1（芳香记法）
 *     还是 C1=CC=CC=C1（Kekulé），与参照结构的苯环都能对上；
 *     而环己烷（无双键）对不上苯环——这正是要抓的错误。
 */

/* 环内交替单双键的 6 元环补标芳香（大写 Kekulé 输入没有 arom 标记）。
 * 不改原图，返回每原子 0/1 数组。醌这类「环内不交替」的不会被标。 */
export function detectAromatic(g) {
  var n = g.atoms.length
  var out = new Array(n)
  for (var i = 0; i < n; i++) out[i] = g.atoms[i].arom ? 1 : 0
  var HET = { C: 1, N: 1, O: 1, S: 1, P: 1, B: 1 }
  var rings = g.rings || []
  for (var r = 0; r < rings.length; r++) {
    var ra = rings[r].atoms
    if (ra.length !== 6) continue
    var ok = true
    var orders = []
    for (var k = 0; k < 6; k++) {
      if (!HET[g.atoms[ra[k]].sym]) { ok = false; break }
    }
    if (!ok) continue
    var rb = rings[r].bonds
    if (rb.length !== 6) continue
    for (var b = 0; b < 6; b++) {
      var o = g.order && g.order[rb[b]] !== undefined ? g.order[rb[b]] : g.bonds[rb[b]].order
      if (o !== 1 && o !== 2) { ok = false; break }
      orders.push(o)
    }
    if (!ok) continue
    for (var k2 = 0; k2 < 6; k2++) {
      if (orders[k2] === orders[(k2 + 1) % 6]) { ok = false; break }
    }
    if (!ok) continue
    for (var m = 0; m < 6; m++) out[ra[m]] = 1
  }
  return out
}

/* 键的匹配类别：芳香环内 'A'，其余 1/2/3 */
export function bondClass(g, arom, bi) {
  var bd = g.bonds[bi]
  var o = g.order && g.order[bi] !== undefined ? g.order[bi] : bd.order
  if (o === 1.5) return 'A'
  if (arom[bd.a] && arom[bd.b]) return 'A'
  return o
}

/* 参照图与被检图是否同构。
 * 两图格式：{ atoms:[{sym,charge}], bonds:[{a,b}], order:[...], arom:[0/1...] }
 * order/arom 可省略（省略时按全单键/非芳香处理）。 */
export function graphsIsomorphic(ga, gb) {
  var na = ga.atoms.length
  var nb = gb.atoms.length
  if (na !== nb) return false
  if (ga.bonds.length !== gb.bonds.length) return false

  var aromA = ga.arom || detectAromatic(ga)
  var aromB = gb.arom || detectAromatic(gb)

  // 度数与键类别多重集预筛：不同构的多数在这里就被挡掉
  var degA = new Array(na), degB = new Array(nb)
  var clsA = {}, clsB = {}
  for (var i = 0; i < na; i++) degA[i] = 0
  for (var j = 0; j < nb; j++) degB[j] = 0
  for (var b1 = 0; b1 < ga.bonds.length; b1++) {
    var ba = ga.bonds[b1]
    degA[ba.a]++; degA[ba.b]++
    var c1 = String(bondClass(ga, aromA, b1))
    clsA[c1] = (clsA[c1] || 0) + 1
  }
  for (var b2 = 0; b2 < gb.bonds.length; b2++) {
    var bb = gb.bonds[b2]
    degB[bb.a]++; degB[bb.b]++
    var c2 = String(bondClass(gb, aromB, b2))
    clsB[c2] = (clsB[c2] || 0) + 1
  }
  for (var k in clsA) if (clsA[k] !== clsB[k]) return false

  // 按元素+电荷+度数给参照原子排序：约束最强的先匹配，剪枝最快
  var order = []
  for (var o0 = 0; o0 < na; o0++) order.push(o0)
  order.sort(function (x, y) {
    var la = ga.atoms[x].sym + '|' + (ga.atoms[x].charge || 0) + '|' + degA[x]
    var lb = ga.atoms[y].sym + '|' + (ga.atoms[y].charge || 0) + '|' + degA[y]
    if (la !== lb) return la < lb ? -1 : 1
    return degA[y] - degA[x]
  })

  // 按同 label 分桶：参照原子在每层只在自己的桶里找候选
  var buckets = {}
  for (var c0 = 0; c0 < nb; c0++) {
    var lab = gb.atoms[c0].sym + '|' + (gb.atoms[c0].charge || 0) + '|' + degB[c0]
    if (!buckets[lab]) buckets[lab] = []
    buckets[lab].push(c0)
  }

  var core = new Array(nb)      // 被检图原子 → 参照图原子
  var rev = new Array(na)       // 参照图原子 → 被检图原子（O(1) 反查）
  var used = new Array(nb)
  for (var z = 0; z < nb; z++) { core[z] = -1; used[z] = false }
  for (var z2 = 0; z2 < na; z2++) rev[z2] = -1

  // 参照图邻接：atom → [{to, cls, bond}]
  var adjA = []
  for (var a0 = 0; a0 < na; a0++) adjA.push([])
  for (var b3 = 0; b3 < ga.bonds.length; b3++) {
    var bd3 = ga.bonds[b3]
    var cl3 = bondClass(ga, aromA, b3)
    adjA[bd3.a].push({ to: bd3.b, cls: cl3 })
    adjA[bd3.b].push({ to: bd3.a, cls: cl3 })
  }
  var adjB = []
  for (var a1 = 0; a1 < nb; a1++) adjB.push([])
  for (var b4 = 0; b4 < gb.bonds.length; b4++) {
    var bd4 = gb.bonds[b4]
    var cl4 = bondClass(gb, aromB, b4)
    adjB[bd4.a].push({ to: bd4.b, cls: cl4 })
    adjB[bd4.b].push({ to: bd4.a, cls: cl4 })
  }

  function feasible(r, c) {
    // 已匹配邻居必须一一对应且键类别相同；被检原子不得有额外的已匹配邻居
    var seenB = {}
    var cntA = 0
    for (var k = 0; k < adjA[r].length; k++) {
      var e = adjA[r][k]
      var cm = rev[e.to]
      if (cm < 0) continue
      cntA++
      var found = false
      for (var q = 0; q < adjB[c].length; q++) {
        var e2 = adjB[c][q]
        if (e2.to === cm && e2.cls === e.cls && !seenB[e2.to]) {
          found = true
          seenB[e2.to] = 1
          break
        }
      }
      if (!found) return false
    }
    // c 的已匹配邻居数量必须恰好等于 r 的已匹配邻居数量（多一条都算额外边）
    var cntB = 0
    for (var q2 = 0; q2 < adjB[c].length; q2++) if (core[adjB[c][q2].to] >= 0) cntB++
    if (cntB !== cntA) return false
    return true
  }

  function dfs(d) {
    if (d >= order.length) return true
    var r = order[d]
    var lab = ga.atoms[r].sym + '|' + (ga.atoms[r].charge || 0) + '|' + degA[r]
    var cands = buckets[lab] || []
    for (var i = 0; i < cands.length; i++) {
      var c = cands[i]
      if (used[c]) continue
      if (!feasible(r, c)) continue
      used[c] = true
      core[c] = r
      rev[r] = c
      if (dfs(d + 1)) return true
      rev[r] = -1
      core[c] = -1
      used[c] = false
    }
    return false
  }

  return dfs(0)
}
