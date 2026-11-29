/* 结构式化学审计（2026-11-21）
 *
 * 边界先说清楚：这里不做"证明结构正确"，只做三件能判定的事——
 *   1) 价态/芳香性是否自洽（mol.js 的 inspectSmiles 已给出 issues）
 *   2) 模型声明的分子式是否与结构算出来的一致
 *   3) 中文名里的官能团关键词是否能在结构里找到
 * 任何一条不通过都只做"标记"，不擅自改图；名称命中结构库时以库为准。
 *
 * 之所以能这样做的前提：这台设备没有化学引擎，但高中题目的官能团种类有限，
 * 关键词 + 子结构匹配足以抓住"苯酚画成苯甲醛""乙酸乙酯画成乙酸"这类硬伤。
 */
import { lookupMol, normName } from './molLib.js'
import { parseName } from './nameParse.js'
import { graphsIsomorphic } from './vf2.js'

// ---------------- 分子式 ----------------

var SUB = '₀₁₂₃₄₅₆₇₈₉'

// 只认真实元素符号，避免把 "COX" 这类缩写当成分子式
// 2026-11-21：元素表与 mol.js 的 ELEM 对齐。旧表只收了 26 种元素，含 Cr、Co、
// Ni、Sn 等的分子式（重铬酸铵、配合物）会被判为非法 → 校验收不到这类分子式，
// 模型写错也发现不了。
var ELEM_SET = {}
;(function () {
  var list = ('H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn ' +
    'Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd ' +
    'Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn').split(' ')
  for (var i = 0; i < list.length; i++) ELEM_SET[list[i]] = 1
})()

/** 分子式拆成三段：主组分、结晶水、电荷。
 *  比对时分开看——主组分不符是硬错（fail），结晶水/电荷不符只提醒（warn），
 *  因为结构图画的是无水物、电荷也常常只写在文字里（v1.13.0）。 */
export function splitFormula(s) {
  var t = String(s || '')
  // 上标电荷（v1.19.2）：NH₄⁺ / Ca²⁺ / CO₃²⁻ —— beautify 的规范输出形态。
  // 必须在下标转换前从原文取出：上标数字（²）不在 SUB 表里，混进主组分会让
  // normalizeFormula 整体拒认；⁺/⁻ 也不是 ASCII [+-]，旧电荷正则看不见，
  // 结果电荷比对分支永远空转。
  var charge = 0
  var body = t
  var msup = /([⁰¹²³⁴⁵⁶⁷⁸⁹]*)([⁺⁻])$/.exec(t)
  if (msup) {
    var magS = 0
    for (var q = 0; q < msup[1].length; q++) magS = magS * 10 + '⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(msup[1].charAt(q))
    charge = msup[2] === '⁺' ? (magS || 1) : -(magS || 1)
    body = t.slice(0, msup.index)
  }
  var out = ''
  for (var i = 0; i < body.length; i++) {
    var ch = body.charAt(i)
    var idx = SUB.indexOf(ch)
    out += idx >= 0 ? String(idx) : ch
  }
  out = out.replace(/[\s\u3000]/g, '').replace(/\^/g, '')
  // ASCII 电荷（旧写法 Fe2+ / NH4+ / CO32-）：数字吞进电荷大小会算出
  // 「NH4+ → 电荷 +4、主组分 NH」这种错值。判据：多位数字取末位为电荷、
  // 其余留主组分（CO32- → 电荷 -2、CO3）；单个数字且去掉后仍有多于一个
  // 元素符号的是下标（NH4+ → 电荷 +1、NH4），只有一个元素符号的才是电荷（Fe2+）。
  if (!msup) {
    var mch = /(\d*)([+-])$/.exec(out)
    if (mch && (mch[1] || mch[2])) {
      var digits = mch[1] || ''
      var mag = digits ? parseInt(digits.charAt(digits.length - 1), 10) : 1
      var mainCand = out.slice(0, out.length - mch[0].length)
      var uppers = (mainCand.match(/[A-Z]/g) || []).length
      if (digits.length > 1) {
        // 多位：末位是电荷大小，前面的数字是下标，留在主组分里
        if (mag > 0 && mag < 10) {
          charge = mch[2] === '+' ? mag : -mag
          out = mainCand + digits.slice(0, -1)
        }
      } else if (digits.length === 1 && uppers >= 2) {
        // 单数字 + 多元素：数字是下标，电荷 ±1（只剥符号，数字留在主组分）
        charge = mch[2] === '+' ? 1 : -1
        out = mainCand + digits
      } else {
        // 单数字单元素（Fe2+/O2-）或无数字（OH-）：数字是电荷大小
        if (mag > 0 && mag < 10) {
          charge = mch[2] === '+' ? mag : -mag
          out = mainCand
        }
      }
    }
  }
  var segs = out.split(/[·•]/)
  var hydrate = []
  for (var j = 1; j < segs.length; j++) {
    var seg = segs[j]
    if (!seg) continue
    var mh = /^(\d+)(.+)$/.exec(seg)
    var n = mh ? parseInt(mh[1], 10) : 1
    var body = mh ? mh[2] : seg
    if (normalizeFormula(body)) hydrate.push({ n: n, formula: normalizeFormula(body) })
  }
  return { main: normalizeFormula(segs[0] || ''), hydrate: hydrate, charge: charge }
}

/** 统一全角下标、去空格、去结晶水，输出 Hill 序分子式；非法返回 '' */
export function normalizeFormula(s) {
  var t = String(s || '')
  var out = ''
  for (var i = 0; i < t.length; i++) {
    var ch = t.charAt(i)
    var idx = SUB.indexOf(ch)
    out += idx >= 0 ? String(idx) : ch
  }
  out = out.replace(/[\s\u3000]/g, '')
  out = out.split('·')[0].split('•')[0]
  if (!/^(?:[A-Z][a-z]?\d*)+$/.test(out)) return ''
  var cnt = {}
  var re = /([A-Z][a-z]?)(\d*)/g
  var m
  while ((m = re.exec(out))) {
    var n = m[2] ? parseInt(m[2], 10) : 1
    if (!n || n > 999) return ''
    if (!ELEM_SET[m[1]]) return ''
    cnt[m[1]] = (cnt[m[1]] || 0) + n
  }
  var parts = []
  if (cnt.C) parts.push('C' + (cnt.C > 1 ? cnt.C : ''))
  if (cnt.H) parts.push('H' + (cnt.H > 1 ? cnt.H : ''))
  var rest = []
  for (var k in cnt) if (k !== 'C' && k !== 'H') rest.push(k)
  rest.sort()
  for (var j = 0; j < rest.length; j++) {
    parts.push(rest[j] + (cnt[rest[j]] > 1 ? cnt[rest[j]] : ''))
  }
  return parts.join('')
}

// ---------------- 图上的小工具 ----------------

function orderOf(g, bi) {
  return (g.order && g.order[bi] !== undefined) ? g.order[bi] : g.bonds[bi].order
}

function orderBetween(g, a, b) {
  var nb = g.atoms[a].nbr
  for (var i = 0; i < nb.length; i++) if (nb[i].to === b) return orderOf(g, nb[i].bond)
  return 0
}

function hasAromaticRing(g) {
  for (var r = 0; r < g.rings.length; r++) {
    var ring = g.rings[r]
    var all = true
    for (var k = 0; k < ring.atoms.length; k++) {
      if (!g.atoms[ring.atoms[k]].arom) { all = false; break }
    }
    if (all) return true
  }
  return false
}

function isCarbonylC(g, i) {
  var a = g.atoms[i]
  if (a.sym !== 'C') return false
  for (var k = 0; k < a.nbr.length; k++) {
    if (g.atoms[a.nbr[k].to].sym === 'O' && orderOf(g, a.nbr[k].bond) === 2) return true
  }
  return false
}

// 氧原子是否还连了"别的碳"。必须排除羰基碳本身，否则羧基的 -OH
// （唯一邻居就是羰基碳）会被误判成酯/醚的氧，导致所有"某酸"都被报
// "没有羧基"——v1.13.0 把名称冲突升成阻断级后，这个老缺陷会直接让
// 乙酸、苯甲酸这类正确结构不出图。
function hasCarbonNeighbor(g, i, except) {
  var a = g.atoms[i]
  for (var k = 0; k < a.nbr.length; k++) {
    var t = a.nbr[k].to
    if (t === except) continue
    if (g.atoms[t].sym === 'C') return true
  }
  return false
}

function hasCarboxyl(g) {
  for (var i = 0; i < g.atoms.length; i++) {
    if (!isCarbonylC(g, i)) continue
    var a = g.atoms[i]
    for (var k = 0; k < a.nbr.length; k++) {
      var o = a.nbr[k].to
      if (g.atoms[o].sym === 'O' && orderOf(g, a.nbr[k].bond) === 1 && !hasCarbonNeighbor(g, o, i)) return true
    }
  }
  return false
}

function hasEster(g) {
  for (var i = 0; i < g.atoms.length; i++) {
    if (!isCarbonylC(g, i)) continue
    var a = g.atoms[i]
    for (var k = 0; k < a.nbr.length; k++) {
      var o = a.nbr[k].to
      if (g.atoms[o].sym === 'O' && orderOf(g, a.nbr[k].bond) === 1 && hasCarbonNeighbor(g, o, i)) return true
    }
  }
  return false
}

function hasAldehyde(g) {
  for (var i = 0; i < g.atoms.length; i++) {
    if (!isCarbonylC(g, i)) continue
    var a = g.atoms[i]
    if (a.h >= 1) return true
    for (var k = 0; k < a.nbr.length; k++) if (g.atoms[a.nbr[k].to].sym === 'H') return true
  }
  return false
}

function hasKetone(g) {
  for (var i = 0; i < g.atoms.length; i++) {
    if (!isCarbonylC(g, i)) continue
    var n = 0
    var a = g.atoms[i]
    for (var k = 0; k < a.nbr.length; k++) if (g.atoms[a.nbr[k].to].sym === 'C') n++
    if (n >= 2) return true
  }
  return false
}

function hasAlcohol(g) {
  for (var i = 0; i < g.atoms.length; i++) {
    var a = g.atoms[i]
    if (a.sym !== 'C' || isCarbonylC(g, i)) continue
    for (var k = 0; k < a.nbr.length; k++) {
      var o = g.atoms[a.nbr[k].to]
      if (o.sym === 'O' && orderOf(g, a.nbr[k].bond) === 1 && (o.h >= 1 || o.charge < 0)) return true
    }
  }
  return false
}

function hasPhenol(g) {
  for (var i = 0; i < g.atoms.length; i++) {
    var a = g.atoms[i]
    if (a.sym !== 'C' || !a.arom) continue
    for (var k = 0; k < a.nbr.length; k++) {
      var o = g.atoms[a.nbr[k].to]
      if (o.sym === 'O' && orderOf(g, a.nbr[k].bond) === 1 && (o.h >= 1 || o.charge < 0)) return true
    }
  }
  return false
}

function hasAmide(g) {
  for (var i = 0; i < g.atoms.length; i++) {
    if (!isCarbonylC(g, i)) continue
    var a = g.atoms[i]
    for (var k = 0; k < a.nbr.length; k++) {
      if (g.atoms[a.nbr[k].to].sym === 'N') return true
    }
  }
  return false
}

function hasAmine(g) {
  for (var i = 0; i < g.atoms.length; i++) {
    var a = g.atoms[i]
    if (a.sym !== 'N' || a.charge > 0) continue
    var c = 0
    var nearCarbonyl = false
    for (var k = 0; k < a.nbr.length; k++) {
      var nb = a.nbr[k].to
      if (g.atoms[nb].sym === 'C') {
        c++
        if (isCarbonylC(g, nb)) nearCarbonyl = true
      }
    }
    if (c > 0 && !nearCarbonyl) return true
  }
  return false
}

function hasNitro(g) {
  for (var i = 0; i < g.atoms.length; i++) {
    var a = g.atoms[i]
    if (a.sym !== 'N') continue
    var o = 0
    for (var k = 0; k < a.nbr.length; k++) if (g.atoms[a.nbr[k].to].sym === 'O') o++
    if (o >= 2) return true
  }
  return false
}

function hasSulfonic(g) {
  for (var i = 0; i < g.atoms.length; i++) {
    var a = g.atoms[i]
    if (a.sym !== 'S') continue
    var dbl = 0
    var singleO = false
    for (var k = 0; k < a.nbr.length; k++) {
      var o = g.atoms[a.nbr[k].to]
      if (o.sym !== 'O') continue
      if (orderOf(g, a.nbr[k].bond) === 2) dbl++
      else singleO = true
    }
    if (dbl >= 2 && singleO) return true
  }
  return false
}

function hasBond(g, s1, s2, ord) {
  for (var b = 0; b < g.bonds.length; b++) {
    var bd = g.bonds[b]
    if (bd.order === 1.5) continue
    var o = orderOf(g, b)
    if (o !== ord) continue
    var a = g.atoms[bd.a].sym
    var b2 = g.atoms[bd.b].sym
    if ((a === s1 && b2 === s2) || (a === s2 && b2 === s1)) return true
  }
  return false
}

function hasHalogen(g, sym) {
  for (var i = 0; i < g.atoms.length; i++) if (g.atoms[i].sym === sym) return true
  return false
}

// 烯醇片段 C=C-OH（非芳香）：酮-烯醇互变的烯醇式。
// 苯酚的 O-C 是芳香键不算；维生素C 的烯醇是真实结构，只有名称规则用到它。
function hasEnol(g) {
  for (var i = 0; i < g.atoms.length; i++) {
    var o = g.atoms[i]
    if (o.sym !== 'O' || o.h < 1 || o.charge) continue
    for (var k = 0; k < o.nbr.length; k++) {
      var bi = o.nbr[k].bond
      if (orderOf(g, bi) !== 1) continue
      var c = g.atoms[o.nbr[k].to]
      if (c.sym !== 'C' || c.arom) continue
      for (var m = 0; m < c.nbr.length; m++) {
        var nb = c.nbr[m]
        if (nb.to === o.nbr[k].to) continue
        var cc = g.atoms[nb.to]
        if (cc.sym === 'C' && !cc.arom && orderOf(g, nb.bond) === 2) return true
      }
    }
  }
  return false
}

// ---------------- 名称 → 官能团 ----------------

var NAME_RULES = [
  { re: /酚/, fn: hasPhenol, msg: '名称含「酚」，但结构里没有芳香环上的羟基' },
  { re: /酰胺/, fn: hasAmide, msg: '名称含「酰胺」，但结构里没有 C(=O)-N' },
  { re: /酯/, fn: hasEster, msg: '名称含「酯」，但结构里没有酯基 C(=O)-O-C' },
  { re: /醛/, fn: hasAldehyde, msg: '名称含「醛」，但结构里没有醛基 CHO' },
  { re: /酮/, fn: hasKetone, msg: '名称含「酮」，但结构里没有羰基 C=O（连两个碳）' },
  { re: /醇/, fn: hasAlcohol, msg: '名称含「醇」，但结构里没有醇羟基' },
  { re: /胺/, fn: hasAmine, msg: '名称含「胺」，但结构里没有氨基' },
  { re: /硝基/, fn: hasNitro, msg: '名称含「硝基」，但结构里没有 -NO2' },
  { re: /磺酸/, fn: hasSulfonic, msg: '名称含「磺酸」，但结构里没有 -SO3H' },
  { re: /苯|芳环|芳香/, fn: hasAromaticRing, msg: '名称含苯/芳环，但结构里没有芳香环' },
  { re: /烯醇/, fn: hasEnol, msg: '名称含「烯醇」，但结构里没有 C=C-OH 烯醇片段' },
  { re: /烯/, fn: function (g) { return hasBond(g, 'C', 'C', 2) }, msg: '名称含「烯」，但结构里没有 C=C' },
  { re: /炔/, fn: function (g) { return hasBond(g, 'C', 'C', 3) }, msg: '名称含「炔」，但结构里没有 C≡C' }
]

function nameChecks(g, name, opts) {
  var out = []
  var n = String(name || '')
  if (!n) return out
  var bigRing = !!(opts && opts.bigRing)
  for (var i = 0; i < NAME_RULES.length; i++) {
    var r = NAME_RULES[i]
    if (!r.re.test(n)) continue
    if (!r.fn(g)) out.push(r.msg)
  }
  // 羧酸单独判：排除无机酸、磺酸与"石炭酸"这类历史别名（它是苯酚，没有羧基）
  if (/酸$/.test(n) && !/磺酸|硫酸|硝酸|碳酸|磷酸|盐酸|氢硫酸|硅酸|次氯酸|高氯酸|亚硫酸|氢氟酸|氢溴酸|氢碘酸|高锰酸|重铬酸|石炭酸|羧酸/.test(n)) {
    if (!hasCarboxyl(g)) out.push('名称含「酸」，但结构里没有羧基 COOH')
  }
  if (/氯/.test(n) && !hasHalogen(g, 'Cl')) out.push('名称含「氯」，但结构里没有 Cl')
  if (/溴/.test(n) && !hasHalogen(g, 'Br')) out.push('名称含「溴」，但结构里没有 Br')
  if (/碘/.test(n) && !hasHalogen(g, 'I')) out.push('名称含「碘」，但结构里没有 I')
  if (/氟/.test(n) && !hasHalogen(g, 'F')) out.push('名称含「氟」，但结构里没有 F')
  if (/环/.test(n) && !/苯环|芳环|芳香/.test(n) && !g.rings.length && !bigRing) {
    out.push('名称含「环」，但结构里没有环')
  }
  return out
}

// ---------------- 对外入口 ----------------

function addUnique(arr, msg) {
  if (!msg) return
  for (var i = 0; i < arr.length; i++) if (arr[i] === msg) return
  arr.push(msg)
}

/**
 * 汇总一次结构图的所有可判定问题。
 *
 * v1.13.0 起按严重度分级：
 *   fail —— 价态/芳香性异常、分子式主组分不符、名称官能团冲突。**不出图**，
 *           交给调用方把原文与原因显示出来。这类错误如果照画，等于把错答案
 *           画得比正确答案还漂亮。
 *   warn —— 结晶水、电荷、大环等"结构没画全但不算错"的情况，照常出图并标注。
 *
 * @param {object} info molInfo() 的返回（含 formula/issues/graph）
 * @param {string} label 中文名（可能为空）
 * @param {string} stated 模型声明的分子式（可能为空）
 * @param {boolean} fromLib 是否来自结构库（库命中时跳过名称规则，库本身可信）
 */
export function auditMolecule(info, label, stated, fromLib, opts) {
  var findings = []
  function add(level, msg) {
    if (!msg) return
    for (var i = 0; i < findings.length; i++) if (findings[i].msg === msg) return
    findings.push({ level: level, msg: msg })
  }
  if (!info) {
    add('fail', '结构无法解析')
    return { ok: false, issues: ['结构无法解析'], findings: findings, formula: '', stated: '', charge: 0 }
  }
  var own = info.issues || []
  for (var i = 0; i < own.length; i++) add('fail', own[i])

  var f = info.formula || ''
  var parts = splitFormula(stated)
  var sf = parts.main
  if (sf && f && sf !== f) {
    add('fail', '分子式不一致：给出 ' + stated + '，按结构算是 ' + f)
  } else if (sf && f && parts.hydrate.length) {
    // 主组分一致，但声明里带结晶水：图上是无水物，标 warn 不拦
    var hy = []
    for (var h = 0; h < parts.hydrate.length; h++) {
      var it = parts.hydrate[h]
      hy.push((it.n > 1 ? it.n : '') + it.formula)
    }
    add('warn', '结晶水未在结构中体现：给出 ' + hy.join('·') + '，结构按无水物绘制')
  }
  if (parts.charge && info.charge !== undefined && Number(info.charge) !== parts.charge) {
    add('warn', '电荷不一致：声明 ' + parts.charge + '，按结构算是 ' + (info.charge || 0))
  }
  if (!fromLib && info.graph && label) {
    var nc = nameChecks(info.graph, label, opts)
    for (var j = 0; j < nc.length; j++) add('fail', nc[j])
    // v1.18.1：名称-结构同构核对。名称能解析成参照图时，与画的图做 VF2
    // 同构比对——「名称是异丙醇、骨架画成丙醇」这类错误分子式和价态都
    // 查不出来（两者分子式相同、价态正常），只有同构能抓住。
    // 解析不了的名字（俗名/歧义名）静默跳过，绝不因为「看不懂」而拦截。
    if (info.graph.atoms.length <= 60) {
      var ref = parseName(label)
      if (ref) {
        var drawnG = { atoms: info.graph.atoms, bonds: info.graph.bonds, order: info.graph.order }
        if (!graphsIsomorphic(ref, drawnG)) {
          add('fail', '结构图与名称不符：按「' + label + '」核对，图上画的不是这种物质')
        }
      }
    }
  }
  var issues = []
  for (var k = 0; k < findings.length; k++) issues.push(findings[k].msg)
  return {
    ok: !hasFail(findings),
    issues: issues,
    findings: findings,
    formula: f,
    stated: sf,
    charge: parts.charge
  }
}

/** findings 里是否有阻断级问题 */
export function hasFail(findings) {
  if (!findings) return false
  for (var i = 0; i < findings.length; i++) if (findings[i].level === 'fail') return true
  return false
}

/** 第一条阻断级原因（没有则返回 ''） */
export function firstFail(findings) {
  if (!findings) return ''
  for (var i = 0; i < findings.length; i++) if (findings[i].level === 'fail') return findings[i].msg
  return ''
}

export { nameChecks }
