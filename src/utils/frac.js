// 分式与根式排版：把文本里的分数/根号识别成「结构」，交给页面用
// 分子 / 横线 / 分母 竖排，或 √ + 上横线。
//
// 为什么单独一个文件：fmt.js 只产出字符串，而竖排需要结构（两个文本块 + 一条线），
// 字符串层面做不到。识别范围刻意收窄——宁可漏判，也不要误判：
// TCP/IP、km/h、https://a/b/c、2026/11/19、W/Hz 这些必须原样保留。
//
// 输出：null（不含分式/根式）或分段数组：
//   [{ k:'t', s:'所以答案是' }, { k:'f', num:'1', den:'2', w:22 }]
//   [{ k:'r', body:'2gh', w:40 }]
//   [{ k:'v', body:'F' }]                 ← 矢量：字母上方画小箭头
// w 是横线的像素宽度（按内容估算），页面直接用。

var VULGAR = {
  '½': '1/2', '⅓': '1/3', '⅔': '2/3', '¼': '1/4', '¾': '3/4',
  '⅕': '1/5', '⅖': '2/5', '⅗': '3/5', '⅘': '4/5', '⅙': '1/6', '⅚': '5/6',
  '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8'
}

// SI 单位符号：物理里 "m/s" "N/m" "J/K" 是单位，不是分式。
// 只在整行没有等号时生效——"a=F/m" 有等号，右边就是要竖排的分式（F 与 m
// 同样是单位符号，靠等号区分：公式 vs 单位）。
var UNIT = {
  // 基本单位
  m: 1, s: 1, g: 1, A: 1, K: 1, mol: 1, cd: 1,
  // 导出单位
  N: 1, J: 1, W: 1, Pa: 1, Hz: 1, V: 1, C: 1, F: 1, H: 1, T: 1,
  Wb: 1, lm: 1, lx: 1, Bq: 1, Gy: 1, Sv: 1, rad: 1, sr: 1, S: 1, ohm: 1,
  // 常用非 SI
  L: 1, l: 1, h: 1, min: 1, d: 1, t: 1, eV: 1, kWh: 1, Wh: 1, dB: 1
}

// 带前缀的量：km mg μm ms kV mA 之类。前缀表 + 基本单位表拼起来判断，
// 这样不用手写几十个组合。
var PREFIX = { k: 1, c: 1, m: 1, u: 1, 'μ': 1, n: 1, p: 1, M: 1, G: 1, T: 1, d: 1, h: 1 }

// 少数组合单位：kWh（k+Wh）、mAh（m+Ah）
var UNIT2 = { Wh: 1, Ah: 1, 'Ω': 1, Nm: 1 }

function isUnitAtom(s) {
  var t = String(s == null ? '' : s)
  // s²、m³、s^{-2} 这类指数不改变单位性质
  t = t.replace(/[\u2070-\u209f\u00b2\u00b3\u00b9]+$/, '').replace(/\^\(?-?\d+\)?$/, '')
  if (!t) return false
  if (UNIT[t] === 1) return true
  // km / mg / μs：首字母是前缀且余下部分是单位
  if (t.length >= 2 && PREFIX[t.charAt(0)] === 1) {
    var rest = t.slice(1)
    if (UNIT[rest] === 1 || UNIT2[rest] === 1) return true
  }
  if (UNIT2[t] === 1) return true
  return false
}

// 行内分式的两侧原子，v1.12.0 由"单字符词法"改成"括号配对扫描"。
// 旧实现只认「纯数字 / 单个字母 / 一对不含嵌套的圆括号」，于是
//   (-b±√(b²-4ac))/(2a)   × 嵌套括号
//   [-b±√Δ]/(2a)          × 方括号
//   (3x+2)(x+2)/[...]     × 乘积分子
//   √(3)/2                × 根号分子
// 全部漏判 —— 客户反馈的"只有一部分分式是竖排"就是这四类。
// 新实现从每个 / 向左右各扩展一个"原子"：可连续拼接的括号组 + 数字 + 字母
// + 幂次 + 根号，括号按配对计数、允许嵌套与方括号。

function isSupChar(c) {
  var k = c.charCodeAt(0)
  if (k >= 0x2070 && k <= 0x209f) return true               // ⁰¹²… ₀₁₂…
  return k === 0x00b2 || k === 0x00b3 || k === 0x00b9         // ² ³ ¹
}

function isAtomChar(c) {
  if (c >= '0' && c <= '9') return true
  if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z')) return true
  if (c >= 'α' && c <= 'ω') return true
  if (c >= 'Α' && c <= 'Ω') return true
  if (isSupChar(c)) return true
  return c === '.' || c === '′'
}

// 从 i 处的左括号找匹配右括号；只对同类括号计数，内部异类括号不影响
function matchClose(s, i) {
  var open = s.charAt(i)
  var close = open === '(' ? ')' : (open === '[' ? ']' : '')
  if (!close) return -1
  var depth = 0
  for (var k = i; k < s.length; k++) {
    var c = s.charAt(k)
    if (c === open) depth++
    else if (c === close) { depth--; if (depth === 0) return k }
  }
  return -1
}

function matchOpen(s, i) {
  var close = s.charAt(i)
  var open = close === ')' ? '(' : (close === ']' ? '[' : '')
  if (!open) return -1
  var depth = 0
  for (var k = i; k >= 0; k--) {
    var c = s.charAt(k)
    if (c === close) depth++
    else if (c === open) { depth--; if (depth === 0) return k }
  }
  return -1
}

// 分子：从斜杠向左扩展，返回起点（-1 表示没有可用原子）
function atomStart(s, slash) {
  var i = slash - 1
  var start = -1
  while (i >= 0) {
    var c = s.charAt(i)
    if (c === ')' || c === ']') {
      var o = matchOpen(s, i)
      if (o < 0) return start
      start = o
      i = o - 1
      continue
    }
    if (c === '√') { start = i; i--; continue }
    if (isAtomChar(c)) { start = i; i--; continue }
    return start
  }
  return start
}

// 分母：从斜杠向右扩展，返回结束位置（不含）；-1 表示没有可用原子
function atomEnd(s, from) {
  var i = from
  var end = -1
  while (i < s.length) {
    var c = s.charAt(i)
    if (c === '(' || c === '[') {
      var cl = matchClose(s, i)
      if (cl < 0) return end
      end = cl + 1
      i = cl + 1
      continue
    }
    if (c === '√') { end = i + 1; i++; continue }
    if (isAtomChar(c)) { end = i + 1; i++; continue }
    return end
  }
  return end
}

var MAX_EM_CHARS = 60

function isMathChar(c) {
  var code = c.charCodeAt(0)
  if (code >= 48 && code <= 57) return true
  if (code >= 65 && code <= 90) return true
  if (code >= 97 && code <= 122) return true
  if (code >= 0x2070 && code <= 0x209f) return true   // ⁰¹²… 上标 / ₀₁₂… 下标
  if (code >= 0x00b0 && code <= 0x00bf) return true   // ° ± · × ÷ ² ³ ¹
  if (code >= 0x03b1 && code <= 0x03c9) return true   // 希腊字母 α~ω
  return '+-*/^()., =<>≤≥√π∫'.indexOf(c) >= 0
}

function restoreVulgar(s) {
  var out = ''
  for (var i = 0; i < s.length; i++) {
    var c = s.charAt(i)
    out += (VULGAR[c] || c)
  }
  return out
}

function charEm(c) {
  var code = c.charCodeAt(0)
  if (code === 32) return 0.32
  if (code < 128) return 0.55
  if (code >= 0x2070 && code <= 0x209f) return 0.5
  return 1
}

function emWidth(s) {
  var w = 0
  for (var i = 0; i < (s || '').length; i++) w += charEm(s.charAt(i))
  return w
}

// 横线本身就表示分组，(a+b)/(c+d) 显示成 a+b 在上、c+d 在下更接近课本排版；
// 只有"整串被一对括号完整包住"时才剥，避免把 (x)(y) 剥坏。方括号同理。
function stripOuter(s) {
  var t = String(s == null ? '' : s).replace(/^\s+|\s+$/g, '')
  if (t.length < 2) return t
  var c0 = t.charAt(0)
  if (c0 !== '(' && c0 !== '[') return t
  if (matchClose(t, 0) !== t.length - 1) return t
  return t.slice(1, t.length - 1).replace(/^\s+|\s+$/g, '')
}

function barWidth(a, b) {
  var w = Math.max(emWidth(a), emWidth(b)) * 18 + 10
  if (w < 22) w = 22
  if (w > 240) w = 240
  return Math.round(w)
}

function makeFrac(num, den) {
  return { k: 'f', num: stripOuter(num), den: stripOuter(den), w: barWidth(num, den) }
}

// 整行是一个数学式，且只有一个顶层除号 → 整行竖排（图二那种）。
// 有等号时不做整行竖排：Eₖ=1/2mv² 该只把 1/2 竖起来，而不是整行变一个大分数。
function wholeLine(s) {
  var t = s.replace(/^\s+|\s+$/g, '')
  if (t.length < 3 || t.length > MAX_EM_CHARS) return null
  if (t.indexOf('=') >= 0) return null
  if (/[\u3400-\u9fff\uff00-\uffef]/.test(t)) return null   // 有中文/全角就不是纯数学行
  if (t.indexOf('://') >= 0) return null
  var depth = 0
  var idx = -1
  for (var i = 0; i < t.length; i++) {
    var c = t.charAt(i)
    if (!isMathChar(c)) return null
    if (c === '(') depth++
    else if (c === ')') { depth--; if (depth < 0) return null }
    else if (c === '√' && t.charAt(i + 1) === '(') {
      // 被开方数是整体：√(l/g) 里的斜杠不是顶层除号，跳过整组。
      // 这样 √(3)/2 仍能整行竖排，而 √(l/g) 保持根号内原文。
      var rc = matchClose(t, i + 1)
      if (rc < 0) return null
      i = rc
    }
    else if (c === '/' && depth === 0) {
      if (idx >= 0) return null      // 多个顶层除号：留给行内规则逐个处理
      idx = i
    }
  }
  if (depth !== 0 || idx <= 0 || idx >= t.length - 1) return null
  var num = t.slice(0, idx).replace(/\s+$/, '')
  var den = t.slice(idx + 1).replace(/^\s+/, '')
  if (!num || !den) return null
  var mathSignal = /[0-9]/.test(t) || /[+\-*^()]/.test(t) ||
    /(sin|cos|tan|cot|sec|csc|log|ln|lg|exp|lim|max|min|sqrt|arc)/i.test(t)
  // x/y 这种单字母对也认；其余没有数学信号的（TCP/IP 已被字符集挡掉）不认
  if (!mathSignal && !(/^[A-Za-z]$/.test(num) && /^[A-Za-z]$/.test(den))) return null
  // 单位量词：100km/h、60m/s —— 数字后面跟短字母、分母也是短字母，是速度写法
  if (/^\d+(?:\.\d+)?[A-Za-z]{1,4}$/.test(num) && /^[A-Za-z]{1,4}$/.test(den)) return null
  // 纯单位之比：m/s、N/m、J/K、m/s² —— 没有等号就是单位
  if (isUnitAtom(num) && isUnitAtom(den)) return null
  return { num: num, den: den }
}

// 矢量：\`F⃗\`（字母 + U+20D7 组合箭头）→ { k:'v', body:'F' }。
// 真机上 U+20D7 在 PuHuiTi 里没有字形，直接显示会成豆腐块（实测 F□），
// 所以页面用 column 布局自己画：字母上方放一个小号 →。
var VEC_RE = /([A-Za-zα-ωΑ-Ω])⃗/g

function splitVecs(s) {
  var segs = []
  var last = 0
  var m
  VEC_RE.lastIndex = 0
  while ((m = VEC_RE.exec(s)) !== null) {
    if (m.index > last) segs.push({ k: 't', s: s.slice(last, m.index) })
    segs.push({ k: 'v', body: m[1] })
    last = m.index + m[0].length
  }
  if (!segs.length) return [{ k: 't', s: s }]
  if (last < s.length) segs.push({ k: 't', s: s.slice(last) })
  return segs
}

// 根号：√(2gh) → { k:'r', body:'2gh' }，渲染成 √ 加上横线。
// 只认紧跟左括号的形式；根号内的内容不再解析（√(l/g) 里的 l/g 保持斜线，
// 一个 280px 宽的屏上不允许根号里再嵌竖排分式）。
function splitRadicals(s) {
  var segs = []
  var last = 0
  var i = 0
  while (i < s.length) {
    if (s.charAt(i) !== '√' || s.charAt(i + 1) !== '(') { i++; continue }
    var depth = 0
    var close = -1
    for (var k = i + 1; k < s.length; k++) {
      var c = s.charAt(k)
      if (c === '(') depth++
      else if (c === ')') { depth--; if (depth === 0) { close = k; break } }
    }
    if (close < 0) { i++; continue }
    if (i > last) segs.push({ k: 't', s: s.slice(last, i) })
    var body = s.slice(i + 2, close).replace(/^\s+|\s+$/g, '')
    // 顶线宽度按 17px 字号正好盖住被开方数（略加 8px 余量）；
    // 以前借用 barWidth（分式横线口径）偏宽，顶线伸出太多反而显得错乱
    var rw = Math.round(emWidth(body) * 17 + 8)
    if (rw < 20) rw = 20
    if (rw > 240) rw = 240
    segs.push({ k: 'r', body: body, w: rw })
    last = close + 1
    i = close + 1
  }
  if (last < s.length) segs.push({ k: 't', s: s.slice(last) })
  return segs
}

// 一段纯文本里的 a/b → 分式结构
// 根号组 √(...) 内部不参与分式扫描：√(l/g) 里的斜杠是根号内容，不是除号
function radRanges(s) {
  var rs = []
  var i = 0
  while (i < s.length) {
    if (s.charAt(i) === '√' && s.charAt(i + 1) === '(') {
      var cl = matchClose(s, i + 1)
      if (cl > 0) { rs.push([i, cl]); i = cl + 1; continue }
    }
    i++
  }
  return rs
}

function inRanges(rs, i) {
  for (var k = 0; k < rs.length; k++) if (i >= rs[k][0] && i <= rs[k][1]) return true
  return false
}

function splitFracs(s) {
  var hasEq = s.indexOf('=') >= 0
  // 中文句子里的 "A/B 测试" 是术语，不是分数。但一旦句子里有等号，
  // 说明是公式语境（"速度 v=s/t"），单字母对也要竖排。
  var cjk = /[\u3400-\u9fff]/.test(s)
  // 整行有数学信号时，才允许"多字母原子"（ab/cd）。没有信号的多字母对
  // 一律按单词处理：TCP/IP、and/or、W/Hz 不能被竖排。
  var signal = /[0-9=+\-*×÷·^±√]/.test(s) || /[\u2070-\u209f\u00b2\u00b3\u00b9]/.test(s)
  var segs = []
  var last = 0
  var i = 0
  var rads = s.indexOf('√(') >= 0 ? radRanges(s) : null
  while (i < s.length) {
    if (s.charAt(i) !== '/') { i++; continue }
    if (rads && inRanges(rads, i)) { i++; continue }
    var st = atomStart(s, i)
    var en = atomEnd(s, i + 1)
    if (st < 0 || en < 0) { i++; continue }
    var num = s.slice(st, i).replace(/^\s+|\s+$/g, '')
    var den = s.slice(i + 1, en).replace(/^\s+|\s+$/g, '')
    if (!num || !den) { i++; continue }
    // 前面紧邻字母/数字/._:/ 说明是更长 token 的一部分（URL、日期、a/b/c）
    var pre = st > 0 ? s.charAt(st - 1) : ''
    if (/[A-Za-z0-9_.:/]/.test(pre)) { i++; continue }
    // 1/2mv²：分母只取开头的数字段，后面的变量还给正文
    if (/^\d+(?:\.\d+)?$/.test(num)) {
      var dn = /^\d+(?:\.\d+)?/.exec(den)
      if (dn && dn[0] !== den && /[A-Za-zα-ωΑ-Ω√(]/.test(den.charAt(dn[0].length))) {
        den = dn[0]
        en = i + 1 + den.length
      }
    }
    var post = en < s.length ? s.charAt(en) : ''
    var bothDigit = /^\d+(?:\.\d+)?$/.test(num) && /^\d+(?:\.\d+)?$/.test(den)
    // 分母后面还接数字或斜杠 → 1/2/3 这类连写，不转
    if (/[0-9/]/.test(post)) { i++; continue }
    // 中文语境里的单字母对是术语（A/B 测试），除非整行是公式
    if (cjk && !hasEq && /^[A-Za-z]$/.test(num) && /^[A-Za-z]$/.test(den)) { i++; continue }
    // 纯字母长词（TCP/IP、and/or、W/Hz）：没有数学信号就不当分数
    if (!signal && /^[A-Za-z]{2,}$/.test(num) && /^[A-Za-z]{2,}$/.test(den)) { i++; continue }
    // 数字+短字母 / 短字母：速度写法 100km/h
    if (/^\d+(?:\.\d+)?[A-Za-z]{1,4}$/.test(num) && /^[A-Za-z]{1,4}$/.test(den)) { i++; continue }
    // 单位之比：m/s、km/h、N/m —— 但紧跟等号的是公式右边（a=F/m），必须转。
    // 按"紧邻"而不是"整行有等号"判断：'加速度 a=F/m 单位 m/s²' 里
    // 第一个是公式，第二个是单位。
    if (isUnitAtom(num) && isUnitAtom(den)) {
      var before = s.slice(0, st).replace(/\s+$/, '')
      if (before.charAt(before.length - 1) !== '=') { i++; continue }
    }
    // 分母后面紧跟字母：1/2mv² 是分式（上面已裁好），a/bc 不是
    if (/[A-Za-z]/.test(post) && !bothDigit) { i++; continue }
    if (st > last) segs.push({ k: 't', s: s.slice(last, st) })
    segs.push(makeFrac(num, den))
    last = en
    i = en
  }
  if (!segs.length) return null
  if (last < s.length) segs.push({ k: 't', s: s.slice(last) })
  return segs
}

/**
 * @param {string} text 一行文本
 * @returns {null|Array<{k:'t',s:string}|{k:'f',num:string,den:string,w:number}|{k:'r',body:string,w:number}>}
 */
export function parseFracLine(text) {
  var s = String(text == null ? '' : text)
  if (!s) return null
  // 必须先还原 ½ 这类字符：它们本身没有斜杠，还原后才是 a/b
  s = restoreVulgar(s)
  var hasRad = s.indexOf('√(') >= 0
  var hasVec = s.indexOf('⃗') >= 0
  if (s.indexOf('/') < 0 && !hasRad && !hasVec) return null

  // 整行纯分式（无等号、无矢量）。根号不再是排除项：√(3)/2 要整行竖排，
  // 而 √(l/g) 里的斜杠在 wholeLine 里已被当成根号内的斜杠跳过。
  if (!hasVec) {
    var whole = wholeLine(s)
    if (whole) return [makeFrac(whole.num, whole.den)]
  }

  // 三层切分：矢量 → 分式 → 根号。
  // 分式必须先切：(-b±√(b²-4ac))/(2a) 的分子里含根号，若先切根号，
  // 分子会被劈成两段，外层除号再也找不到左原子（v1.11.6 及以前就丢在这里）。
  var lvl1 = hasVec ? splitVecs(s) : [{ k: 't', s: s }]
  var out = []
  for (var i = 0; i < lvl1.length; i++) {
    var seg = lvl1[i]
    if (seg.k !== 't') { out.push(seg); continue }
    var parts = splitFracs(seg.s) || [seg]
    for (var k2 = 0; k2 < parts.length; k2++) {
      var p2 = parts[k2]
      if (p2.k !== 't') { out.push(p2); continue }
      if (p2.s.indexOf('√(') >= 0) out = out.concat(splitRadicals(p2.s))
      else out.push(p2)
    }
  }
  // 没有任何 f/r 段时返回 null：否则页面会给纯文本白套一层 flex 容器
  var hasStruct = false
  for (var j = 0; j < out.length; j++) {
    if (out[j].k === 'f' || out[j].k === 'r' || out[j].k === 'v') hasStruct = true
  }
  if (!hasStruct) return null
  // 纯空白段没有意义，去掉以免多出空 div
  return out.filter(function (x) { return x.k !== 't' || (x.s && x.s.replace(/\s/g, '')) })
}

export default { parseFracLine }
