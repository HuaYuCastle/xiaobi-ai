/* 结构简式 → SMILES 解析器（v1.18.6 探针）
 *
 * 中学化学的「结构简式」：CH3CH2OH、CH3COOH、(CH3)2CHCH2OH、C6H5OH 这类。
 * 与 nameParse.js（中文名 → SMILES）互补：这里管拉丁缩写式。
 *
 * 保守原则：解析不了返回 null，调用方静默跳过，绝不因「看不懂」拦截；
 * 歧义式（C2H6O 这类分子式、C6H4X2 多取代苯、离子）一律拒绝。
 *
 * 两种数字语义（关键）：
 *   CH3 —— 数字属于随后的 H（碳带 3 个 H）
 *   C2H5 —— 数字属于 C（烷基块：2 个碳 5 个 H，出现在 O/官能团之后）
 *
 * 官能团在读到 C/N 时优先匹配：COOH→羧酸、COO→酯、CO+原子→酮、
 * HO→醛、NO2→硝基。H 全部隐式，渲染器按价态自动补，骨架正确即可。
 * 苯环只支持 C6H5- 单取代前缀（主入口剥前缀递归），多取代拒绝。
 */
import { inspectSmiles } from './mol.js'
import { graphsIsomorphic } from './vf2.js'

var VALENCE = { C: 4, N: 3, O: 2, S: 2, F: 1, Cl: 1, Br: 1, I: 1, P: 3, Si: 4 }

function isUpper(c) { return c >= 'A' && c <= 'Z' }
function isLower(c) { return c >= 'a' && c <= 'z' }
function isDigit(c) { return c >= '0' && c <= '9' }

/* 下标数字（₀-₉）：beautify 会把 CH3 美化成 CH₃，方程式文本先过 plainify
 * 再进解析器——词法必须吃下标，否则线上全盲（实测踩过） */
function dig(c) {
  if (c >= '0' && c <= '9') return c.charCodeAt(0) - 48
  var code = c.charCodeAt(0)
  if (code >= 0x2080 && code <= 0x2089) return code - 0x2080
  return -1
}

function readElement(s, i) {
  var c = s.charAt(i)
  if (!(c >= 'A' && c <= 'Z')) return null
  var sym = c
  if (i + 1 < s.length && isLower(s.charAt(i + 1))) {
    var two = sym + s.charAt(i + 1)
    if (VALENCE[two] !== undefined) { return { sym: two, next: i + 2 } }
  }
  return { sym: sym, next: i + 1 }
}

function readCount(s, i) {
  var n = 0
  var has = false
  while (i < s.length) {
    var d = dig(s.charAt(i))
    if (d < 0) break
    n = n * 10 + d
    has = true
    i++
  }
  return { n: has ? n : 1, next: i }
}

/* ---------------- 词法 ----------------
 * unit: { kind:'atom', sym, h, bond, branches:[unit[]] }
 *       { kind:'alkyl', n, h, bond }（C2H5，build 展开成 n 个碳）
 *       { kind:'phenyl', bond }（C6H5，只允许串首，主入口已剥） */
function lex(s) {
  var units = []
  var pending = []   // 开头括号/开头 H：挂到下一个主链原子
  var i = 0
  var bond = 1
  while (i < s.length) {
    var c = s.charAt(i)
    if (c === ' ') { i++; continue }
    if (c === '=') { if (bond !== 1) return null; bond = 2; i++; continue }
    if (c === '#' || c === '≡') { if (bond !== 1) return null; bond = 3; i++; continue }
    if (c === '[' || c === ')' || c === ']' || c === '·' || c === '•') return null
    if (c === '(') {
      var deep = 1
      var j = i + 1
      while (j < s.length && deep > 0) {
        if (s.charAt(j) === '(') deep++
        else if (s.charAt(j) === ')') deep--
        j++
      }
      if (deep !== 0) return null
      var inner = lex(s.slice(i + 1, j - 1))
      if (!inner || !inner.length) return null
      var rc = readCount(s, j)
      for (var b = 0; b < rc.n; b++) {
        if (units.length) units[units.length - 1].branches.push(inner)
        else pending.push(inner)
      }
      i = rc.next
      continue
    }
    if (c === 'H') {
      var rh = readCount(s, i + 1)
      if (units.length) units[units.length - 1].h += rh.n
      else pending.push([{ kind: 'atom', sym: 'H', h: rh.n, bond: 1, branches: [] }])
      i = rh.next
      continue
    }
    var el = readElement(s, i)
    if (!el) return null
    var sym = el.sym
    var after = el.next
    // 官能团特判：读 C 时看后面的序列（优先级 COOH > COO > CO+x > HO）
    if (sym === 'C') {
      var rest = s.slice(after)
      if (rest.indexOf('OOH') === 0) { units.push({ kind: 'atom', sym: 'C', h: 0, bond: bond, branches: [], grp: 'acid' }); bond = 1; i = after + 3; continue }
      if (rest.indexOf('OO') === 0) { units.push({ kind: 'atom', sym: 'C', h: 0, bond: bond, branches: [], grp: 'ester' }); bond = 1; i = after + 2; continue }
      if (rest.charAt(0) === 'O' && rest.length > 1 && isUpper(rest.charAt(1))) { units.push({ kind: 'atom', sym: 'C', h: 0, bond: bond, branches: [], grp: 'keto' }); bond = 1; i = after + 1; continue }
      // 醛只认「HO 后不是大写原子」：CHO 行尾/CHOH 的 HO 后是 H（大写）→ 醇，不进特判
      if (rest.indexOf('HO') === 0 && (rest.length === 2 || !isUpper(rest.charAt(2)))) { units.push({ kind: 'atom', sym: 'C', h: 1, bond: bond, branches: [], grp: 'aldehyde' }); bond = 1; i = after + 2; continue }
    }
    if (sym === 'N' && s.slice(after).indexOf('O2') === 0) {
      units.push({ kind: 'atom', sym: 'N', h: 0, bond: bond, branches: [], grp: 'nitro' })
      bond = 1; i = after + 3; continue
    }
    // C + 数字 → 苯基（C6H5）或烷基块（C2H5）
    if (sym === 'C' && after < s.length && dig(s.charAt(after)) >= 0) {
      var rn = readCount(s, after)
      if (s.charAt(rn.next) !== 'H') return null
      var rh = readCount(s, rn.next + 1)
      if (rn.n === 6) {
        if (rh.n !== 5) return null   // C6H4/C6H6 等歧义，拒绝
        units.push({ kind: 'phenyl', bond: bond, branches: [] })
      } else {
        if (rn.n < 2 || rn.n > 4) return null
        units.push({ kind: 'alkyl', n: rn.n, h: rh.n, bond: bond, branches: [] })
      }
      bond = 1
      i = rh.next
      continue
    }
    // 卤素：永远作前一原子的分支（CH2BrCH2Br 的 Br 不进主链——Br 满价 1，
    // 进主链必然超价被拒）。Br2/Cl4 的数字是卤素计数；开头卤素（HBr/Br2）拒绝。
    if (sym === 'F' || sym === 'Cl' || sym === 'Br' || sym === 'I') {
      var xr = readCount(s, after)
      if (!units.length) return null
      for (var xb = 0; xb < xr.n; xb++) {
        units[units.length - 1].branches.push([{ kind: 'atom', sym: sym, h: 0, bond: 1, branches: [] }])
      }
      i = xr.next
      continue
    }
    units.push({ kind: 'atom', sym: sym, h: 0, bond: bond, branches: [] })
    bond = 1
    i = after
  }
  if (pending.length && units.length) {
    for (var p = 0; p < pending.length; p++) {
      var pg = pending[p]
      if (pg.length === 1 && pg[0].sym === 'H') units[0].h += pg[0].h
      else units[0].branches.push(pg)
    }
  }
  if (pending.length && !units.length) return null
  return units
}

/* ---------------- 建图：展开官能团/烷基块 ----------------
 * chain: [{sym, h, bond, branches:[chain]}]，H 为显式计数（CH3 的 3）。
 * 烷基块 CnH(2n+1) 的 H 分配看方向：
 *   块后还有主链原子（X 接块末碳）→ [C1(h3), C2(h2), ..., Cn(h2)]
 *   块是链尾（C1 接前面的 O/官能团）→ [C1(h2, bond), C2(h2), ..., Cn(h3)]
 * 连接点碳恒为 h=2（接 1 键后满 4 价），末端甲基 h=3。 */
function build(units) {
  var chain = []
  for (var i = 0; i < units.length; i++) {
    var u = units[i]
    if (u.kind === 'phenyl') return null
    if (u.kind === 'alkyl') {
      if (u.h !== 2 * u.n + 1) return null
      var tail = i < units.length - 1   // 块后还有原子：后续接块末碳
      for (var k = 0; k < u.n; k++) {
        var h
        if (tail) h = k === 0 ? 3 : 2
        else h = k === 0 ? 2 : (k === u.n - 1 ? 3 : 2)
        // 连接点碳（h=2）承接块上挂的卤素分支
        var abr = (k === 0 && !tail) || (k === u.n - 1 && tail) ? u.branches : []
        chain.push({ sym: 'C', h: h, bond: k === 0 ? u.bond : 1, branches: abr })
      }
      continue
    }
    var branches = []
    for (var b = 0; b < u.branches.length; b++) {
      var sub = build(u.branches[b])
      if (!sub) return null
      branches.push(sub)
    }
    if (u.grp === 'acid' || u.grp === 'ester') {
      chain.push({ sym: 'C', h: u.h, bond: u.bond, branches: branches.concat([[{ sym: 'O', h: 0, bond: 2, branches: [] }]]) })
      chain.push({ sym: 'O', h: 0, bond: 1, branches: [], fromGrp: true })
    } else if (u.grp === 'keto') {
      chain.push({ sym: 'C', h: u.h, bond: u.bond, branches: branches.concat([[{ sym: 'O', h: 0, bond: 2, branches: [] }]]) })
    } else if (u.grp === 'aldehyde') {
      chain.push({ sym: 'C', h: u.h, bond: u.bond, branches: branches.concat([[{ sym: 'O', h: 0, bond: 2, branches: [] }]]) })
    } else if (u.grp === 'nitro') {
      // 硝基 N 是 5 价（N(=O)=O），checkChain 按 5 校验
      chain.push({ sym: 'N', h: u.h, bond: u.bond, nitro: true, branches: branches.concat([[{ sym: 'O', h: 0, bond: 2, branches: [] }]]) })
      chain.push({ sym: 'O', h: 0, bond: 2, branches: [] })
    } else {
      chain.push({ sym: u.sym, h: u.h, bond: u.bond, branches: branches })
    }
  }
  return chain
}

/* 末端 O 键级补足（醛兜底）：C-O 单键且 C 含该 O 后总价 3 → O 升双键；
 * 4 → 保持（醇）。其他值说明写法非法，拒绝。分支键要算进 C 的总价。
 * 官能团自带的 O（羧酸/酯的 -OH）不参与补足——它已是单键定式。 */
function fixTailO(chain) {
  var n = chain.length
  if (n < 2) return true
  var o = chain[n - 1]
  var c = chain[n - 2]
  if (o.sym !== 'O' || o.bond !== 1 || c.sym !== 'C') return true
  if (o.fromGrp) return true
  var ct = c.h + (n > 2 ? c.bond : 0) + 1
  for (var b = 0; b < c.branches.length; b++) ct += c.branches[b][0].bond
  if (ct === 4) { o.bond = 1; return true }
  if (ct === 3) { o.bond = 2; return true }
  return false
}

/* 价态校验：每原子总键数 ≤ 满价（硝基 N 按 5）。分支递归。 */
function checkChain(chain) {
  for (var i = 0; i < chain.length; i++) {
    var a = chain[i]
    var total = a.h + (i > 0 ? a.bond : 0) + (i < chain.length - 1 ? 1 : 0)
    for (var b = 0; b < a.branches.length; b++) total += a.branches[b][0].bond
    var va = a.nitro ? 5 : (VALENCE[a.sym] || 0)
    if (total > va) return false
    for (var b2 = 0; b2 < a.branches.length; b2++) {
      if (!checkChain(a.branches[b2])) return false
    }
  }
  return true
}

/* ---------------- SMILES 生成 ----------------
 * bond 前缀写在原子前（与前一原子的键）；分支括号跟在原子后。
 * 分支首原子也要输出 bond 前缀（分支的 bond 是与挂接原子的键，
 * 醛/羧酸的 =O 全靠它——漏了会变成 -O 单键，酸变醇）。 */
function emit(chain, isBranch) {
  var out = ''
  for (var i = 0; i < chain.length; i++) {
    var a = chain[i]
    if (i > 0 || isBranch) out += a.bond === 2 ? '=' : a.bond === 3 ? '#' : ''
    out += a.sym
    for (var b = 0; b < a.branches.length; b++) out += '(' + emit(a.branches[b], true) + ')'
  }
  return out
}

/* 主入口：'CH3COOH' → 'CC(=O)O'；解析不了返回 null */
export function condensedToSmiles(s, inPhenyl) {
  var str = String(s || '').replace(/\s/g, '')
  if (!str || str.length > 60) return null
  // 苯基前缀：C6H5 后必须跟取代基（C6H6 单独出现是分子式，拒绝）。
  // 取代基可以无碳（OH/NH2/NO2/Br），跳过 hasC 检查；纯卤素取代基
  // （C6H5Br）不走递归——卤素开头在 lex 里按「无挂接」拒绝
  if (str.indexOf('C6H5') === 0 && str.length > 4 && isUpper(str.charAt(4))) {
    var tail = str.slice(4)
    if (/^(F|Cl|Br|I)$/.test(tail)) return 'c1ccccc1' + tail
    var sub = condensedToSmiles(tail, true)
    if (!sub) return null
    return 'c1ccccc1' + sub
  }
  var units = lex(str)
  if (!units || !units.length) return null
  var chain = build(units)
  if (!chain || !chain.length) return null
  if (!inPhenyl) {
    var hasC = false
    for (var i = 0; i < chain.length; i++) { if (chain[i].sym === 'C') hasC = true }
    if (!hasC) return null   // 无碳不是有机结构简式（H2O 这类）
  }
  if (!fixTailO(chain)) return null
  if (!checkChain(chain)) return null
  var sm = emit(chain, false)
  // 产物必须能被渲染器解析——解析不了说明骨架非法，宁可不给
  if (!inspectSmiles(sm).ok) return null
  return sm
}

/* 探针用：解析 + 与期望 SMILES 做 VF2 同构核对（防「能解析但画错」） */
export function condensedCheck(s, expectSmiles) {
  var got = condensedToSmiles(s)
  if (!got) return { ok: false, reason: '解析失败' }
  if (got === expectSmiles) return { ok: true, smiles: got }
  var a = inspectSmiles(got)
  var b = inspectSmiles(expectSmiles)
  if (!a.ok || !b.ok) return { ok: false, smiles: got, reason: 'SMILES 解析失败' }
  // 同构即认为对（SMILES 写法可以不同：Oc1ccccc1 与 c1ccccc1O）
  try {
    var vf2 = graphsIsomorphic(a.graph, b.graph)
    if (vf2) return { ok: true, smiles: got }
  } catch (e) { /* fallthrough */ }
  return { ok: false, smiles: got, reason: '与期望不同构' }
}
