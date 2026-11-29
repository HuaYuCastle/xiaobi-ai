/* 化学方程式配平器（v1.18.9）
 *
 * 待定系数法：物质元素统计 → 齐次线性方程组 → 分数高斯消元 → 最小正整数解。
 *
 * 物质口径：结构简式与分子式通吃——配平只需要「原子清单」，不需要结构。
 * CH₃COOH 逐元素累加 = C₂H₄O₂（乙酸）✓；Fe₃O₄、H₂O 这类纯分子式同样解析。
 * 括号递归（(CH₃)₂）、下标数字（beautify 美化后的 ₀-₉）都支持。
 *
 * 保守原则：解空间非 1 维（两个独立反应混在一行）、解含负/零、解析失败
 * 一律返回 null——宁可不算，不算错。
 */

/* 下标/ASCII 数字 → 数值，非数字返回 -1 */
function dig(c) {
  if (c >= '0' && c <= '9') return c.charCodeAt(0) - 48
  var code = c.charCodeAt(0)
  if (code >= 0x2080 && code <= 0x2089) return code - 0x2080
  return -1
}

function isUpper(c) { return c >= 'A' && c <= 'Z' }
function isLower(c) { return c >= 'a' && c <= 'z' }

/* 元素统计 + 电荷：'CH₃COOH' → {counts:{C:2,H:4,O:2}, charge:0}；
 * 'Ca²⁺' → {counts:{Ca:1}, charge:2}；括号递归；下标数字；解析失败返回 null */
export function parseCounts(s) {
  var str = String(s || '').replace(/\s/g, '')
  if (!str || str.length > 40) return null
  // 尾部上标电荷：'⁺'/'⁻' 可带 '²³⁴' 系数（Ca²⁺/CO₃²⁻/PO₄³⁻）
  var charge = 0
  var cm = /([²³⁴]?)([⁺⁻])$/.exec(str)
  if (cm) {
    var mag = cm[1] ? ({ '²': 2, '³': 3, '⁴': 4 })[cm[1]] : 1
    charge = cm[2] === '⁺' ? mag : -mag
    str = str.slice(0, cm.index)
  }
  var cnt = {}
  function seq(i, end) {
    // 解析到 end 字符（或串尾）为止，返回 [counts, next] 或 null
    var local = {}
    var n0 = 0
    while (i < str.length) {
      var c = str.charAt(i)
      if (c === end) break
      if (c === '(') {
        var r = seq(i + 1, ')')
        if (!r) return null
        // 内层返回时 i 停在 ')' 处——跳过闭括号再读计数
        var mult = 1
        var j = r[1] + 1
        var dn = 0
        var has = false
        while (j < str.length) {
          var d = dig(str.charAt(j))
          if (d < 0) break
          dn = dn * 10 + d
          has = true
          j++
        }
        if (has) mult = dn
        for (var k in r[0]) local[k] = (local[k] || 0) + r[0][k] * mult
        i = j
        continue
      }
      if (c === ')' || c === '[' || c === ']' || c === '+' || c === '=') return null
      if (!isUpper(c)) return null
      var sym = c
      if (i + 1 < str.length && isLower(str.charAt(i + 1))) {
        var two = sym + str.charAt(i + 1)
        // 两字母元素（Fe/Cl/Na/...）：第二个字母小写即认
        sym = two
        i++
      }
      i++
      var cn = 0
      var ch = false
      while (i < str.length) {
        var d2 = dig(str.charAt(i))
        if (d2 < 0) break
        cn = cn * 10 + d2
        ch = true
        i++
      }
      local[sym] = (local[sym] || 0) + (ch ? cn : 1)
      n0++
    }
    if (end && i >= str.length) return null   // 括号没闭合
    if (!n0) return null
    return [local, i]
  }
  var r0 = seq(0, '')
  if (!r0) return null
  return { counts: r0[0], charge: charge }
}

/* ---------------- 分数（[num, den]，den>0，已约分） ---------------- */
function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { var t = a % b; a = b; b = t } return a }
function fr(n, d) {
  if (!d) return null
  if (d < 0) { n = -n; d = -d }
  var g = gcd(n, d) || 1
  return [n / g, d / g]
}
function fSub(a, b) { return fr(a[0] * b[1] - b[0] * a[1], a[1] * b[1]) }
function fMul(a, b) { return fr(a[0] * b[0], a[1] * b[1]) }
function fDiv(a, b) { return fr(a[0] * b[1], a[1] * b[0]) }

/* ---------------- 方程式行解析 ----------------
 * 'CH₄ + O₂ → CO₂ + H₂O' → { left: [...], right: [...], arrow: '→' }
 * ASCII 夹条件（v1.19.2）：'CH₃CH₂OH --Cu/Δ--> CH₃CHO + H₂O' 归一化为
 * '→'，条件存入 cond，配平输出文本保留原写法 */
export function parseEquationLine(line) {
  var s = String(line || '').replace(/\s+/g, ' ').trim()
  if (!s || s.length > 120) return null
  var cond = ''
  // '-->' 与 beautify 后的 '--Cu/Δ→' 两种形态都认（fmt.fixArrow 先把 '-->' 转成 '→'）。
  // 条件必须含中文或 Δ（与 eq.js 的词表口径一致），'-- 3 -->' 这类杂讯不认，
  // 否则配平输出会带上 '→（3）' 这种莫名其妙的条件。
  var s2 = s.replace(/--\s*([^\s\-→⇌=]{1,16})\s*(?:-->|→)/g, function (whole, c) {
    if (!/[\u4e00-\u9fa5Δ]/.test(c)) return whole   // 非条件文本原样保留
    if (!cond) cond = c
    return '→'
  })
  var m = /(→|⇌|==>|-->|==)/.exec(s2)
  if (!m) return null
  var arrow = m[1] === '⇌' ? '⇌' : '→'
  var segs = s2.split(/→|⇌|==>|-->|==/)
  if (segs.length !== 2) return null   // 多段（两个独立反应）拒绝
  function subs(seg) {
    var out = []
    var toks = seg.split('+')
    for (var i = 0; i < toks.length; i++) {
      // 先剥空白/等号再剥系数：'→ 2H2O' 的 token 带前导空格，直接 ^[0-9]+
      // 剥不掉，'2H2O' 会原样进解析器导致整题失败（v1.19.5 实测踩中——
      // 学生验算自己写的带系数方程式是高频场景）
      var raw = toks[i].replace(/^[\s=]+/, '').replace(/^[0-9]+/, '').replace(/[↑↓△]+$/, '').replace(/^[（(]?[sgl]?[)）]?$/, '').trim()
      if (!raw) continue
      if (!/[A-Z]/.test(raw)) continue   // 纯条件文字（点燃/Δ）
      out.push(raw)
    }
    return out
  }
  var left = subs(segs[0])
  var right = subs(segs[1])
  if (left.length < 1 || right.length < 1) return null
  if (left.length + right.length > 8) return null   // 规模护栏
  return { left: left, right: right, arrow: arrow, cond: cond }
}

/* ---------------- 高斯消元求最小正整数解 ----------------
 * 物质 j 的系数 x_j，元素守恒：Σ_left x·cnt = Σ_right x·cnt
 * 矩阵 A[i][j] = ±cnt（右负），Ax = 0。RREF 后自由变量取 1，
 * 回代出分数解，通分取最小整数，gcd 约分。 */
function solveCoeffs(subs, counts, elements) {
  var m = elements.length
  var n = subs.left.length + subs.right.length
  var rows = []
  for (var i = 0; i < m; i++) {
    var row = []
    for (var j = 0; j < n; j++) {
      var c = counts[j][elements[i]] || 0
      row.push(fr(j < subs.left.length ? c : -c, 1))
    }
    rows.push(row)
  }
  // RREF（分数）
  var pivots = []
  var r = 0
  for (var col = 0; col < n && r < rows.length; col++) {
    var pr = -1
    for (var rr = r; rr < rows.length; rr++) {
      if (rows[rr][col][0] !== 0) { pr = rr; break }
    }
    if (pr < 0) continue
    var tmp = rows[r]; rows[r] = rows[pr]; rows[pr] = tmp
    var pv = rows[r][col]
    for (var cc = 0; cc < n; cc++) rows[r][cc] = fDiv(rows[r][cc], pv)
    for (var rr2 = 0; rr2 < rows.length; rr2++) {
      if (rr2 === r) continue
      var f = rows[rr2][col]
      if (f[0] === 0) continue
      for (var cc2 = 0; cc2 < n; cc2++) rows[rr2][cc2] = fSub(rows[rr2][cc2], fMul(f, rows[r][cc2]))
    }
    pivots.push(col)
    r++
  }
  // 自由变量：非 pivot 列。>1 个 → 解空间多维（两个独立反应混一行），拒绝
  var free = []
  for (var fc = 0; fc < n; fc++) {
    if (pivots.indexOf(fc) < 0) free.push(fc)
  }
  if (free.length !== 1) return null
  var fv = free[0]
  var sol = []
  for (var s0 = 0; s0 < n; s0++) sol.push(fr(0, 1))
  sol[fv] = fr(1, 1)
  for (var p = 0; p < pivots.length; p++) {
    sol[pivots[p]] = fMul(fr(-1, 1), rows[p][fv])
  }
  // 分数 → 最小正整数：分母 LCM 通分，分子 gcd 约分
  var lcm = 1
  for (var s1 = 0; s1 < n; s1++) {
    var d = sol[s1][1]
    lcm = lcm / gcd(lcm, d) * d
  }
  var ints = []
  var g = 0
  for (var s2 = 0; s2 < n; s2++) {
    var v = sol[s2][0] * (lcm / sol[s2][1])
    ints.push(v)
    g = gcd(g, Math.abs(v))
  }
  if (!g) g = 1
  for (var s3 = 0; s3 < n; s3++) ints[s3] = ints[s3] / g
  // 系数必须全为正整数（化学方程式的物质不能系数为 0/负）
  for (var s4 = 0; s4 < n; s4++) {
    if (!Number.isInteger(ints[s4]) || ints[s4] <= 0) return null
  }
  return ints
}

/* 验算：配平结果代回，每个元素左右相等（D9：报「配平」前先证伪自己） */
function verify(subs, counts, elements, coeffs) {
  for (var e = 0; e < elements.length; e++) {
    var L = 0
    var R = 0
    for (var j = 0; j < subs.length; j++) {
      var c = counts[j][elements[e]] || 0
      if (j < subs.left.length) L += c * coeffs[j]
      else R += c * coeffs[j]
    }
    if (L !== R) return false
  }
  return true
}

/* 主入口：'CH₄ + O₂ → CO₂ + H₂O' →
 * { ok: true, coeffs: [1,2,1,2], text: 'CH₄ + 2O₂ → CO₂ + 2H₂O', arrow: '→' }
 * 失败返回 { ok: false, reason } */
export function balanceEquation(line) {
  var eq = parseEquationLine(line)
  if (!eq) return { ok: false, reason: '未识别出方程式' }
  var subs = { left: eq.left, right: eq.right }
  var all = eq.left.concat(eq.right)
  var counts = []
  var elements = []
  var hasCharge = false
  for (var i = 0; i < all.length; i++) {
    var c = parseCounts(all[i])
    if (!c) return { ok: false, reason: '「' + all[i] + '」解析失败' }
    counts.push(c.counts)
    if (c.charge) hasCharge = true
    for (var k in c.counts) {
      if (elements.indexOf(k) < 0) elements.push(k)
    }
  }
  // 电荷守恒（v1.19.0）：任一物质带电 → 电荷作为虚拟元素 '±' 参与矩阵，
  // 与元素守恒同一套消元/验算路径
  if (hasCharge) {
    for (var j = 0; j < all.length; j++) counts[j]['±'] = parseCounts(all[j]).charge
    elements.push('±')
  }
  var coeffs = solveCoeffs(subs, counts, elements)
  if (!coeffs) return { ok: false, reason: '无法配平（解不唯一或无正整数解）' }
  if (!verify(subs, counts, elements, coeffs)) return { ok: false, reason: '配平结果验算未通过' }
  // 输出文本：系数（1 省略）+ 原物质写法，箭头保留
  var parts = []
  for (var L = 0; L < eq.left.length; L++) {
    parts.push((coeffs[L] === 1 ? '' : coeffs[L]) + eq.left[L])
  }
  var leftText = parts.join(' + ')
  var partsR = []
  for (var R = 0; R < eq.right.length; R++) {
    partsR.push((coeffs[eq.left.length + R] === 1 ? '' : coeffs[eq.left.length + R]) + eq.right[R])
  }
  var rightText = partsR.join(' + ')
  // ASCII 夹条件：输出用管线的规范格式 '→（Cu/Δ）'——后续 eq.js 会把条件
  // 排版到箭头上方；保留 '--Cu/Δ-->' 原样则会过 fixArrow 变成 '--Cu/Δ→'，
  // 双横线残留成正文。无条件时维持原箭头。
  var arrowText = eq.cond ? '→（' + eq.cond + '）' : eq.arrow
  return {
    ok: true,
    coeffs: coeffs,
    text: leftText + ' ' + arrowText + ' ' + rightText,
    arrow: eq.arrow,
    cond: eq.cond,
    left: eq.left,
    right: eq.right
  }
}

/* 对话接入：问题含「配平」时，从问题文本里找方程式行逐行尝试 */
export function balanceFromQuestion(q) {
  var t = String(q || '')
  if (t.indexOf('配平') < 0) return null
  var lines = t.split('\n')
  for (var i = 0; i < lines.length; i++) {
    var ln = lines[i]
    if (!/→|⇌|==>|-->|==/.test(ln)) continue
    var r = balanceEquation(ln)
    if (r && r.ok) {
      return '配平：' + r.text + '\n各元素原子守恒，系数已化为最简整数比。'
    }
  }
  return null
}