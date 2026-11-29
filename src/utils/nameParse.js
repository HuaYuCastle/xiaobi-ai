/* 中文系统命名 → 参照结构图（v1.18.1）
 *
 * 与 vf.js 配套：名称解析出参照图，与模型画的 SMILES 图做同构比对。
 * 只覆盖系统命名的高中子集；解析不了返回 null，调用方跳过核对，
 * 绝不因为「解析不了」而拦截——误拦的代价（好图不出）远高于漏放。
 *
 * 语法范围：
 *   链烃（烷/烯/炔/二烯 + 取代基）、环烃、醇/醛/酮/酸/酯/胺/腈/醚、
 *   苯系（甲苯/二甲苯/苯酚/苯胺/苯甲酸/邻间对…）、稠环与杂环走固定表。
 *   俗名（乳酸、阿司匹林、葡萄糖…）不解析，由结构库兜底。
 *
 * 编号口径：按名称字面位置挂取代基（1 起从链左端）。同一分子从另一端
 * 编号得到的图同构，所以字面构造不会把 2-甲基丁烷错画成 3-甲基丁烷。
 */

var NUM = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 }
var NUM_MAX = 10
/* 链长用天干（甲乙丙丁…），倍数用数字（一二三…），两套不能混 */
var GAN = { 甲: 1, 乙: 2, 丙: 3, 丁: 4, 戊: 5, 己: 6, 庚: 7, 辛: 8, 壬: 9, 癸: 10 }
var GAN_CLS = '甲乙丙丁戊己庚辛壬癸'

function newGraph() {
  // 不放 arom 数组（空数组是 truthy，会让 vf2 误以为已提供芳香标记）；
  // 芳香性由 detectAromatic 从 atoms[].arom 现算
  return { atoms: [], bonds: [], order: [] }
}

function A(g, sym, charge) {
  g.atoms.push({ sym: sym, charge: charge || 0, arom: 0 })
  return g.atoms.length - 1
}

function B(g, a, b, order) {
  g.bonds.push({ a: a, b: b })
  g.order.push(order || 1)
  return g.bonds.length - 1
}

/* 把 a-b 之间已有的键升级为指定键级（chain 已建单键，烯/炔在这里改级） */
function setOrd(g, a, b, ord) {
  for (var i = 0; i < g.bonds.length; i++) {
    var bd = g.bonds[i]
    if ((bd.a === a && bd.b === b) || (bd.a === b && bd.b === a)) {
      g.order[i] = ord
      return
    }
  }
  B(g, a, b, ord)
}

function chain(g, n) {
  var out = []
  for (var i = 0; i < n; i++) out.push(A(g, 'C'))
  for (var k = 0; k + 1 < n; k++) B(g, out[k], out[k + 1], 1)
  return out
}

function benzene(g) {
  var out = []
  for (var i = 0; i < 6; i++) {
    var idx = A(g, 'C')
    g.atoms[idx].arom = 1
    out.push(idx)
  }
  for (var k = 0; k < 6; k++) B(g, out[k], out[(k + 1) % 6], k % 2 === 0 ? 2 : 1)
  return out
}

/* 苯环上挂一个取代基：主链原子接到环的 1 号位 */
function phenyl(g) {
  var ring = benzene(g)
  return { ring: ring, at: ring[0] }
}

/* 取代基（前缀）构建：返回 {at, n} —— at 是连接点，n 是占用名称里的「个数」 */
function buildSub(g, word) {
  if (word === '甲基') return { at: A(g, 'C'), n: 1 }
  if (word === '乙基') { var c1 = A(g, 'C'); var c2 = A(g, 'C'); B(g, c1, c2, 1); return { at: c1, n: 1 } }
  if (word === '丙基') { var p = chain(g, 3); return { at: p[0], n: 1 } }
  if (word === '异丙基') { var m = A(g, 'C'); var s1 = A(g, 'C'); var s2 = A(g, 'C'); B(g, m, s1, 1); B(g, m, s2, 1); return { at: m, n: 1 } }
  if (word === '苯基') { var ph = phenyl(g); return { at: ph.at, n: 1 } }
  if (word === '氨基') return { at: A(g, 'N'), n: 1 }
  if (word === '羟基') return { at: A(g, 'O'), n: 1 }
  if (word === '硝基') {
    var n0 = A(g, 'N', 1)
    var o1 = A(g, 'O')
    var o2 = A(g, 'O', -1)
    B(g, n0, o1, 2)
    B(g, n0, o2, 1)
    return { at: n0, n: 1 }
  }
  if (word === '氟' || word === '氯' || word === '溴' || word === '碘') {
    return { at: A(g, word === '氟' ? 'F' : word === '氯' ? 'Cl' : word === '溴' ? 'Br' : 'I'), n: 1 }
  }
  return null
}

/* 羧基 -COOH（经羧碳连接） */
function carboxyl(g, attachTo) {
  var c = A(g, 'C')
  var o1 = A(g, 'O')
  var o2 = A(g, 'O')
  B(g, attachTo, c, 1)
  B(g, c, o1, 2)
  B(g, c, o2, 1)
  return c
}

/* 磺酸基 -SO3H */
function sulfonic(g, attachTo) {
  var s = A(g, 'S')
  B(g, attachTo, s, 1)
  B(g, s, A(g, 'O'), 2)
  B(g, s, A(g, 'O'), 2)
  B(g, s, A(g, 'O'), 1)
}

/* 链母体：kind 决定官能团。返回链原子下标数组（0 号位 = 名称的 1 位） */
function buildChainParent(g, kind, n, locs, subs) {
  var c = chain(g, n)
  function at(i) { return c[i - 1] }
  function put(sub, i) {
    if (i < 1 || i > n) return false
    B(g, at(i), sub.at, 1)
    return true
  }
  var i
  if (kind === 'alkane') {
    for (i = 0; i < subs.length; i++) if (!put(subs[i].sub, subs[i].loc)) return null
  } else if (kind === 'alkene' || kind === 'alkyne') {
    needChain()
    var ord = kind === 'alkene' ? 2 : 3
    if (!locs || !locs.length) return null
    for (i = 0; i < locs.length; i++) {
      var d = locs[i]
      if (d < 1 || d >= n) return null
      setOrd(g, at(d), at(d + 1), ord)
    }
    for (i = 0; i < subs.length; i++) if (!put(subs[i].sub, subs[i].loc)) return null
  } else if (kind === 'alcohol') {
    if (!locs || !locs.length) return null
    for (i = 0; i < locs.length; i++) {
      if (locs[i] < 1 || locs[i] > n) return null
      var oh = A(g, 'O')
      B(g, at(locs[i]), oh, 1)
    }
    for (i = 0; i < subs.length; i++) if (!put(subs[i].sub, subs[i].loc)) return null
  } else if (kind === 'aldehyde') {
    var o1 = A(g, 'O')
    B(g, at(1), o1, 2)
    if (locs && locs.length) {
      for (i = 0; i < locs.length; i++) {
        var d2 = locs[i]
        if (d2 < 2 || d2 >= n) return null
        setOrd(g, at(d2), at(d2 + 1), 2)
      }
    }
    for (i = 0; i < subs.length; i++) if (!put(subs[i].sub, subs[i].loc)) return null
  } else if (kind === 'ketone') {
    if (!locs || locs.length !== 1) return null
    var ox = locs[0]
    if (ox < 2 || ox > n - 1) return null
    var o2 = A(g, 'O')
    B(g, at(ox), o2, 2)
    for (i = 0; i < subs.length; i++) if (!put(subs[i].sub, subs[i].loc)) return null
  } else if (kind === 'acid') {
    carboxyl(g, at(1))
    if (locs && locs.length) {
      for (i = 0; i < locs.length; i++) {
        var d3 = locs[i]
        if (d3 < 2 || d3 >= n) return null
        setOrd(g, at(d3), at(d3 + 1), 2)
      }
    }
    for (i = 0; i < subs.length; i++) if (!put(subs[i].sub, subs[i].loc)) return null
  } else if (kind === 'diacid') {
    carboxyl(g, at(1))
    carboxyl(g, at(n))
    for (i = 0; i < subs.length; i++) if (!put(subs[i].sub, subs[i].loc)) return null
  } else if (kind === 'amine') {
    if (!locs || !locs.length) return null
    for (i = 0; i < locs.length; i++) {
      if (locs[i] < 1 || locs[i] > n) return null
      var nh = A(g, 'N')
      B(g, at(locs[i]), nh, 1)
    }
    for (i = 0; i < subs.length; i++) if (!put(subs[i].sub, subs[i].loc)) return null
  } else if (kind === 'nitrile') {
    var n1 = A(g, 'N')
    B(g, at(1), n1, 3)
    if (locs && locs.length) {
      for (i = 0; i < locs.length; i++) {
        var d4 = locs[i]
        if (d4 < 2 || d4 >= n) return null
        setOrd(g, at(d4), at(d4 + 1), 2)
      }
    }
  } else {
    return null
  }
  return c
}

/* 环母体：环烷/环烯（+ 取代基） */
function buildRingParent(g, n, eneLocs, subs) {
  var ring = []
  for (var i = 0; i < n; i++) ring.push(A(g, 'C'))
  for (var k = 0; k < n; k++) B(g, ring[k], ring[(k + 1) % n], 1)
  if (eneLocs && eneLocs.length) {
    for (var e = 0; e < eneLocs.length; e++) {
      var d = eneLocs[e]
      if (d < 1 || d > n) return null
      // 环内 1 号位 = 双键起点；相邻双键（1,3-环己二烯）合法
      var a1 = ring[d - 1]
      var a2 = ring[d % n]
      // 已是双键的环键不允许再改
      if (g.order[g.bonds.length - 1] === 2) { /* fallthrough */ }
      B(g, a1, a2, 2)
    }
  }
  for (var s = 0; s < subs.length; s++) {
    var loc = subs[s].loc
    if (loc < 1 || loc > n) return null
    B(g, ring[loc - 1], subs[s].sub.at, 1)
  }
  return ring
}

/* ---------------- 苯系母体 ----------------
 * parent 例：苯 / 甲苯 / 苯酚 / 苯甲酸 / 对二甲苯 / 邻苯二甲酸 / 对氨基苯酚
 * 主官能团（后缀表）固定在环 1 位；前缀取代基按 邻/间/对 或数字定位。 */

var ARYL_POS = { 邻: [1, 2], 间: [1, 3], 对: [1, 4], 均: [1, 3, 5] }

/* 苯系前缀取代基（苯环上的写法：甲 = 甲基） */
function buildArylSub(g, word) {
  if (word === '甲' || word === '甲基') return buildSub(g, '甲基')
  if (word === '乙' || word === '乙基') return buildSub(g, '乙基')
  if (word === '丙基' || word === '异丙基' || word === '苯基') return buildSub(g, word)
  if (word === '氯' || word === '溴' || word === '碘' || word === '氟') return buildSub(g, word)
  if (word === '硝基' || word === '氨基' || word === '羟基') return buildSub(g, word)
  return null
}

function buildAryl(g, parent, subs, parentLocs) {
  var pos = null
  var m = /^(邻|间|对|均)/.exec(parent)
  if (m) {
    pos = ARYL_POS[m[1]]
    parent = parent.slice(m[1].length)
  }
  var SUFFIX = [
    ['二甲酸', 'diCOOH'], ['二酚', 'diOH'], ['二胺', 'diNH2'],
    ['磺酸', 'so3h'], ['甲酸', 'cooh'], ['甲醛', 'cho'],
    ['甲醇', 'ch2oh'], ['甲胺', 'ch2nh2'], ['甲醚', 'och3'],
    ['乙酮', 'coch3'], ['乙烯', 'chch2'], ['乙炔', 'cch'],
    ['酚', 'oh'], ['胺', 'nh2']
  ]
  var kind = null
  var core = parent
  for (var i = 0; i < SUFFIX.length; i++) {
    if (parent.length > SUFFIX[i][0].length && parent.slice(-SUFFIX[i][0].length) === SUFFIX[i][0]) {
      kind = SUFFIX[i][1]
      core = parent.slice(0, parent.length - SUFFIX[i][0].length)
      break
    }
  }
  var ring = benzene(g)
  function attachMain() {
    if (!kind) return
    if (kind === 'diCOOH') {
      var p = pos || [1, 2]
      carboxyl(g, ring[p[0] - 1])
      carboxyl(g, ring[p[1] - 1])
    } else if (kind === 'diOH') {
      var p2 = pos || [1, 2]
      B(g, ring[p2[0] - 1], A(g, 'O'), 1)
      B(g, ring[p2[1] - 1], A(g, 'O'), 1)
    } else if (kind === 'diNH2') {
      var p3 = pos || [1, 2]
      B(g, ring[p3[0] - 1], A(g, 'N'), 1)
      B(g, ring[p3[1] - 1], A(g, 'N'), 1)
    } else if (kind === 'so3h') {
      sulfonic(g, ring[0])
    } else if (kind === 'cooh') {
      carboxyl(g, ring[0])
    } else if (kind === 'cho') {
      var c = A(g, 'C')
      var o = A(g, 'O')
      B(g, ring[0], c, 1)
      B(g, c, o, 2)
    } else if (kind === 'ch2oh') {
      var c2 = A(g, 'C')
      B(g, ring[0], c2, 1)
      B(g, c2, A(g, 'O'), 1)
    } else if (kind === 'ch2nh2') {
      var c3 = A(g, 'C')
      B(g, ring[0], c3, 1)
      B(g, c3, A(g, 'N'), 1)
    } else if (kind === 'och3') {
      var o2 = A(g, 'O')
      var c4 = A(g, 'C')
      B(g, ring[0], o2, 1)
      B(g, o2, c4, 1)
    } else if (kind === 'coch3') {
      var cc = A(g, 'C')
      var oc = A(g, 'O')
      var me = A(g, 'C')
      B(g, ring[0], cc, 1)
      B(g, cc, oc, 2)
      B(g, cc, me, 1)
    } else if (kind === 'chch2') {
      var c5 = A(g, 'C')
      var c6 = A(g, 'C')
      B(g, ring[0], c5, 1)
      B(g, c5, c6, 2)
    } else if (kind === 'cch') {
      var c7 = A(g, 'C')
      var c8 = A(g, 'C')
      B(g, ring[0], c7, 1)
      B(g, c7, c8, 3)
    } else if (kind === 'oh') {
      B(g, ring[0], A(g, 'O'), 1)
    } else if (kind === 'nh2') {
      B(g, ring[0], A(g, 'N'), 1)
    }
  }
  attachMain()

  // 取代基落位：主官能团占环 1 位。
  //   邻/间/对给的 pos 是「两个位置」：无主官能团时取代基用 pos[0]、pos[1]；
  //   有主官能团时 pos[0]（1 位）已被占用，取代基从 pos[1] 开始。
  //   数字定位是绝对环位，直接用。
  //   既无 pos 又无 locants 的多个取代基无法定位（硝基甲苯这类歧义名）→ 拒绝。
  var front = []
  if (core && core !== '苯') {
    var rest = core
    var guard = 0
    while (rest && guard++ < 8) {
      var mm = /^(二|三|四)?/.exec(rest)
      var mult = mm && mm[1] ? NUM[mm[1]] : 1
      var rest2 = rest.slice(mm && mm[1] ? mm[1].length : 0)
      var word = null
      var CAND = ['甲基', '乙基', '丙基', '异丙基', '苯基', '硝基', '氨基', '羟基', '甲', '乙', '氯', '溴', '碘', '氟']
      for (var w = 0; w < CAND.length; w++) {
        if (rest2.slice(0, CAND[w].length) === CAND[w]) { word = CAND[w]; break }
      }
      if (!word) break   // 剩下的是「苯」芯，正常结束
      rest = rest2.slice(word.length)
      for (var fr = 0; fr < mult; fr++) {
        var frag = buildArylSub(g, word)
        if (!frag) return null
        front.push({ sub: frag, mult: 1 })
      }
    }
  }
  if (rest && rest !== '苯') return null

  // 合并：generic 层的 subs（带数字定位）在前，苯系内部前缀在后
  var all = []
  for (var gs = 0; gs < subs.length; gs++) all.push({ sub: subs[gs].sub, mult: 1, loc: subs[gs].loc })
  for (var f = 0; f < front.length; f++) {
    for (var r = 0; r < front[f].mult; r++) all.push({ sub: front[f].sub, mult: 1, loc: null })
  }
  if (!all.length) return ring

  var needPos = all.length > 1 || kind
  if (needPos && !pos && !(parentLocs && parentLocs.length)) return null
  var slot = 0
  for (var a = 0; a < all.length; a++) {
    var pIdx = null
    // generic 层带数字定位的取代基直接用绝对环位
    if (all[a].loc !== null && all[a].loc !== undefined) pIdx = all[a].loc
    if (pIdx === null && pos) {
      var pi = slot + (kind ? 1 : 0)
      if (pi < pos.length) pIdx = pos[pi]
    }
    if (pIdx === null && parentLocs && slot < parentLocs.length) pIdx = parentLocs[slot]
    if (pIdx === null) {
      if (needPos) return null
      pIdx = 1
    }
    if (pIdx < 1 || pIdx > 6) return null
    B(g, ring[pIdx - 1], all[a].sub.at, 1)
    slot++
  }
  return ring
}

/* ---------------- 酸骨架（酯的酸部分也用） ----------------
 * 返回 { ohs: [氧下标...] }：单酸 1 个，二酸 2 个。失败 null。 */
function buildAcidSkeleton(g, s) {
  // 芳香酸：[邻|间|对]苯二甲酸 / 苯甲酸 / 取代苯甲酸
  var mA = /^(邻|间|对)?苯二甲酸$/.exec(s)
  if (mA) {
    var p = mA[1] ? ARYL_POS[mA[1]] : null
    if (!p) return null
    var ring = benzene(g)
    var o1 = carboxyl2(g, ring[p[0] - 1])
    var o2 = carboxyl2(g, ring[p[1] - 1])
    return { ohs: [o1, o2] }
  }
  var mB = /^(.*?)苯甲酸$/.exec(s)
  if (mB) {
    var ring2 = benzene(g)
    var oh = carboxyl2(g, ring2[0])
    var front = mB[1]
    if (front) {
      // 苯甲酸前缀（3-硝基苯甲酸这类带定位的少见，先只认无定位单取代）
      var f = buildArylSub(g, front)
      if (!f) return null
      B(g, ring2[1], f.at, 1)
    }
    return { ohs: [oh] }
  }
  // 链酸：[取代基] 天干 [烯] [二] 酸
  var mC = /^(.*?)一?([甲乙丙丁戊己庚辛壬癸])(烯)?(二)?酸$/.exec(s)
  if (!mC) return null
  var subsPart = mC[1]
  var n = GAN[mC[2]]
  var hasEne = !!mC[3]
  var di = !!mC[4]
  if (!n) return null
  // 天干数含羧碳：乙酸 = CH3COOH 共 2 碳
  var ohs2 = []
  if (n === 1) {
    if (di || hasEne || subsPart) return null
    var fc0 = A(g, 'C')
    var oA0 = A(g, 'O')
    var oB0 = A(g, 'O')
    B(g, fc0, oA0, 2)
    B(g, fc0, oB0, 1)
    return { ohs: [oB0] }
  }
  if (di) {
    // 二酸：两个羧碳都在天干数内（丁二酸 = HOOC-(CH2)2-COOH，共 4 碳）
    if (n < 3 || hasEne) return null
    var mid = chain(g, n - 2)
    ohs2.push(carboxyl2(g, mid[0]))
    ohs2.push(carboxyl2(g, mid[mid.length - 1]))
    return { ohs: ohs2 }
  }
  var c = chain(g, n - 1)
  ohs2.push(carboxyl2(g, c[0]))
  if (hasEne) {
    if (n < 3) return null
    setOrd(g, c[0], c[1], 2)   // 烯酸默认 2 位（丙烯酸 CH2=CH-COOH）
  }
  // 前缀取代基：无定位一律落 2 位（α 碳；氯乙酸/三氟乙酸/甲基丙烯酸口径）
  if (subsPart) {
    var restS = subsPart
    var guardS = 0
    while (restS && guardS++ < 8) {
      var mmS = /^(二|三|四)?/.exec(restS)
      var multS = mmS && mmS[1] ? NUM[mmS[1]] : 1
      var restS2 = restS.slice(mmS && mmS[1] ? mmS[1].length : 0)
      var wordS = matchSubWord(restS2)
      if (!wordS) return null
      restS = restS2.slice(wordS.length)
      for (var kk = 0; kk < multS; kk++) {
        var fragS = buildSub(g, wordS)
        if (!fragS) return null
        B(g, c[0], fragS.at, 1)
      }
    }
    if (restS) return null
  }
  return { ohs: ohs2 }
}

/* 羧基，返回 -OH 的氧下标（酯化要用） */
function carboxyl2(g, attachTo) {
  var c = A(g, 'C')
  var o1 = A(g, 'O')
  var o2 = A(g, 'O')
  B(g, attachTo, c, 1)
  B(g, c, o1, 2)
  B(g, c, o2, 1)
  return o2
}

/* ---------------- 酯 X酸Y酯 ---------------- */
function buildEster(acidS, alkylS) {
  var ak = /^(二|三|四)?(异丙|甲|乙|丙|丁)$/.exec(alkylS)
  if (!ak) return null
  var mult = ak[1] ? NUM[ak[1]] : 1
  if (!mult) return null
  var g = newGraph()
  var acid = buildAcidSkeleton(g, acidS)
  if (!acid) return null
  if (acid.ohs.length !== mult) return null
  for (var i = 0; i < mult; i++) {
    var at = null
    if (ak[2] === '异丙') {
      var m = A(g, 'C')
      var s1 = A(g, 'C')
      var s2 = A(g, 'C')
      B(g, m, s1, 1)
      B(g, m, s2, 1)
      at = m
    } else {
      var cn2 = GAN[ak[2]]
      if (!cn2) return null
      var fr = chain(g, cn2)
      at = fr[0]
    }
    B(g, acid.ohs[i], at, 1)
  }
  return g
}

/* ---------------- 醚 X醚 ----------------
 * 甲醚/二甲醚 → (Me,Me)；乙醚 → (Et,Et)；甲乙醚 → (Me,Et)；
 * 苯甲醚 → (Ph,Me)；苯乙醚 → (Ph,Et)；二苯醚 → (Ph,Ph)。 */
function etherFrag(g, o, word, frags) {
  if (word === '苯') {
    frags.push(benzene(g)[0])
    return true
  }
  var cn = GAN[word]
  if (!cn) return false
  frags.push(chain(g, cn)[0])
  return true
}

function buildEther(x) {
  var g = newGraph()
  var o = A(g, 'O')
  var m = /^(二)?/.exec(x)
  var rest = x.slice(m && m[1] ? m[1].length : 0)
  var words = []
  var guard = 0
  while (rest && guard++ < 4) {
    var word = null
    var CAND = ['甲', '乙', '丙', '丁', '苯']
    for (var w = 0; w < CAND.length; w++) {
      if (rest.slice(0, CAND[w].length) === CAND[w]) { word = CAND[w]; break }
    }
    if (!word) return null
    rest = rest.slice(word.length)
    words.push(word)
  }
  if (rest) return null
  if (words.length < 1 || words.length > 2) return null
  var frags = []
  var reps = words.length === 1 ? 2 : 1
  for (var r = 0; r < reps; r++) {
    for (var i = 0; i < words.length; i++) {
      if (!etherFrag(g, o, words[i], frags)) return null
    }
  }
  if (frags.length !== 2) return null
  for (var f = 0; f < 2; f++) B(g, o, frags[f], 1)
  return g
}

/* ---------------- 取代基词匹配 ---------------- */
function matchSubWord(s) {
  var CAND = ['异丙基', '甲基', '乙基', '丙基', '苯基', '硝基', '氨基', '羟基', '氟', '氯', '溴', '碘']
  for (var i = 0; i < CAND.length; i++) {
    if (s.slice(0, CAND[i].length) === CAND[i]) return CAND[i]
  }
  return null
}

/* ---------------- 链母体 ---------------- */
function buildChain(g, parent, locs, subs) {
  var kind = null
  var SUFF = [
    ['二酸', 'diacid'], ['二醇', 'diol'], ['三醇', 'triol'], ['二醛', 'diald'], ['二胺', 'diamine'],
    ['酰胺', 'amide'],
    ['醇', 'alcohol'], ['醛', 'aldehyde'], ['酮', 'ketone'], ['酸', 'acid'], ['胺', 'amine'], ['腈', 'nitrile'],
    ['二烯', 'diene'], ['烯', 'alkene'], ['炔', 'alkyne'], ['烷', 'alkane']
  ]
  for (var i = 0; i < SUFF.length; i++) {
    if (parent.length > SUFF[i][0].length && parent.slice(-SUFF[i][0].length) === SUFF[i][0]) {
      kind = SUFF[i][1]
      parent = parent.slice(0, parent.length - SUFF[i][0].length)
      break
    }
  }
  if (!kind) return null

  var ene = false
  if (/烯$/.test(parent) && kind !== 'alkene' && kind !== 'diene') {
    ene = true
    parent = parent.slice(0, -1)
  }

  // N-取代胺：二甲胺 / 三甲胺 / 二乙胺（苯胺走 aryl，不会到这里）
  if (kind === 'amine') {
    var mN = /^(二|三|四)([甲乙丙丁戊己庚辛壬癸])$/.exec(parent)
    if (mN) {
      var cnt = NUM[mN[1]]
      var cn = GAN[mN[2]]
      if (!cn || !cnt) return null
      var n0 = A(g, 'N')
      for (var r0 = 0; r0 < cnt; r0++) B(g, n0, chain(g, cn)[0], 1)
      return g.atoms
    }
  }

  // 环系：环X烷/环X烯/环X二烯/环X酮/环X醇/环X胺/环氧乙烷
  if (/^环/.test(parent)) {
    var mE = /^环氧(乙)$/.exec(parent)
    if (mE) {
      // 只认环氧乙烷（C2H4O 三元环）；环氧丙烷这类俗名口径不一致，不猜
      var atoms = [A(g, 'C'), A(g, 'C'), A(g, 'O')]
      for (var e2 = 0; e2 < atoms.length; e2++) B(g, atoms[e2], atoms[(e2 + 1) % atoms.length], 1)
      return atoms
    }
    var mR = /^环([甲乙丙丁戊己庚辛壬癸])(二)?$/.exec(parent)
    if (!mR) return null
    var n = GAN[mR[1]]
    if (!n || n < 3) return null
    // 烯/二烯信息在 kind 里（后缀已把「烯」吃掉）
    var isDiene = kind === 'diene'
    var isEne = kind === 'alkene'
    if (kind !== 'alkane' && kind !== 'alkene' && kind !== 'diene' && kind !== 'ketone' && kind !== 'alcohol' && kind !== 'amine') return null
    var ring = []
    for (var r1 = 0; r1 < n; r1++) ring.push(A(g, 'C'))
    for (var r2 = 0; r2 < n; r2++) B(g, ring[r2], ring[(r2 + 1) % n], 1)
    if (kind === 'ketone' || kind === 'aldehyde') {
      var ox = A(g, 'O')
      B(g, ring[0], ox, 2)
    } else if (kind === 'alcohol') {
      var ol = locs && locs.length ? locs : [1]
      for (var r3 = 0; r3 < ol.length; r3++) {
        if (ol[r3] < 1 || ol[r3] > n) return null
        B(g, ring[ol[r3] - 1], A(g, 'O'), 1)
      }
    } else if (kind === 'amine') {
      var am = locs && locs.length ? locs : [1]
      for (var r4 = 0; r4 < am.length; r4++) {
        if (am[r4] < 1 || am[r4] > n) return null
        B(g, ring[am[r4] - 1], A(g, 'N'), 1)
      }
    }
    if (isDiene) {
      var dl = locs && locs.length >= 2 ? locs : [1, 3]
      for (var r5 = 0; r5 < dl.length; r5++) {
        if (dl[r5] < 1 || dl[r5] >= n) return null
        setOrd(g, ring[dl[r5] - 1], ring[dl[r5] % n], 2)
      }
    } else if (isEne) {
      setOrd(g, ring[0], ring[1], 2)
    }
    // 环上取代基
    for (var s1 = 0; s1 < subs.length; s1++) {
      var lp = subs[s1].loc === null ? 2 : subs[s1].loc
      if (lp < 1 || lp > n) return null
      B(g, ring[lp - 1], subs[s1].sub.at, 1)
    }
    return ring
  }

  // 链：剩余部分必须是单个天干
  var n2 = GAN[parent]
  if (!n2 || parent.length !== 1) return null
  // 链骨架只在需要的分支里建（酸/醛/腈的天干数含官能团碳，链是 n-1）
  var c = null
  function at(i) { return c[i - 1] }
  function put(s, loc) {
    if (loc === null || loc === undefined) return false
    if (loc < 1 || loc > n2) return false
    B(g, at(loc), s.sub.at, 1)
    return true
  }
  function needChain() {
    if (!c) c = chain(g, n2)
    return c
  }

  var k
  if (kind === 'alkane') {
    needChain()
    for (k = 0; k < subs.length; k++) {
      var loc0 = subs[k].loc
      if (loc0 === null || loc0 === undefined) {
        // 无定位：只有甲烷（任意个数）和乙烷单取代（两端等价）是确定的
        if (n2 === 1) loc0 = 1
        else if (n2 === 2 && subs.length === 1) loc0 = 1
        else return null
      }
      if (!put(subs[k], loc0)) return null
    }
  } else if (kind === 'alkene' || kind === 'alkyne') {
    needChain()
    var ord = kind === 'alkene' ? 2 : 3
    var dl2 = locs
    if (!dl2 || !dl2.length) {
      if (n2 >= 4) return null   // 丙烯/丙炔位置唯一，丁以上必须给定位
      dl2 = [1]
    }
    for (k = 0; k < dl2.length; k++) {
      var d = dl2[k]
      if (d < 1 || d >= n2) return null
      setOrd(g, at(d), at(d + 1), ord)
    }
    for (k = 0; k < subs.length; k++) {
      var l1 = subs[k].loc
      if (l1 === null || l1 === undefined) {
        if (n2 <= 2 && subs.length === 1) l1 = 1
        else return null
      }
      if (!put(subs[k], l1)) return null
    }
  } else if (kind === 'diene') {
    needChain()
    if (!locs || locs.length < 2) return null
    for (k = 0; k < locs.length; k++) {
      var d2 = locs[k]
      if (d2 < 1 || d2 >= n2) return null
      setOrd(g, at(d2), at(d2 + 1), 2)
    }
    for (k = 0; k < subs.length; k++) if (!put(subs[k], subs[k].loc)) return null
  } else if (kind === 'alcohol' || kind === 'diol' || kind === 'triol') {
    needChain()
    var ol2 = locs && locs.length ? locs
      : (kind === 'alcohol' ? (n2 <= 3 ? [1] : null)
        : kind === 'diol' ? (n2 === 2 ? [1, 2] : null)
          : (n2 === 3 ? [1, 2, 3] : null))
    if (!ol2) return null
    for (k = 0; k < ol2.length; k++) {
      if (ol2[k] < 1 || ol2[k] > n2) return null
      B(g, at(ol2[k]), A(g, 'O'), 1)
    }
    for (k = 0; k < subs.length; k++) {
      if (subs[k].loc === null || subs[k].loc === undefined) return null
      if (!put(subs[k], subs[k].loc)) return null
    }
  } else if (kind === 'diald') {
    // 二醛：两个醛碳 + 中间链；天干数含两个醛碳（乙二醛 = OHC-CHO）
    if (n2 < 2) return null
    var fA = A(g, 'C')
    B(g, fA, A(g, 'O'), 2)
    var fB = A(g, 'C')
    B(g, fB, A(g, 'O'), 2)
    if (n2 === 2) B(g, fA, fB, 1)
    else {
      var midD = chain(g, n2 - 2)
      B(g, fA, midD[0], 1)
      B(g, midD[midD.length - 1], fB, 1)
    }
  } else if (kind === 'aldehyde') {
    // 醛：醛碳 = 位置 1；链是天干数减 1（乙醛 = CH3CHO，共 2 碳）
    if (n2 < 1) return null
    var fc = A(g, 'C')
    B(g, fc, A(g, 'O'), 2)
    var chA = n2 > 1 ? chain(g, n2 - 1) : null
    if (chA) B(g, fc, chA[0], 1)
    if (ene) {
      if (!chA || n2 < 3) return null
      var el = locs && locs.length ? locs : [2]
      for (k = 0; k < el.length; k++) {
        var d3 = el[k]
        if (d3 < 2 || d3 >= n2) return null
        setOrd(g, chA[d3 - 2], chA[d3 - 1], 2)
      }
    }
    for (k = 0; k < subs.length; k++) {
      var l3 = subs[k].loc
      if (l3 === null || l3 === undefined) l3 = 2   // α 位（唯一合理默认）
      if (!chA || l3 < 2 || l3 > n2) return null
      B(g, chA[l3 - 2], subs[k].sub.at, 1)
    }
  } else if (kind === 'ketone') {
    needChain()
    var ox2 = locs && locs.length === 1 ? locs[0] : (n2 <= 4 ? 2 : null)
    if (!ox2 || ox2 < 2 || ox2 > n2 - 1) return null
    B(g, at(ox2), A(g, 'O'), 2)
    for (k = 0; k < subs.length; k++) {
      if (subs[k].loc === null || subs[k].loc === undefined) return null
      if (!put(subs[k], subs[k].loc)) return null
    }
  } else if (kind === 'acid') {
    // 酸：羧碳 = 位置 1；链是天干数减 1（乙酸 = CH3COOH，共 2 碳）
    if (n2 < 1) return null
    var fc2 = A(g, 'C')
    var oA = A(g, 'O')
    var oB = A(g, 'O')
    B(g, fc2, oA, 2)
    B(g, fc2, oB, 1)
    var chB = n2 > 1 ? chain(g, n2 - 1) : null
    if (chB) B(g, fc2, chB[0], 1)
    if (ene) {
      if (!chB || n2 < 3) return null
      var el2 = locs && locs.length ? locs : [2]
      for (k = 0; k < el2.length; k++) {
        var d4 = el2[k]
        if (d4 < 2 || d4 >= n2) return null
        setOrd(g, chB[d4 - 2], chB[d4 - 1], 2)
      }
    }
    for (k = 0; k < subs.length; k++) {
      var l4 = subs[k].loc
      if (l4 === null || l4 === undefined) l4 = 2
      if (!chB || l4 < 2 || l4 > n2) return null
      B(g, chB[l4 - 2], subs[k].sub.at, 1)
    }
  } else if (kind === 'diacid') {
    // 二酸：两个羧碳 + 中间链；天干数含两个羧碳（乙二酸 = HOOC-COOH）
    if (n2 < 2) return null
    var f1 = A(g, 'C')
    var f2 = A(g, 'C')
    B(g, f1, A(g, 'O'), 2)
    B(g, f1, A(g, 'O'), 1)
    B(g, f2, A(g, 'O'), 2)
    B(g, f2, A(g, 'O'), 1)
    if (n2 === 2) B(g, f1, f2, 1)
    else {
      var midC = chain(g, n2 - 2)
      B(g, f1, midC[0], 1)
      B(g, midC[midC.length - 1], f2, 1)
    }
    for (k = 0; k < subs.length; k++) {
      if (subs[k].loc === null || subs[k].loc === undefined) return null
      if (subs[k].loc < 2 || subs[k].loc > n2 - 1) return null
      B(g, midC[subs[k].loc - 2], subs[k].sub.at, 1)
    }
  } else if (kind === 'diamine') {
    needChain()
    if (n2 < 2) return null
    var am2 = locs && locs.length >= 2 ? locs : [1, n2]
    for (k = 0; k < 2; k++) {
      if (am2[k] < 1 || am2[k] > n2) return null
      B(g, at(am2[k]), A(g, 'N'), 1)
    }
    for (k = 0; k < subs.length; k++) {
      if (subs[k].loc === null || subs[k].loc === undefined) return null
      if (!put(subs[k], subs[k].loc)) return null
    }
  } else if (kind === 'amine') {
    needChain()
    var am3 = locs && locs.length ? locs : (n2 <= 3 ? [1] : null)
    if (!am3) return null
    for (k = 0; k < am3.length; k++) {
      if (am3[k] < 1 || am3[k] > n2) return null
      B(g, at(am3[k]), A(g, 'N'), 1)
    }
    for (k = 0; k < subs.length; k++) {
      if (subs[k].loc === null || subs[k].loc === undefined) return null
      if (!put(subs[k], subs[k].loc)) return null
    }
  } else if (kind === 'amide') {
    // 酰胺：酰胺碳 = 位置 1（丙酰胺 = CH3CH2CONH2，共 3 碳）
    if (n2 < 1) return null
    var fAm = A(g, 'C')
    B(g, fAm, A(g, 'O'), 2)
    B(g, fAm, A(g, 'N'), 1)
    var chAm = n2 > 1 ? chain(g, n2 - 1) : null
    if (chAm) B(g, fAm, chAm[0], 1)
    for (k = 0; k < subs.length; k++) {
      if (subs[k].loc === null || subs[k].loc === undefined) return null
      if (!chAm || subs[k].loc < 2 || subs[k].loc > n2) return null
      B(g, chAm[subs[k].loc - 2], subs[k].sub.at, 1)
    }
  } else if (kind === 'nitrile') {
    // 腈：氰碳 = 位置 1；链是天干数减 1（乙腈 = CH3CN，共 2 碳）
    if (n2 < 1) return null
    var nC = A(g, 'C')
    B(g, nC, A(g, 'N'), 3)
    var chN = n2 > 1 ? chain(g, n2 - 1) : null
    if (chN) B(g, nC, chN[0], 1)
    if (ene) {
      if (!chN || n2 < 3) return null
      var el3 = locs && locs.length ? locs : [2]
      for (k = 0; k < el3.length; k++) {
        var d5 = el3[k]
        if (d5 < 2 || d5 >= n2) return null
        setOrd(g, chN[d5 - 2], chN[d5 - 1], 2)
      }
    }
  } else {
    return null
  }
  // 酸/醛/腈类分支直接把官能团碳画进 g（c 为 null），返回 g.atoms 表示成功
  return c || g.atoms
}

/* ---------------- 总分发 ---------------- */
function dispatchParent(g, parent, locs, subs) {
  // 固定名/俗名/杂环不解析（结构库兜底）；解析不了返回 null，绝不硬猜
  // （环氧乙烷不拦：它是系统名，buildChain 能解析）
  if (/^(萘|蒽|菲|联苯|吡啶|呋喃|噻吩|吡咯|咪唑|吡唑|噻唑|吲哚|喹啉|异喹啉|吡嗪|嘧啶|哒嗪|四氢呋喃|吡咯烷|哌啶|苯并呋喃)/.test(parent)) return null
  if (/^(尿素|葡萄糖|果糖|蔗糖|麦芽糖|核糖|咖啡因|阿司匹林|青霉素|维生素|水杨酸|乳酸|柠檬酸|硬脂酸|软脂酸|油酸|苹果酸|酒石酸|肉桂|香草|酪氨酸|色氨酸|赖氨酸|甘氨酸|丙氨酸|缬氨酸|亮氨酸|异亮氨酸|苯丙氨酸|脯氨酸|半胱氨酸|蛋氨酸|丝氨酸|苏氨酸|天冬|谷氨酸|精氨酸|组氨酸)/.test(parent)) return null
  if (parent.indexOf('苯') >= 0) return buildAryl(g, parent, subs, locs)
  return buildChain(g, parent, locs, subs)
}

/* ---------------- 入口 ---------------- */
function prep(s) {
  return String(s || '')
    .replace(/[\s\u3000]/g, '')
    .replace(/[（）()【】\[\]{}·、。;；：:!！?？'"“”‘’]/g, '')
}

export function parseName(label) {
  var s = prep(label)
  if (!s || s.length > 26) return null

  // 酯：X酸Y酯
  var mE = /^(.+酸)(.+?)酯$/.exec(s)
  if (mE) return buildEster(mE[1], mE[2])

  // 醚：X醚
  var mT = /^(.+?)醚$/.exec(s)
  if (mT) return buildEther(mT[1])

  // 一般：[定位-]取代基* + 母体
  return parseGeneric(s)
}

function parseGeneric(s) {
  var g = newGraph()
  var segs = s.split('-')
  var subs = []
  var pending = null
  var parent = null
  var parentLocs = null
  for (var i = 0; i < segs.length; i++) {
    var seg = segs[i]
    if (!seg) continue
    if (/^\d+(,\d+)*$/.test(seg)) {
      if (pending) return null
      pending = []
      var ps = seg.split(',')
      for (var p = 0; p < ps.length; p++) {
        var v = parseInt(ps[p], 10)
        if (!v || v > 20) return null
        pending.push(v)
      }
      continue
    }
    var rest = seg
    var guard = 0
    while (rest && guard++ < 8) {
      var mm = /^(二|三|四)?/.exec(rest)
      var mult = mm && mm[1] ? NUM[mm[1]] : 1
      var rest2 = rest.slice(mm && mm[1] ? mm[1].length : 0)
      var word = matchSubWord(rest2)
      if (!word) break
      for (var k = 0; k < mult; k++) {
        var frag = buildSub(g, word)
        if (!frag) return null
        subs.push({ sub: frag, loc: pending && pending[k] !== undefined ? pending[k] : null })
      }
      pending = null
      rest = rest2.slice(word.length)
    }
    if (rest) {
      if (parent) return null
      parent = rest
      parentLocs = pending
      pending = null
    }
  }
  if (!parent || pending) return null
  // 苯系把「对二甲苯」这类整体吃进去；链母体用 parentLocs 作官能团定位
  var r = dispatchParent(g, parent, parentLocs, subs)
  if (!r) return null
  return g
}
