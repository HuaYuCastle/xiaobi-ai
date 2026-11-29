/* 化学速查（v1.19.4）：摩尔质量与元素信息本地直答
 *
 * 与配平器（balance.js）同一模式：问题命中触发词且物质可解析时本地计算，
 * 不请求模型——摩尔质量是确定性算术，模型偶尔算错；元素信息是固定事实，
 * 查表比生成可靠。答案为多行纯文本，走聊天渲染管线（plainify 自动转下标）。
 *
 * 口径：主结果按教材近似相对原子质量（整数，Cl=35.5）计算——这是高中
 * 解题的实际口径；mol.js 的精确表（1.008 等）仍用于分子详情页。
 */

import { MOL_LIB } from './molLib.js'

/* ---------------- 数据 ---------------- */

// 教材近似相对原子质量（人教版高中口径）
var TB = {
  H: 1, He: 4, Li: 7, Be: 9, B: 11, C: 12, N: 14, O: 16, F: 19, Ne: 20,
  Na: 23, Mg: 24, Al: 27, Si: 28, P: 31, S: 32, Cl: 35.5, Ar: 40,
  K: 39, Ca: 40, Ti: 48, Cr: 52, Mn: 55, Fe: 56, Cu: 64, Zn: 65,
  Br: 80, Ag: 108, Sn: 119, I: 127, Ba: 137, Pt: 195, Au: 197, Hg: 201, Pb: 207
}

// 常见离子（名称 → 化学式）：「硫酸根的摩尔质量」这类问法
var IONS = {
  氢氧根: 'OH', 铵根: 'NH4', 硝酸根: 'NO3', 硫酸根: 'SO4', 亚硫酸根: 'SO3',
  碳酸根: 'CO3', 碳酸氢根: 'HCO3', 磷酸根: 'PO4', 高锰酸根: 'MnO4',
  氯酸根: 'ClO3', 次氯酸根: 'ClO', 氢硫酸根: 'HS', 硫酸氢根: 'HSO4'
}

// 常见无机物（教材高频；有机物走 molLib 名称命中）
var SUBSTANCES = {
  水: 'H2O', 过氧化氢: 'H2O2', 双氧水: 'H2O2', 氨气: 'NH3', 一氧化碳: 'CO',
  氧气: 'O2', 氢气: 'H2', 氮气: 'N2', 氯气: 'Cl2', 臭氧: 'O3',
  硫化氢: 'H2S', 氯化氢: 'HCl', 甲烷: 'CH4', 乙醇: 'C2H5OH', 酒精: 'C2H5OH',
  葡萄糖: 'C6H12O6',
  二氧化碳: 'CO2', 一氧化氮: 'NO', 二氧化氮: 'NO2', 二氧化硫: 'SO2',
  三氧化硫: 'SO3', 氧化钙: 'CaO', 生石灰: 'CaO', 氧化铜: 'CuO',
  氧化铁: 'Fe2O3', 四氧化三铁: 'Fe3O4', 二氧化锰: 'MnO2', 三氧化二铝: 'Al2O3',
  硫酸: 'H2SO4', 硝酸: 'HNO3', 碳酸: 'H2CO3', 盐酸: 'HCl',
  氢氧化钠: 'NaOH', 氢氧化钾: 'KOH', 氢氧化钙: 'Ca(OH)2', 氢氧化铜: 'Cu(OH)2',
  氯化钠: 'NaCl', 氯化钾: 'KCl', 氯化钙: 'CaCl2', 氯化铜: 'CuCl2',
  氯化铁: 'FeCl3', 氯化亚铁: 'FeCl2', 氯化银: 'AgCl', 氯化钡: 'BaCl2',
  碳酸钠: 'Na2CO3', 碳酸氢钠: 'NaHCO3', 碳酸钙: 'CaCO3', 碳酸钾: 'K2CO3',
  碳酸钡: 'BaCO3', 硫酸铜: 'CuSO4', 胆矾: 'CuSO4·5H2O', 五水硫酸铜: 'CuSO4·5H2O',
  硫酸钠: 'Na2SO4', 硫酸钾: 'K2SO4', 硫酸铵: '(NH4)2SO4', 硫酸铁: 'Fe2(SO4)3',
  硫酸亚铁: 'FeSO4', 硫酸钡: 'BaSO4', 硝酸钾: 'KNO3', 硝酸铵: 'NH4NO3',
  硝酸银: 'AgNO3', 高锰酸钾: 'KMnO4', 氯酸钾: 'KClO3', 亚硫酸钠: 'Na2SO3',
  尿素: 'CO(NH2)2', 碱式碳酸铜: 'Cu2(OH)2CO3'
}

// 元素表：[序数, 符号, 中文名, 相对原子质量, 周期, 族, 类别, 常见化合价]
// 收录 1-56 + 72-86 + 89-92：高中全部涉及 + 常见过渡/锕系开头
var ELEMENTS = [
  [1, 'H', '氢', 1.008, 1, 'ⅠA', '非金属', '+1、−1'],
  [2, 'He', '氦', 4.003, 1, '0', '稀有气体', ''],
  [3, 'Li', '锂', 6.94, 2, 'ⅠA', '碱金属', '+1'],
  [4, 'Be', '铍', 9.012, 2, 'ⅡA', '碱土金属', '+2'],
  [5, 'B', '硼', 10.81, 2, 'ⅢA', '非金属', '+3'],
  [6, 'C', '碳', 12.011, 2, 'ⅣA', '非金属', '+2、+4、−4'],
  [7, 'N', '氮', 14.007, 2, 'ⅤA', '非金属', '−3、+3、+5'],
  [8, 'O', '氧', 15.999, 2, 'ⅥA', '非金属', '−2'],
  [9, 'F', '氟', 18.998, 2, 'ⅦA', '卤素', '−1'],
  [10, 'Ne', '氖', 20.180, 2, '0', '稀有气体', ''],
  [11, 'Na', '钠', 22.990, 3, 'ⅠA', '碱金属', '+1'],
  [12, 'Mg', '镁', 24.305, 3, 'ⅡA', '碱土金属', '+2'],
  [13, 'Al', '铝', 26.982, 3, 'ⅢA', '金属', '+3'],
  [14, 'Si', '硅', 28.085, 3, 'ⅣA', '类金属', '+4、−4'],
  [15, 'P', '磷', 30.974, 3, 'ⅤA', '非金属', '−3、+3、+5'],
  [16, 'S', '硫', 32.06, 3, 'ⅥA', '非金属', '−2、+4、+6'],
  [17, 'Cl', '氯', 35.45, 3, 'ⅦA', '卤素', '−1、+1、+5、+7'],
  [18, 'Ar', '氩', 39.948, 3, '0', '稀有气体', ''],
  [19, 'K', '钾', 39.098, 4, 'ⅠA', '碱金属', '+1'],
  [20, 'Ca', '钙', 40.078, 4, 'ⅡA', '碱土金属', '+2'],
  [21, 'Sc', '钪', 44.956, 4, 'ⅢB', '过渡金属', '+3'],
  [22, 'Ti', '钛', 47.867, 4, 'ⅣB', '过渡金属', '+2、+3、+4'],
  [23, 'V', '钒', 50.942, 4, 'ⅤB', '过渡金属', '+2、+3、+4、+5'],
  [24, 'Cr', '铬', 52.00, 4, 'ⅥB', '过渡金属', '+2、+3、+6'],
  [25, 'Mn', '锰', 54.938, 4, 'ⅦB', '过渡金属', '+2、+4、+6、+7'],
  [26, 'Fe', '铁', 55.845, 4, 'Ⅷ', '过渡金属', '+2、+3'],
  [27, 'Co', '钴', 58.933, 4, 'Ⅷ', '过渡金属', '+2、+3'],
  [28, 'Ni', '镍', 58.693, 4, 'Ⅷ', '过渡金属', '+2'],
  [29, 'Cu', '铜', 63.546, 4, 'ⅠB', '过渡金属', '+1、+2'],
  [30, 'Zn', '锌', 65.38, 4, 'ⅡB', '过渡金属', '+2'],
  [31, 'Ga', '镓', 69.723, 4, 'ⅢA', '金属', '+3'],
  [32, 'Ge', '锗', 72.630, 4, 'ⅣA', '类金属', '+2、+4'],
  [33, 'As', '砷', 74.922, 4, 'ⅤA', '非金属', '−3、+3、+5'],
  [34, 'Se', '硒', 78.971, 4, 'ⅥA', '非金属', '−2、+4、+6'],
  [35, 'Br', '溴', 79.904, 4, 'ⅦA', '卤素', '−1'],
  [36, 'Kr', '氪', 83.798, 4, '0', '稀有气体', ''],
  [37, 'Rb', '铷', 85.468, 5, 'ⅠA', '碱金属', '+1'],
  [38, 'Sr', '锶', 87.62, 5, 'ⅡA', '碱土金属', '+2'],
  [39, 'Y', '钇', 88.906, 5, 'ⅢB', '过渡金属', '+3'],
  [40, 'Zr', '锆', 91.224, 5, 'ⅣB', '过渡金属', '+4'],
  [41, 'Nb', '铌', 92.906, 5, 'ⅤB', '过渡金属', '+5'],
  [42, 'Mo', '钼', 95.95, 5, 'ⅥB', '过渡金属', '+4、+6'],
  [43, 'Tc', '锝', 98, 5, 'ⅦB', '过渡金属', ''],
  [44, 'Ru', '钌', 101.07, 5, 'Ⅷ', '过渡金属', ''],
  [45, 'Rh', '铑', 102.91, 5, 'Ⅷ', '过渡金属', ''],
  [46, 'Pd', '钯', 106.42, 5, 'Ⅷ', '过渡金属', '+2'],
  [47, 'Ag', '银', 107.87, 5, 'ⅠB', '过渡金属', '+1'],
  [48, 'Cd', '镉', 112.41, 5, 'ⅡB', '过渡金属', '+2'],
  [49, 'In', '铟', 114.82, 5, 'ⅢA', '金属', '+3'],
  [50, 'Sn', '锡', 118.71, 5, 'ⅣA', '金属', '+2、+4'],
  [51, 'Sb', '锑', 121.76, 5, 'ⅤA', '金属', '+3、+5'],
  [52, 'Te', '碲', 127.60, 5, 'ⅥA', '非金属', '−2、+4、+6'],
  [53, 'I', '碘', 126.90, 5, 'ⅦA', '卤素', '−1'],
  [54, 'Xe', '氙', 131.29, 5, '0', '稀有气体', ''],
  [55, 'Cs', '铯', 132.91, 6, 'ⅠA', '碱金属', '+1'],
  [56, 'Ba', '钡', 137.33, 6, 'ⅡA', '碱土金属', '+2'],
  [57, 'La', '镧', 138.91, 6, '镧系', '镧系', '+3'],
  [58, 'Ce', '铈', 140.12, 6, '镧系', '镧系', '+3、+4'],
  [59, 'Pr', '镨', 140.91, 6, '镧系', '镧系', '+3'],
  [60, 'Nd', '钕', 144.24, 6, '镧系', '镧系', '+3'],
  [61, 'Pm', '钷', 145, 6, '镧系', '镧系', '+3'],
  [62, 'Sm', '钐', 150.36, 6, '镧系', '镧系', '+2、+3'],
  [63, 'Eu', '铕', 151.96, 6, '镧系', '镧系', '+2、+3'],
  [64, 'Gd', '钆', 157.25, 6, '镧系', '镧系', '+3'],
  [65, 'Tb', '铽', 158.93, 6, '镧系', '镧系', '+3、+4'],
  [66, 'Dy', '镝', 162.50, 6, '镧系', '镧系', '+3'],
  [67, 'Ho', '钬', 164.93, 6, '镧系', '镧系', '+3'],
  [68, 'Er', '铒', 167.26, 6, '镧系', '镧系', '+3'],
  [69, 'Tm', '铥', 168.93, 6, '镧系', '镧系', '+2、+3'],
  [70, 'Yb', '镱', 173.05, 6, '镧系', '镧系', '+2、+3'],
  [71, 'Lu', '镥', 174.97, 6, '镧系', '镧系', '+3'],
  [72, 'Hf', '铪', 178.49, 6, 'ⅣB', '过渡金属', '+4'],
  [73, 'Ta', '钽', 180.95, 6, 'ⅤB', '过渡金属', '+5'],
  [74, 'W', '钨', 183.84, 6, 'ⅥB', '过渡金属', '+4、+6'],
  [75, 'Re', '铼', 186.21, 6, 'ⅦB', '过渡金属', ''],
  [76, 'Os', '锇', 190.23, 6, 'Ⅷ', '过渡金属', ''],
  [77, 'Ir', '铱', 192.22, 6, 'Ⅷ', '过渡金属', '+3、+4'],
  [78, 'Pt', '铂', 195.08, 6, 'Ⅷ', '过渡金属', '+2、+4'],
  [79, 'Au', '金', 196.97, 6, 'ⅠB', '过渡金属', '+1、+3'],
  [80, 'Hg', '汞', 200.59, 6, 'ⅡB', '过渡金属', '+1、+2'],
  [81, 'Tl', '铊', 204.38, 6, 'ⅢA', '金属', '+1、+3'],
  [82, 'Pb', '铅', 207.2, 6, 'ⅣA', '金属', '+2、+4'],
  [83, 'Bi', '铋', 208.98, 6, 'ⅤA', '金属', '+3、+5'],
  [84, 'Po', '钋', 209, 6, 'ⅥA', '金属', ''],
  [85, 'At', '砹', 210, 6, 'ⅦA', '卤素', ''],
  [86, 'Rn', '氡', 222, 6, '0', '稀有气体', ''],
  [87, 'Fr', '钫', 223, 7, 'ⅠA', '碱金属', '+1'],
  [88, 'Ra', '镭', 226, 7, 'ⅡA', '碱土金属', '+2'],
  [89, 'Ac', '锕', 227, 7, '锕系', '锕系', '+3'],
  [90, 'Th', '钍', 232.04, 7, '锕系', '锕系', '+4'],
  [91, 'Pa', '镤', 231.04, 7, '锕系', '锕系', '+4、+5'],
  [92, 'U', '铀', 238.03, 7, '锕系', '锕系', '+4、+6']
]

/* ---------------- 化学式解析与质量计算 ---------------- */

// 解析纯化学式（可含括号）：返回按出现顺序的 [符号, 个数] 列表，失败 null
function parseFormula(s) {
  var out = []
  var stack = [out]   // 栈顶是当前层级的有序列表
  var i = 0
  while (i < s.length) {
    var c = s.charAt(i)
    if (c === '(') { stack.push([]); i++; continue }
    if (c === ')') {
      i++
      var num = ''
      while (i < s.length && s.charAt(i) >= '0' && s.charAt(i) <= '9') { num += s.charAt(i); i++ }
      if (!num) return null      // 右括号后必须有系数（Ca(OH)2）
      var mult = parseInt(num, 10)
      var grp = stack.pop()
      if (!stack.length) return null
      var dst = stack[stack.length - 1]
      for (var g = 0; g < grp.length; g++) dst.push([grp[g][0], grp[g][1] * mult])
      continue
    }
    if (c >= 'A' && c <= 'Z') {
      var sym = c
      if (i + 1 < s.length) {
        var c2 = s.charAt(i + 1)
        if (c2 >= 'a' && c2 <= 'z') { sym += c2; i++ }
      }
      i++
      var n = ''
      while (i < s.length && s.charAt(i) >= '0' && s.charAt(i) <= '9') { n += s.charAt(i); i++ }
      stack[stack.length - 1].push([sym, n ? parseInt(n, 10) : 1])
      continue
    }
    return null   // 其它字符（·、电荷、空格）不在纯式范围内
  }
  if (stack.length !== 1) return null
  return out
}

// 带水合物的质量：'CuSO4·5H2O' → { counts, mass, segs }，失败 null
function formulaMass(s) {
  var parts = String(s || '').split('·')
  var all = []
  var segs = []
  for (var p = 0; p < parts.length; p++) {
    var seg = parts[p]
    var lead = ''
    var m = /^(\d+)/.exec(seg)
    if (m) { lead = m[1]; seg = seg.slice(lead.length) }
    var counts = parseFormula(seg)
    if (!counts || !counts.length) return null
    var mult = lead ? parseInt(lead, 10) : 1
    for (var c = 0; c < counts.length; c++) all.push([counts[c][0], counts[c][1] * mult])
    segs.push({ counts: counts, mult: mult })
  }
  if (!all.length) return null
  var mass = 0
  var merged = {}
  for (var a = 0; a < all.length; a++) {
    var am = TB[all[a][0]]
    if (am === undefined) return null
    mass += am * all[a][1]
    merged[all[a][0]] = (merged[all[a][0]] || 0) + all[a][1]
  }
  mass = Math.round(mass * 10) / 10
  return { all: all, segs: segs, merged: merged, mass: mass }
}

// 算式展示：H2SO4 → '2×1 + 32 + 4×16'；CuSO4·5H2O → '64 + 32 + 4×16 + 5×18'
function massExpr(segs) {
  var parts = []
  for (var s = 0; s < segs.length; s++) {
    var seg = segs[s]
    var inner = []
    for (var c = 0; c < seg.counts.length; c++) {
      var sym = seg.counts[c][0]
      var n = seg.counts[c][1]
      inner.push((n === 1 ? '' : n + '×') + TB[sym])
    }
    var txt = inner.join(' + ')
    if (seg.mult > 1) txt = seg.mult + '×(' + txt + ')'
    parts.push(txt)
  }
  return parts.join(' + ')
}

/* ---------------- 物质定位 ---------------- */

// 从问题里找显式化学式：取最长可解析且元素全认识的一段
function findFormulaToken(q) {
  var best = null
  var re = /[A-Za-z0-9()·]+/g
  var m
  while ((m = re.exec(q)) !== null) {
    var tok = m[0]
    if (tok.length < 2 || !/[A-Z]/.test(tok)) continue
    if (!/^[A-Z]/.test(tok)) continue
    var fm = formulaMass(tok)
    if (fm && (!best || tok.length > best.length)) best = tok
  }
  return best
}

// 名称命中：物质表 → 离子表 → molLib，取问题里出现过的最长名
function findNamed(q) {
  var hit = null
  function scan(table, isIon) {
    for (var name in table) {
      if (q.indexOf(name) >= 0) {
        if (!hit || name.length > hit.name.length) {
          hit = { name: name, formula: table[name], ion: !!isIon }
        }
      }
    }
  }
  scan(SUBSTANCES, false)
  scan(IONS, true)
  for (var i = 0; i < MOL_LIB.length; i++) {
    var e = MOL_LIB[i]
    var names = [e.name].concat(e.aliases || [])
    for (var k = 0; k < names.length; k++) {
      if (names[k] && q.indexOf(names[k]) >= 0) {
        if (!hit || names[k].length > hit.name.length) {
          hit = { name: names[k], formula: e.formula, ion: false }
        }
      }
    }
  }
  return hit
}

function findElement(q) {
  var hit = null
  for (var i = 0; i < ELEMENTS.length; i++) {
    var e = ELEMENTS[i]
    if (q.indexOf(e[2]) >= 0) {
      if (!hit || e[2].length > hit[2].length) hit = e
    }
  }
  if (hit) return hit
  // 符号作为独立词（'Na 的原子序数'）：前后不能是字母
  var re = /(^|[^A-Za-z])([A-Z][a-z]?)([^A-Za-z]|$)/g
  var m
  while ((m = re.exec(q)) !== null) {
    for (var j = 0; j < ELEMENTS.length; j++) {
      if (ELEMENTS[j][1] === m[2]) return ELEMENTS[j]
    }
  }
  return null
}

/* ---------------- 两类卡片 ---------------- */

function molarAnswer(q) {
  var fm = findFormulaToken(q)
  var named = findNamed(q)
  var formula = null
  var label = ''
  if (fm && (!named || fm.length >= named.formula.length)) {
    formula = fm
    label = named && named.formula === fm ? named.name + '（' + fm + '）' : fm + ' '
  } else if (named) {
    formula = named.formula
    label = named.name + '（' + named.formula + '）'
  }
  if (!formula) {
    // 无物质可解析：问的是元素的摩尔质量（铁的摩尔质量）→ 元素质量直答
    var el = findElement(q)
    if (el) {
      var em = TB[el[1]] !== undefined ? TB[el[1]] : el[3]
      return el[2] + '（' + el[1] + '）的摩尔质量即其相对原子质量：' + em + ' g/mol'
    }
    return null
  }
  var fmass = formulaMass(formula)
  if (!fmass) return null
  var lines = []
  lines.push(label + '的摩尔质量：')
  lines.push('M = ' + massExpr(fmass.segs) + ' = ' + fmass.mass + ' g/mol')
  return lines.join('\n')
}

function elementAnswer(q) {
  var el = findElement(q)
  if (!el) return null
  var lines = []
  lines.push(el[2] + '（' + el[1] + '，' + el[0] + ' 号元素）')
  lines.push('第 ' + el[4] + ' 周期 · 第 ' + el[5] + ' 族 · ' + el[6])
  var third = '相对原子质量 ' + el[3]
  if (el[7]) third += ' · 常见化合价 ' + el[7]
  lines.push(third)
  return lines.join('\n')
}

/* ---------------- 核外电子排布（Z≤20） ---------------- */

// 高中只要求 1-20 号：K L M N 依次 2/8/8/2 填充（M 层在 Z≤20 时最多 8）。
// 21 号起出现能级交错（Cr 2,8,13,1），简单规则失效——宁可不算，不算错。
function electronShells(z) {
  if (z > 20) return null
  var caps = [2, 8, 8, 2]
  var shells = []
  var left = z
  for (var i = 0; i < caps.length && left > 0; i++) {
    var take = Math.min(caps[i], left)
    shells.push(take)
    left -= take
  }
  return shells
}

var LAYER_NAMES = ['K', 'L', 'M', 'N', 'O']

/* 简单离子电子排布：离子不是中性原子——Na⁺ 是 2、8（失 1 电子），按原子表
 * 回答成 2、8、1 是错误教学信息（v1.19.5 实测踩中）。只收排布确定的：
 * 达成稀有气体构型的 1-20 号离子 + 高中常考的过渡金属离子（Fe²⁺/Fe³⁺/
 * Cu²⁺/Zn²⁺）+ 卤素/银离子。电子数与分层是固定事实，逐条硬编码，不推断。
 * 注意「铁离子」是「亚铁离子」的子串，匹配必须最长名优先。 */
var ION_SHELLS = [
  ['氢离子', 'H⁺', []],
  ['锂离子', 'Li⁺', [2]],
  ['铍离子', 'Be²⁺', [2]],
  ['氮离子', 'N³⁻', [2, 8]],
  ['氧离子', 'O²⁻', [2, 8]],
  ['氟离子', 'F⁻', [2, 8]],
  ['钠离子', 'Na⁺', [2, 8]],
  ['镁离子', 'Mg²⁺', [2, 8]],
  ['铝离子', 'Al³⁺', [2, 8]],
  ['磷离子', 'P³⁻', [2, 8, 8]],
  ['硫离子', 'S²⁻', [2, 8, 8]],
  ['氯离子', 'Cl⁻', [2, 8, 8]],
  ['钾离子', 'K⁺', [2, 8, 8]],
  ['钙离子', 'Ca²⁺', [2, 8, 8]],
  ['亚铁离子', 'Fe²⁺', [2, 8, 14]],
  ['铁离子', 'Fe³⁺', [2, 8, 13]],
  ['铜离子', 'Cu²⁺', [2, 8, 17]],
  ['锌离子', 'Zn²⁺', [2, 8, 18]],
  ['溴离子', 'Br⁻', [2, 8, 18, 8]],
  ['银离子', 'Ag⁺', [2, 8, 18, 18]],
  ['碘离子', 'I⁻', [2, 8, 18, 18, 8]]
]

function findIon(q) {
  var hit = null
  for (var i = 0; i < ION_SHELLS.length; i++) {
    var e = ION_SHELLS[i]
    if (q.indexOf(e[0]) >= 0) {
      if (!hit || e[0].length > hit[0].length) hit = e   // 亚铁离子优先于铁离子
    }
  }
  return hit
}

function electronAnswer(q) {
  // 离子语境优先：题面问「X离子」时按离子排布回答
  if (/离子/.test(q)) {
    var ion = findIon(q)
    if (ion) {
      if (!ion[2].length) return '氢离子（H⁺）没有核外电子（失去唯一电子的裸质子）'
      var total = 0
      for (var t = 0; t < ion[2].length; t++) total += ion[2][t]
      var ip = []
      for (var a = 0; a < ion[2].length; a++) ip.push(String(ion[2][a]))
      var il = []
      for (var b = 0; b < ion[2].length; b++) il.push(LAYER_NAMES[b])
      return ion[0] + '（' + ion[1] + '，核外 ' + total + ' 个电子）电子排布：' +
        ip.join('、') + '（' + il.join('、') + ' 层）'
    }
    // 离子语境但不在表中（如钡离子）→ 交回模型，不按原子硬答
    return null
  }
  var el = findElement(q)
  if (!el) return null
  var shells = electronShells(el[0])
  if (!shells) return null
  var parts = []
  for (var i = 0; i < shells.length; i++) parts.push(String(shells[i]))
  var layers = []
  for (var j = 0; j < shells.length; j++) layers.push(LAYER_NAMES[j])
  return el[2] + '（' + el[1] + '，' + el[0] + ' 号）核外电子排布：' +
    parts.join('、') + '（' + layers.join('、') + ' 层）'
}

/* ---------------- pH ↔ c(H+) 互算 ---------------- */

// 上标数字（答案直接输出已上标形态，plainify 不再改动）
var SUPD = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻' }
function supNum(n) {
  var s = String(n)
  var out = ''
  for (var i = 0; i < s.length; i++) out += SUPD[s.charAt(i)] || s.charAt(i)
  return out
}

// 浓度显示：0.001 → '1×10⁻³'；3.1623e-4 → '3.2×10⁻⁴'（两位有效数字）
function sciFormat(v) {
  var e = Math.floor(Math.log10(v))
  var m = v / Math.pow(10, e)
  var mr = Math.round(m * 10) / 10
  if (mr >= 10) { mr = 1; e += 1 }
  var ms = mr === Math.round(mr) ? String(Math.round(mr)) : mr.toFixed(1)
  if (e === 0) return ms
  return ms + '×10' + supNum(e)
}

function parsePh(s) {
  var m = /[pP][Hh]\s*(?:值)?\s*[=为是:：]\s*([0-9]+(?:\.[0-9]+)?)/.exec(s)
  if (!m) return null
  var v = parseFloat(m[1])
  return v >= 0 && v <= 14 ? v : null
}

// 先认科学计数法（1×10-3 / 10^-3 / 10⁻³ / 10⁻⁵），再认小数——
// 否则 'c(H+)=1×10-11' 会被小数分支误读成 1 mol/L。
// 负号必带（pH 语境 c(H+) 恒 ≤1），指数兼容上标数字。
var SUPREV = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9' }
function sup2ascii(s) {
  var out = ''
  for (var i = 0; i < s.length; i++) out += SUPREV[s.charAt(i)] || s.charAt(i)
  return out
}
function parseConcH(s) {
  var m = /(?:([0-9]+(?:\.[0-9]+)?)\s*[×x*]\s*)?10\s*(?:\^)?\s*(?:⁻|-)\s*([0-9⁰¹²³⁴⁵⁶⁷⁸⁹]+)/.exec(s)
  if (m) {
    var v = (m[1] ? parseFloat(m[1]) : 1) * Math.pow(10, -parseFloat(sup2ascii(m[2])))
    if (v > 0) return v
  }
  m = /c\s*\(\s*[Hh]\s*\+?\s*\)\s*[=为是:：]\s*([0-9]+(?:\.[0-9]+)?)/.exec(s)
  if (m) {
    var v2 = parseFloat(m[1])
    if (v2 > 0) return v2
  }
  return null
}

function phAnswer(q) {
  var ph = parsePh(q)
  var c = parseConcH(q)
  if (ph === null && c === null) return null
  if (ph === null) ph = -Math.log10(c)
  if (c === null) c = Math.pow(10, -ph)
  var cOH = Math.pow(10, -14) / c
  var nature = ph < 7 ? '酸性' : (ph > 7 ? '碱性' : '中性')
  var phShow = ph === Math.round(ph) ? String(Math.round(ph)) : ph.toFixed(1)
  var lines = []
  lines.push('c(H+) = ' + sciFormat(c) + ' mol/L，c(OH-) = ' + sciFormat(cOH) + ' mol/L（25℃，Kw = 1×10⁻¹⁴）')
  lines.push('pH = ' + phShow + '，溶液呈' + nature)
  return lines.join('\n')
}

/* ---------------- 物质的量互算（v1.19.7）：n ↔ m ↔ V ↔ N ---------------- */

var NA_TXT = '6.02×10²³'
var NA_VAL = 6.02e23
var Vm_TXT = '22.4 L/mol'

function toSupStr(s) {
  var out = ''
  for (var i = 0; i < s.length; i++) out += SUPD[s.charAt(i)] || s.charAt(i)
  return out
}

// 输出口径：6 位有效数字四舍五入；≥1e5 或 <1e-3 用上标科学计数法
function fmtNum(v) {
  if (!isFinite(v) || v === 0) return null
  var r = Number(v.toPrecision(6))
  var abs = Math.abs(r)
  if (abs >= 1e5 || abs < 1e-3) {
    var e = Math.floor(Math.log(abs) / Math.LN10)
    var mval = Number((r / Math.pow(10, e)).toPrecision(4))
    return String(mval) + '×10' + toSupStr(String(e))
  }
  return String(r)
}

function parseMassG(q) {
  var m = /([0-9]+(?:\.[0-9]+)?)\s*(?:g|克)(?![A-Za-z])/.exec(q)
  return m ? parseFloat(m[1]) : null
}
function parseMolN(q) {
  var m = /([0-9]+(?:\.[0-9]+)?)\s*(?:mol|摩尔)(?![A-Za-z/])/.exec(q)
  return m ? parseFloat(m[1]) : null
}
function parseVolL(q) {
  var m = /([0-9]+(?:\.[0-9]+)?)\s*(?:mL|毫升)(?![A-Za-z])/.exec(q)
  if (m) return { v: parseFloat(m[1]) / 1000, src: m[1] + ' mL' }
  m = /([0-9]+(?:\.[0-9]+)?)\s*(?:L|升)(?![A-Za-z/])/.exec(q)
  if (m) return { v: parseFloat(m[1]), src: m[1] + ' L' }
  return null
}
function parseConcC(q) {
  var m = /([0-9]+(?:\.[0-9]+)?)\s*mol\s*\/\s*[Ll]/.exec(q)
  return m ? parseFloat(m[1]) : null
}
var PEXP = { '²²': 22, '²³': 23, '²⁴': 24 }
function parseParticleN(q) {
  var m = /([0-9]+(?:\.[0-9]+)?)\s*[×x*]\s*10\s*(?:\^)?\s*(²²|²³|²⁴|2[2-4])/.exec(q)
  if (!m) return null
  var exp = PEXP[m[2]] !== undefined ? PEXP[m[2]] : parseInt(m[2], 10)
  return parseFloat(m[1]) * Math.pow(10, exp)
}

function quantityAnswer(q) {
  // 离子/原子层面的粒子数问题（「Na⁺ 数」「氧原子数」）不是分子层面的互算，
  // 答错方向比不算更糟 → 交模型。上标电荷（⁺/⁻/²⁺）与「X+」同判。
  if (/离子|质子|中子|电子|原子|[⁺⁻]|[A-Za-z][+\-]/.test(q)) return null

  // 多物质（如「1mol 甲烷燃烧生成多少 mol 水」）是化学计量数问题，超出互算范围
  var fm = findFormulaToken(q)
  var named = findNamed(q)
  var formulas = {}
  if (fm) formulas[fm] = 1
  if (named) formulas[named.formula] = 1
  var cnt = 0
  for (var k in formulas) cnt++
  if (cnt > 1) return null

  var formula = null
  var label = ''
  if (fm && (!named || fm.length >= named.formula.length)) {
    formula = fm
    label = named && named.formula === fm ? named.name + '（' + fm + '）' : fm
  } else if (named) {
    formula = named.formula
    label = named.name + '（' + named.formula + '）'
  }
  var M = formula ? formulaMass(formula) : null

  var mG = parseMassG(q)
  var nMol = parseMolN(q)
  var vol = parseVolL(q)
  var conc = parseConcC(q)
  var partN = parseParticleN(q)
  var hasQty = mG !== null || nMol !== null || vol !== null || conc !== null || partN !== null

  if (!hasQty) {
    // 常数直答：'阿伏加德罗常数是多少'
    if (/阿伏加德罗|阿佛加德罗/.test(q)) {
      return '阿伏加德罗常数：NA = ' + NA_TXT + ' /mol，即 1 mol 任何粒子所含的粒子数'
    }
    return null
  }
  if (!M) return null

  // 先求 n，再按题意给出目标量
  var n = null
  var lines = [label + '，M = ' + M.mass + ' g/mol']
  if (nMol !== null) {
    n = nMol
    lines.push('已知 n = ' + fmtNum(n) + ' mol')
  } else if (mG !== null) {
    n = mG / M.mass
    lines.push('n = m/M = ' + fmtNum(mG) + ' g ÷ ' + M.mass + ' g/mol = ' + fmtNum(n) + ' mol')
  } else if (vol !== null && conc !== null) {
    n = conc * vol.v
    lines.push('n = c×V = ' + fmtNum(conc) + ' mol/L × ' + fmtNum(vol.v) + ' L = ' + fmtNum(n) + ' mol')
  } else if (vol !== null) {
    n = vol.v / 22.4
    lines.push('n = V/Vm = ' + fmtNum(vol.v) + ' L ÷ 22.4 L/mol = ' + fmtNum(n) + ' mol（标准状况）')
  } else if (partN !== null) {
    n = partN / NA_VAL
    lines.push('n = N/NA = ' + fmtNum(partN) + ' ÷ ' + NA_TXT + ' = ' + fmtNum(n) + ' mol')
  }
  if (n === null) return null

  var wantM = /质量|多少克|几克/.test(q)
  var wantV = /体积|多少升|多少毫升|几升/.test(q)
  var wantN = /多少个|几个|数目|个数|粒子数|分子数/.test(q)
  if (wantM) {
    lines.push('m = n×M = ' + fmtNum(n) + ' mol × ' + M.mass + ' g/mol = ' + fmtNum(n * M.mass) + ' g')
  } else if (wantV) {
    lines.push('V = n×Vm = ' + fmtNum(n) + ' mol × 22.4 L/mol = ' + fmtNum(n * 22.4) + ' L（标准状况）')
  } else if (wantN) {
    lines.push('N = n×NA = ' + fmtNum(n) + ' mol × ' + NA_TXT + ' /mol = ' + fmtNum(n * NA_VAL) + ' 个')
  }
  return lines.join('\n')
}

/* ---------------- 入口 ---------------- */

export function chemCalcFromQuestion(q) {
  var s = String(q || '')
  if (!s || s.length > 80) return null
  // 同位素语境守卫：'碳-14 的质子数/中子数' 里的「质子数」会命中元素卡片，
  // 但元素卡片答的是普通碳（相对原子质量 12.011），不是碳-14——给了错答案。
  // 具体核素标记（碳-14/铀-235/14C/¹⁴C）或明确「同位素」一律交模型，
  // 别用元素卡片截胡。注意语境门控：'3C 产品/4K 电视' 不含元素名与同位素词，不误伤。
  var isotopeMark = /[一-龥]+-[0-9]+|[0-9]{2,3}[A-Z][a-z]?|[¹²³⁴⁵⁶⁷⁸⁹⁰]+[A-Z][a-z]?/.test(s)
  if (isotopeMark && (/同位素|质子数|中子数|质量数|核素|衰变|半衰期|核反应/.test(s) || findElement(s))) return null
  if (/摩尔质量|相对分子质量|相对分子量|分子量|相对原子质量/.test(s)) {
    var a = molarAnswer(s)
    if (a) return a
  }
  if (/原子序数|质子数|核电荷数|周期表|第[一二三四五六七八九十0-9]+\s*周期|第[一二三四五六七八九十0-9]+\s*族|相对原子质量/.test(s)) {
    var b = elementAnswer(s)
    if (b) return b
  }
  if (/核外电子排布|电子层排布|结构示意图|排布示意图/.test(s)) {
    var e = electronAnswer(s)
    if (e) return e
  }
  if (/[pP][Hh]\s*[=为是:：]|氢离子浓度|c\s*\(\s*[Hh]\s*\+?\s*\)\s*[=为是:：]/.test(s)) {
    var p = phAnswer(s)
    if (p) return p
  }
  // 物质的量互算放最后：'摩尔质量' 类先走 molarAnswer，避免「水的摩尔质量」
  // 被「质量」触发词截胡。守卫（离子/多物质/无物质）在 quantityAnswer 内部。
  if (/物质的量|摩尔数|气体摩尔体积|阿伏加德罗|阿佛加德罗|粒子数|分子数|质量|体积|多少克|多少升|多少毫升|多少摩尔|几摩尔|多少个/.test(s)) {
    var q2 = quantityAnswer(s)
    if (q2) return q2
  }
  return null
}
