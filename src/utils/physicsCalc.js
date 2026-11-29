/* 物理计算本地直答（v1.19.11）
 *
 * 与 chemCalc.js / balance.js 同一模式：问题命中触发词且量可解析时本地计算，
 * 不请求模型——单步物理公式是确定性算术，模型偶尔算错。
 * 覆盖初中物理高频：速度 v=s/t、密度 ρ=m/V、压强 p=F/S 与 p=ρgh、
 * 浮力（阿基米德原理 + 称重法）、欧姆定律 I=U/R、电功率 P=UI、
 * 电功 W=UIt/Pt/Gs、电热 Q=I²Rt、热量 Q=cmΔt、热值 Q=mq。
 *
 * 边界（宁不算不算错）：
 * - 多步综合题（串联并联、两个过程）不答
 * - 同类量出现两个不同值（「每只脚 150cm²」需自行求和的表述）不答
 * - 温度只有「升高到」没有初温不答
 * - 化学问题（摩尔/mol/方程式）让位 chemCalc，入口直接拒绝
 * - 问什么看句尾问句：题干早处出现的量词不当作所求
 *
 * 解析口径：上标归一（m³→m^3、10⁻⁵→10^-5）后按「数+单位」扫描，
 * 全部换算 SI 参与计算；g 与 cm³ 一类教材口径在代入时保持原单位。
 */

/* ---------------- 基础工具 ---------------- */

var NUM = '(\\d+(?:\\.\\d+)?(?:\\s*[×x*]\\s*10\\s*\\^?\\s*-?\\d+)?)'

function parseNum(t) {
  var m = /^(\d+(?:\.\d+)?)(?:[×x*]10\^?(-?\d+))?$/.exec(String(t).replace(/\s+/g, ''))
  if (!m) return null
  var v = parseFloat(m[1])
  if (m[2] !== undefined) v *= Math.pow(10, parseInt(m[2], 10))
  return v
}

// 上标归一：连续上标段（⁰-⁹⁻）→ '^ascii'（m³→m^3、10⁻⁵→10^-5）
var SUPMAP = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-' }
function normSup(s) {
  return s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, function (run) {
    var out = ''
    for (var i = 0; i < run.length; i++) out += SUPMAP[run.charAt(i)] || run.charAt(i)
    return '^' + out
  })
}

// 展示还原：m^3 → m³（答案层用上标字符）
function pretty(u) {
  return String(u).replace(/\^2/g, '²').replace(/\^3/g, '³')
}

var SUPD = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻' }
function supNum(n) {
  var s = String(n)
  var out = ''
  for (var i = 0; i < s.length; i++) out += SUPD[s.charAt(i)] || s.charAt(i)
  return out
}

// 输出口径同 chemCalc：6 位有效数字；≥1e5 或 <1e-3 用上标科学计数法
function fmtNum(v) {
  if (!isFinite(v) || v === 0) return null
  var r = Number(v.toPrecision(6))
  var abs = Math.abs(r)
  if (abs >= 1e5 || abs < 1e-3) {
    var e = Math.floor(Math.log(abs) / Math.LN10)
    var mv = Number((r / Math.pow(10, e)).toPrecision(4))
    return String(mv) + '×10' + supNum(String(e))
  }
  return String(r)
}

/* ---------------- 单位表 ---------------- */

var U = {
  length: { 'mm': 1e-3, '毫米': 1e-3, 'cm': 1e-2, '厘米': 1e-2, 'dm': 0.1, '分米': 0.1, 'm': 1, '米': 1, 'km': 1e3, '千米': 1e3, '公里': 1e3 },
  time: { 'h': 3600, '小时': 3600, 'min': 60, '分钟': 60, 's': 1, '秒': 1 },
  speed: { 'm/s': 1, '米/秒': 1, 'km/h': 1 / 3.6, '千米/小时': 1 / 3.6, '千米/时': 1 / 3.6, '公里/小时': 1 / 3.6, 'km/s': 1e3, '千米/秒': 1e3 },
  mass: { 'mg': 1e-6, '毫克': 1e-6, 'g': 1e-3, '克': 1e-3, 'kg': 1, '千克': 1, 't': 1e3, '吨': 1e3 },
  vol: { 'mL': 1e-6, '毫升': 1e-6, 'L': 1e-3, '升': 1e-3, 'cm^3': 1e-6, '立方厘米': 1e-6, 'm^3': 1, '立方米': 1 },
  density: { 'g/cm^3': 1e3, '克/立方厘米': 1e3, 'kg/m^3': 1, '千克/立方米': 1, 'g/mL': 1e3, '克/毫升': 1e3 },
  area: { 'mm^2': 1e-6, '平方毫米': 1e-6, 'cm^2': 1e-4, '平方厘米': 1e-4, 'dm^2': 1e-2, '平方分米': 1e-2, 'm^2': 1, '平方米': 1 },
  force: { 'N': 1, '牛': 1, '牛顿': 1 },
  press: { 'Pa': 1, '帕': 1, 'kPa': 1e3, '千帕': 1e3, 'MPa': 1e6, '兆帕': 1e6 },
  current: { 'mA': 1e-3, '毫安': 1e-3, 'A': 1, '安': 1, '安培': 1 },
  volt: { 'mV': 1e-3, '毫伏': 1e-3, 'V': 1, '伏': 1, '伏特': 1, 'kV': 1e3, '千伏': 1e3 },
  res: { 'Ω': 1, '欧': 1, '欧姆': 1, 'kΩ': 1e3, '千欧': 1e3, 'MΩ': 1e6, '兆欧': 1e6 },
  power: { 'mW': 1e-3, '毫瓦': 1e-3, 'W': 1, '瓦': 1, 'kW': 1e3, '千瓦': 1e3 },
  energy: { 'J': 1, '焦': 1, 'kJ': 1e3, '千焦': 1e3, 'kW·h': 3.6e6, 'kWh': 3.6e6, '千瓦时': 3.6e6, '千瓦·时': 3.6e6 }
}

function unitAlt(t) {
  var keys = []
  for (var k in t) keys.push(k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  keys.sort(function (a, b) { return b.length - a.length })
  return keys.join('|')
}

function qtyRe(t) {
  // 后向断言排除字母、斜杠（m/s、km/h 的前缀）与 ^（m^2、cm^3 的前缀）
  return new RegExp(NUM + '\\s*(' + unitAlt(t) + ')(?![A-Za-z/^])', 'g')
}

// 力的单位排除 N/kg（g 的取值单位）
var FORCE_RE = new RegExp(NUM + '\\s*(' + unitAlt(U.force) + ')(?![A-Za-z/^])', 'g')
// 时间单位带「分(?!之)」防「3分之2」误读
var TIME_RE = new RegExp(NUM + '\\s*(h|min|小时|分钟|分(?!之)|s|秒)(?![A-Za-z/^])', 'g')

/* ---------------- 量扫描与归类 ---------------- */

// classify(m, s) → 覆盖默认类别名；返回 null 跳过该匹配
function scanQty(s, re, table, clsName, classify) {
  var found = []
  var m
  re.lastIndex = 0
  while ((m = re.exec(s)) !== null) {
    var val = parseNum(m[1])
    if (val === null || !isFinite(val) || val <= 0) continue
    var cls = classify ? classify(m, s) : clsName
    if (!cls) continue
    found.push({
      cls: cls,
      si: val * table[m[2]],
      raw: m[1].replace(/\s+/g, ''),
      unit: m[2],
      idx: m.index
    })
  }
  return found
}

// 同类量合并：出现两个不同值 → 整类置 null（毒化），宁不算不算错
function collect(found) {
  var K = {}
  var groups = {}
  for (var i = 0; i < found.length; i++) {
    var f = found[i]
    if (!groups[f.cls]) groups[f.cls] = []
    groups[f.cls].push(f)
  }
  for (var cls in groups) {
    var arr = groups[cls]
    var same = true
    for (var j = 1; j < arr.length; j++) {
      if (Math.abs(arr[j].si - arr[0].si) > 1e-9 * Math.max(1, Math.abs(arr[0].si))) { same = false; break }
    }
    K[cls] = same ? arr[0] : null
  }
  return K
}

function ctx(s, idx, n) {
  return s.slice(Math.max(0, idx - n), idx)
}

/* ---------------- 常量与物质密度表 ---------------- */

// 教材常用物质密度（kg/m³）：密度/质量/体积题里 ρ 未给时按物质名取
var RHO_TB = [
  ['海水', 1030], ['水银', 13600], ['汞', 13600], ['玻璃', 2500],
  ['煤油', 800], ['酒精', 800], ['铝', 2700], ['铁', 7900], ['钢', 7900],
  ['铜', 8900], ['铅', 11300], ['银', 10500], ['金', 19300],
  ['冰', 900], ['水', 1000]
]

function findRho(s) {
  var best = null
  for (var i = 0; i < RHO_TB.length; i++) {
    var e = RHO_TB[i]
    if (s.indexOf(e[0]) >= 0 && (!best || e[0].length > best[0].length)) best = e
  }
  return best   // [名, kg/m³] 或 null
}

function parseG(s) {
  var m = /g\s*(?:取|为|=)\s*(\d+(?:\.\d+)?)/.exec(s)
  return m ? parseFloat(m[1]) : 9.8
}

function parseDt(s) {
  var m = /从\s*(-?\d+(?:\.\d+)?)\s*℃\s*[^0-9℃]{0,6}?到\s*(-?\d+(?:\.\d+)?)\s*℃/.exec(s)
  if (m) return Math.abs(parseFloat(m[2]) - parseFloat(m[1]))
  m = /(?:升高|上升)(?:了)?\s*(-?\d+(?:\.\d+)?)\s*℃/.exec(s)
  if (m) return parseFloat(m[1])
  m = /(?:降低|下降)(?:了)?\s*(-?\d+(?:\.\d+)?)\s*℃/.exec(s)
  if (m) return parseFloat(m[1])
  return null
}

var C_RE = new RegExp(NUM + '\\s*J\\s*/\\s*\\(\\s*kg\\s*[·\\.]?\\s*(?:℃|°C)\\s*\\)', 'g')
var QV_RE = new RegExp(NUM + '\\s*(kJ|千焦|J|焦)\\s*/\\s*(kg|千克|g|克)', 'g')

/* ---------------- 展示辅助 ---------------- */

var SI_NAME = { s: 'm', h: 'm', t: 's', v: 'm/s', m: 'kg', V: 'm³', Vdis: 'm³', rho: 'kg/m³', rhoL: 'kg/m³', p: 'Pa', F: 'N', G: 'N', Fpull: 'N', S: 'm²', I: 'A', U: 'V', R: 'Ω', P: 'W', W: 'J', Q: 'J', c: 'J/(kg·℃)', qv: 'J/kg' }

// 「s = 30 km = 30000 m」；原单位即 SI 基位时不重复
function kn(label, f) {
  var raw = f.raw + ' ' + pretty(f.unit)
  var siName = SI_NAME[label] || ''
  if (pretty(f.unit) === siName) return label + ' = ' + raw
  return label + ' = ' + raw + ' = ' + fmtNum(f.si) + ' ' + siName
}

function knownLine(items) {
  return '已知：' + items.join('，')
}

function friendlyTime(sec) {
  if (sec >= 3600 && Math.abs(sec / 3600 - Math.round(sec / 3600)) < 0.05) return Math.round(sec / 3600 * 10) / 10 + ' h'
  if (sec >= 60 && Math.abs(sec / 60 - Math.round(sec / 60)) < 0.05) return Math.round(sec / 60 * 10) / 10 + ' min'
  return null
}

/* ---------------- 所求判定：取句尾问句 ---------------- */

// 「电阻为22Ω，电流0.5A，电压是多少」——「电流」是已知，问的是电压。
// 取最后一个子句；子句里没有任何所求关键词时退回全句。
function wantText(s) {
  var parts = s.split(/[，。？?!,，、；;]/)
  var tail = parts.length ? parts[parts.length - 1] : s
  var hasKw = /速度|时间|路程|密度|质量|体积|压强|压力|电流|电压|电阻|功率|热量|浮力|重力|功|多少牛|多少焦|多少瓦|多少安|多少伏|多少欧|多少帕|多远|多久|多重|多快/.test(tail)
  return hasKw ? tail : s
}

/* ---------------- 解析全部量 ---------------- */

function parseAll(s) {
  var found = []
  found = found.concat(scanQty(s, qtyRe(U.speed), U.speed, 'v'))
  found = found.concat(scanQty(s, TIME_RE, U.time, 't'))
  found = found.concat(scanQty(s, qtyRe(U.density), U.density, 'rho', function (m, str) {
    return /液|水|酒精|盐水|汞|煤油|油/.test(ctx(str, m.index, 10)) ? 'rhoL' : 'rho'
  }))
  found = found.concat(scanQty(s, qtyRe(U.mass), U.mass, 'm'))
  found = found.concat(scanQty(s, qtyRe(U.vol), U.vol, 'V', function (m, str) {
    return /排开|排/.test(ctx(str, m.index, 6)) ? 'Vdis' : 'V'
  }))
  found = found.concat(scanQty(s, qtyRe(U.area), U.area, 'S'))
  found = found.concat(scanQty(s, qtyRe(U.press), U.press, 'p'))
  found = found.concat(scanQty(s, FORCE_RE, U.force, 'F', function (m, str) {
    var c = ctx(str, m.index, 8)
    if (/拉|示数|读数|弹簧测力计/.test(c)) return 'Fpull'
    if (/重/.test(c)) return 'G'
    return 'F'
  }))
  found = found.concat(scanQty(s, qtyRe(U.current), U.current, 'I'))
  found = found.concat(scanQty(s, qtyRe(U.volt), U.volt, 'U'))
  found = found.concat(scanQty(s, qtyRe(U.res), U.res, 'R'))
  found = found.concat(scanQty(s, qtyRe(U.power), U.power, 'P'))
  found = found.concat(scanQty(s, qtyRe(U.energy), U.energy, 'W'))
  // 长度最后扫（单位后向断言已挡 m/s、km/h 的误读），按上下文归「深 h / 路 s」
  found = found.concat(scanQty(s, qtyRe(U.length), U.length, 's', function (m, str) {
    return /深|液面|水下|液体/.test(ctx(str, m.index, 6)) ? 'h' : 's'
  }))
  // 比热容与热值单独解析（复合单位）
  var cm = C_RE.exec(s)
  if (cm) {
    var cv = parseNum(cm[1])
    if (cv !== null) found.push({ cls: 'c', si: cv, raw: cm[1].replace(/\s+/g, ''), unit: 'J/(kg·℃)', idx: cm.index })
  }
  var qm = QV_RE.exec(s)
  if (qm) {
    var qv = parseNum(qm[1])
    if (qv !== null) {
      var gas = qm[3] === 'g' || qm[3] === '克'
      var qf = (qm[2] === 'kJ' || qm[2] === '千焦') ? (gas ? 1e6 : 1e3) : (gas ? 1e3 : 1)
      found.push({ cls: 'qv', si: qv * qf, raw: qm[1].replace(/\s+/g, ''), unit: qm[2] + '/' + qm[3], idx: qm.index })
    }
  }
  return collect(found)
}

/* ---------------- 分支求解 ---------------- */

function speedBranch(K, s, wt) {
  var wantV = /速度|多快|车速/.test(wt)
  var wantT = /时间|多久|多长时间|多少小时|多少秒|多少分钟|几分钟/.test(wt)
  var wantS = /路程|多远|行驶|多少千米|多少米|走多少/.test(wt)
  var v = K.v, t = K.t, d = K.s
  if ((d !== null && d !== undefined) && (t !== null && t !== undefined) && (wantV || (!wantT && !wantS))) {
    var vv = d.si / t.si
    var lines = [knownLine([kn('s', d), kn('t', t)])]
    lines.push('v = s/t = ' + fmtNum(d.si) + ' m ÷ ' + fmtNum(t.si) + ' s = ' + fmtNum(vv) + ' m/s（' + fmtNum(vv * 3.6) + ' km/h）')
    return lines.join('\n')
  }
  if ((v !== null && v !== undefined) && (d !== null && d !== undefined) && (wantT || (!wantS && !wantV))) {
    var tt = d.si / v.si
    var l2 = [knownLine([kn('s', d), kn('v', v)])]
    var ft = friendlyTime(tt)
    l2.push('t = s/v = ' + fmtNum(d.si) + ' m ÷ ' + fmtNum(v.si) + ' m/s = ' + fmtNum(tt) + ' s' + (ft ? '（' + ft + '）' : ''))
    return l2.join('\n')
  }
  if ((v !== null && v !== undefined) && (t !== null && t !== undefined) && wantS) {
    var ss = v.si * t.si
    var l3 = [knownLine([kn('v', v), kn('t', t)])]
    var km = ss >= 1000 ? '（' + fmtNum(ss / 1000) + ' km）' : ''
    l3.push('s = v×t = ' + fmtNum(v.si) + ' m/s × ' + fmtNum(t.si) + ' s = ' + fmtNum(ss) + ' m' + km)
    return l3.join('\n')
  }
  return null
}

// 密度/质量/体积：ρ 未给时按物质密度表补（铝 2.7、铁 7.9…）
function densityBranch(K, s, wt) {
  var rho = K.rho !== undefined && K.rho !== null ? K.rho : null
  var rhoName = null
  if (rho === null) {
    var tb = findRho(s)
    if (tb) { rhoName = tb[0]; rho = { si: tb[1], raw: fmtNum(tb[1]), unit: 'kg/m^3' } }
  }
  var m = K.m, V = K.V
  var useG = m && m.unit.indexOf('g') >= 0 && V && (V.unit === 'cm^3' || V.unit === 'mL' || V.unit === '毫升')
  // ρ = m/V
  if (/密度/.test(wt) && m && V) {
    var lines = [knownLine([kn('m', m), kn('V', V)])]
    if (useG) {
      var rg = m.si / V.si / 1000   // kg÷m³ → ×1e6 g/cm³ 口径
      lines.push('ρ = m/V = ' + m.raw + ' ' + pretty(m.unit) + ' ÷ ' + V.raw + ' ' + pretty(V.unit) + ' = ' + fmtNum(rg) + ' g/cm³（' + fmtNum(rg * 1000) + ' kg/m³）')
    } else {
      var rs = m.si / V.si
      lines.push('ρ = m/V = ' + fmtNum(m.si) + ' kg ÷ ' + fmtNum(V.si) + ' m³ = ' + fmtNum(rs) + ' kg/m³（' + fmtNum(rs / 1000) + ' g/cm³）')
    }
    return lines.join('\n')
  }
  // m = ρV
  if (/质量|多少克|多少千克|多重/.test(wt) && V && rho) {
    var l2 = []
    if (rhoName) l2.push(rhoName + '的密度取 ' + fmtNum(rho.si) + ' kg/m³')
    l2.push(knownLine([kn('V', V)]))
    var useGV = V && (V.unit === 'cm^3' || V.unit === 'mL' || V.unit === '毫升')
    if (useGV && rhoName) {
      var mg2 = (rho.si / 1000) * (V.si * 1e6)   // g/cm³ × cm³ → g
      l2.push('m = ρV = ' + fmtNum(rho.si / 1000) + ' g/cm³ × ' + V.raw + ' ' + pretty(V.unit) + ' = ' + fmtNum(mg2) + ' g')
    } else {
      var ms = rho.si * V.si
      l2.push('m = ρV = ' + fmtNum(rho.si) + ' kg/m³ × ' + fmtNum(V.si) + ' m³ = ' + fmtNum(ms) + ' kg')
    }
    return l2.join('\n')
  }
  // V = m/ρ
  if (/体积|多少升|多少毫升|多少立方米/.test(wt) && m && rho) {
    var l3 = []
    if (rhoName) l3.push(rhoName + '的密度取 ' + fmtNum(rho.si) + ' kg/m³')
    l3.push(knownLine([kn('m', m)]))
    if (m.unit.indexOf('g') >= 0 && rhoName) {
      var vg = (m.si * 1000) / (rho.si / 1000)   // g ÷ (g/cm³) → cm³
      l3.push('V = m/ρ = ' + m.raw + ' ' + pretty(m.unit) + ' ÷ ' + fmtNum(rho.si / 1000) + ' g/cm³ = ' + fmtNum(vg) + ' cm³')
    } else {
      var vs = m.si / rho.si
      l3.push('V = m/ρ = ' + fmtNum(m.si) + ' kg ÷ ' + fmtNum(rho.si) + ' kg/m³ = ' + fmtNum(vs) + ' m³')
    }
    return l3.join('\n')
  }
  return null
}

function pressureBranch(K, s, wt, gVal) {
  var F = K.F, G = K.G, S = K.S, m = K.m, p = K.p, rhoL = K.rhoL, h = K.h
  if (/压强|多少帕/.test(wt)) {
    if (F && S) {
      var ps = F.si / S.si
      var lines = [knownLine([kn('F', F), kn('S', S)])]
      lines.push('p = F/S = ' + fmtNum(F.si) + ' N ÷ ' + fmtNum(S.si) + ' m² = ' + fmtNum(ps) + ' Pa' + (ps >= 1000 ? '（' + fmtNum(ps / 1000) + ' kPa）' : ''))
      return lines.join('\n')
    }
    if (!F && G && S) {
      var ps2 = G.si / S.si
      var l2 = [knownLine([kn('G', G), kn('S', S)])]
      l2.push('p = F/S = G/S = ' + fmtNum(G.si) + ' N ÷ ' + fmtNum(S.si) + ' m² = ' + fmtNum(ps2) + ' Pa' + (ps2 >= 1000 ? '（' + fmtNum(ps2 / 1000) + ' kPa）' : ''))
      return l2.join('\n')
    }
    if (!F && !G && m && S) {
      var W = m.si * gVal
      var ps3 = W / S.si
      var l3 = [knownLine([kn('m', m), kn('S', S)])]
      l3.push('F = G = mg = ' + fmtNum(m.si) + ' kg × ' + gVal + ' N/kg = ' + fmtNum(W) + ' N')
      l3.push('p = F/S = ' + fmtNum(W) + ' N ÷ ' + fmtNum(S.si) + ' m² = ' + fmtNum(ps3) + ' Pa' + (ps3 >= 1000 ? '（' + fmtNum(ps3 / 1000) + ' kPa）' : ''))
      return l3.join('\n')
    }
    if (!F && !G && !m && (rhoL || /水/.test(s)) && h) {
      var rl = rhoL ? rhoL.si : 1000
      var ps4 = rl * gVal * h.si
      var l4 = [knownLine([kn('h', h)])]
      l4.push('p = ρgh = ' + fmtNum(rl) + ' kg/m³ × ' + gVal + ' N/kg × ' + fmtNum(h.si) + ' m = ' + fmtNum(ps4) + ' Pa')
      return l4.join('\n')
    }
    return null
  }
  // 压力：p 与 S 已知
  if (/压力|多少牛/.test(wt) && p && S) {
    var Fs = p.si * S.si
    var l5 = [knownLine([kn('p', p), kn('S', S)])]
    l5.push('F = pS = ' + fmtNum(p.si) + ' Pa × ' + fmtNum(S.si) + ' m² = ' + fmtNum(Fs) + ' N')
    return l5.join('\n')
  }
  return null
}

function buoyBranch(K, s, wt, gVal) {
  if (!/浮力|漂浮|悬浮|浸没|排开/.test(s)) return null
  var G = K.G, Fpull = K.Fpull, rhoL = K.rhoL, Vdis = K.Vdis, V = K.V
  if (G && Fpull) {
    var fb = G.si - Fpull.si
    var lines = [knownLine([kn('G', G), kn('Fpull', Fpull)])]
    lines.push('F浮 = G − F拉 = ' + fmtNum(G.si) + ' N − ' + fmtNum(Fpull.si) + ' N = ' + fmtNum(fb) + ' N（称重法）')
    return lines.join('\n')
  }
  if ((rhoL || /水/.test(s)) && (Vdis || (V && /浸没|没入/.test(s)))) {
    var rl = rhoL ? rhoL.si : 1000
    var vv = Vdis ? Vdis.si : V.si
    var raw = Vdis ? Vdis.raw + ' ' + pretty(Vdis.unit) : V.raw + ' ' + pretty(V.unit)
    var fb2 = rl * gVal * vv
    var l2 = [knownLine(['V排 = ' + raw])]
    l2.push('F浮 = ρgV排 = ' + fmtNum(rl) + ' kg/m³ × ' + gVal + ' N/kg × ' + fmtNum(vv) + ' m³ = ' + fmtNum(fb2) + ' N（阿基米德原理）')
    return l2.join('\n')
  }
  return null
}

function ohmBranch(K, s, wt) {
  var I = K.I, Uv = K.U, R = K.R, P = K.P
  if (/电流|多少安/.test(wt)) {
    if (Uv && R) {
      var ii = Uv.si / R.si
      var lines = [knownLine([kn('U', Uv), kn('R', R)])]
      lines.push('I = U/R = ' + fmtNum(Uv.si) + ' V ÷ ' + fmtNum(R.si) + ' Ω = ' + fmtNum(ii) + ' A')
      return lines.join('\n')
    }
    if (P && Uv) {
      var i2 = P.si / Uv.si
      var l2 = [knownLine([kn('P', P), kn('U', Uv)])]
      l2.push('I = P/U = ' + fmtNum(P.si) + ' W ÷ ' + fmtNum(Uv.si) + ' V = ' + fmtNum(i2) + ' A')
      return l2.join('\n')
    }
    return null
  }
  if (/电压|多少伏/.test(wt)) {
    if (I && R) {
      var uu = I.si * R.si
      var l3 = [knownLine([kn('I', I), kn('R', R)])]
      l3.push('U = IR = ' + fmtNum(I.si) + ' A × ' + fmtNum(R.si) + ' Ω = ' + fmtNum(uu) + ' V')
      return l3.join('\n')
    }
    if (P && I) {
      var u2 = P.si / I.si
      var l4 = [knownLine([kn('P', P), kn('I', I)])]
      l4.push('U = P/I = ' + fmtNum(P.si) + ' W ÷ ' + fmtNum(I.si) + ' A = ' + fmtNum(u2) + ' V')
      return l4.join('\n')
    }
    return null
  }
  if (/电阻|多少欧/.test(wt)) {
    if (Uv && I) {
      var rr = Uv.si / I.si
      var l5 = [knownLine([kn('U', Uv), kn('I', I)])]
      l5.push('R = U/I = ' + fmtNum(Uv.si) + ' V ÷ ' + fmtNum(I.si) + ' A = ' + fmtNum(rr) + ' Ω')
      return l5.join('\n')
    }
    return null
  }
  return null
}

function powerBranch(K, s, wt) {
  if (!/功率|多少瓦|多少千瓦/.test(wt)) return null
  var Uv = K.U, I = K.I, W = K.W, t = K.t, F = K.F, v = K.v
  if (Uv && I) {
    var pp = Uv.si * I.si
    var lines = [knownLine([kn('U', Uv), kn('I', I)])]
    lines.push('P = UI = ' + fmtNum(Uv.si) + ' V × ' + fmtNum(I.si) + ' A = ' + fmtNum(pp) + ' W')
    return lines.join('\n')
  }
  if (W && t) {
    var pw = W.si / t.si
    var l2 = [knownLine([kn('W', W), kn('t', t)])]
    l2.push('P = W/t = ' + fmtNum(W.si) + ' J ÷ ' + fmtNum(t.si) + ' s = ' + fmtNum(pw) + ' W')
    return l2.join('\n')
  }
  if (F && v) {
    var pf = F.si * v.si
    var l3 = [knownLine([kn('F', F), kn('v', v)])]
    l3.push('P = Fv = ' + fmtNum(F.si) + ' N × ' + fmtNum(v.si) + ' m/s = ' + fmtNum(pf) + ' W')
    return l3.join('\n')
  }
  return null
}

function wantWork(s) {
  return /做.{0,2}功|电功|多少焦|多少千焦/.test(s) && !/热量|吸收|放出/.test(s)
}

function heatBranch(K, s, wt, gVal) {
  if (!/热量|吸收|放出|产生多少/.test(wt)) return null
  var c = K.c, m = K.m, dt = parseDt(s), I = K.I, R = K.R, Uv = K.U, t = K.t, P = K.P, qv = K.qv
  if (c && m && dt !== null) {
    var q = c.si * m.si * dt
    var lines = [knownLine([kn('m', m)])]
    lines.push('Q = cmΔt = ' + fmtNum(c.si) + ' J/(kg·℃) × ' + fmtNum(m.si) + ' kg × ' + dt + ' ℃ = ' + fmtNum(q) + ' J')
    return lines.join('\n')
  }
  if (!c && m && dt !== null && /水/.test(s)) {
    var q2 = 4200 * m.si * dt
    var l2 = [knownLine([kn('m', m)])]
    l2.push('水的比热容取 c = 4.2×10³ J/(kg·℃)')
    l2.push('Q = cmΔt = 4.2×10³ J/(kg·℃) × ' + fmtNum(m.si) + ' kg × ' + dt + ' ℃ = ' + fmtNum(q2) + ' J')
    return l2.join('\n')
  }
  if (I && R && t) {
    var q3 = I.si * I.si * R.si * t.si
    var l3 = [knownLine([kn('I', I), kn('R', R), kn('t', t)])]
    l3.push('Q = I²Rt = (' + fmtNum(I.si) + ' A)² × ' + fmtNum(R.si) + ' Ω × ' + fmtNum(t.si) + ' s = ' + fmtNum(q3) + ' J')
    return l3.join('\n')
  }
  if (Uv && R && t) {
    var q4 = Uv.si * Uv.si / R.si * t.si
    var l4 = [knownLine([kn('U', Uv), kn('R', R), kn('t', t)])]
    l4.push('Q = U²t/R = (' + fmtNum(Uv.si) + ' V)² ÷ ' + fmtNum(R.si) + ' Ω × ' + fmtNum(t.si) + ' s = ' + fmtNum(q4) + ' J')
    return l4.join('\n')
  }
  if (P && t) {
    var q5 = P.si * t.si
    var l5 = [knownLine([kn('P', P), kn('t', t)])]
    l5.push('Q = Pt = ' + fmtNum(P.si) + ' W × ' + fmtNum(t.si) + ' s = ' + fmtNum(q5) + ' J')
    return l5.join('\n')
  }
  if (m && qv) {
    var q6 = m.si * qv.si
    var l6 = [knownLine([kn('m', m)])]
    l6.push('Q = mq = ' + fmtNum(m.si) + ' kg × ' + fmtNum(qv.si) + ' J/kg = ' + fmtNum(q6) + ' J')
    return l6.join('\n')
  }
  return null
}

function workBranch(K, s, wt) {
  if (!wantWork(wt)) return null
  var F = K.F, G = K.G, d = K.s, P = K.P, t = K.t, Uv = K.U, I = K.I
  if ((F || G) && d) {
    var ff = F || G
    var w = ff.si * d.si
    var lines = [knownLine([kn(F ? 'F' : 'G', ff), kn('s', d)])]
    lines.push('W = Fs = ' + fmtNum(ff.si) + ' N × ' + fmtNum(d.si) + ' m = ' + fmtNum(w) + ' J')
    return lines.join('\n')
  }
  if (P && t) {
    var w2 = P.si * t.si
    var l2 = [knownLine([kn('P', P), kn('t', t)])]
    l2.push('W = Pt = ' + fmtNum(P.si) + ' W × ' + fmtNum(t.si) + ' s = ' + fmtNum(w2) + ' J' + (w2 >= 1000 ? '（' + fmtNum(w2 / 1000) + ' kJ）' : ''))
    return l2.join('\n')
  }
  if (Uv && I && t) {
    var w3 = Uv.si * I.si * t.si
    var l3 = [knownLine([kn('U', Uv), kn('I', I), kn('t', t)])]
    l3.push('W = UIt = ' + fmtNum(Uv.si) + ' V × ' + fmtNum(I.si) + ' A × ' + fmtNum(t.si) + ' s = ' + fmtNum(w3) + ' J' + (w3 >= 1000 ? '（' + fmtNum(w3 / 1000) + ' kJ）' : ''))
    return l3.join('\n')
  }
  return null
}

function gravityBranch(K, s, wt, gVal) {
  if (!/重力|多少牛/.test(wt)) return null
  var m = K.m
  if (m) {
    var G = m.si * gVal
    var lines = [knownLine([kn('m', m)])]
    lines.push('G = mg = ' + fmtNum(m.si) + ' kg × ' + gVal + ' N/kg = ' + fmtNum(G) + ' N')
    return lines.join('\n')
  }
  return null
}

/* ---------------- 入口 ---------------- */

export function physicsCalcFromQuestion(q) {
  var s0 = String(q || '')
  if (!s0 || s0.length > 100) return null
  // 化学问题让位 chemCalc：摩尔/mol/方程式/元素类一律不碰
  if (/摩尔|mol(?![A-Za-z])|化学|方程式|配平|同位素|化合价|元素周期|相对分子|相对原子/.test(s0)) return null
  var s = normSup(s0)
  var gVal = parseG(s)
  var K = parseAll(s)
  // 「每只脚 150cm²」这类需自行求和的表述：面积不可直接用
  if (/每只|各自|分别|每个/.test(s) && K.S) K.S = null
  var any = false
  for (var k in K) {
    if (K[k]) { any = true; break }
  }
  if (!any) return null
  var wt = wantText(s)
  var a = buoyBranch(K, s, wt, gVal)
  if (a) return a
  a = speedBranch(K, s, wt)
  if (a) return a
  a = densityBranch(K, s, wt)
  if (a) return a
  a = pressureBranch(K, s, wt, gVal)
  if (a) return a
  a = ohmBranch(K, s, wt)
  if (a) return a
  a = powerBranch(K, s, wt)
  if (a) return a
  a = heatBranch(K, s, wt, gVal)
  if (a) return a
  a = workBranch(K, s, wt)
  if (a) return a
  a = gravityBranch(K, s, wt, gVal)
  if (a) return a
  return null
}
