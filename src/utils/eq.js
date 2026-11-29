/* 化学方程式条件排版 —— v1.16.0
 *
 * 教科书写法：反应条件写在箭头/等号正上方。模型实际输出三种写法
 * （2026-11-28 端到端实测，DeepSeek + CORE_PROMPT）：
 *   ① 2H₂O₂ →（MnO₂ 催化）2H₂O + O₂↑        条件紧跟箭头，全角括号
 *   ② C₂H₅OH + 3O₂ → 2CO₂ + 3H₂O（条件：点燃）  条件在式子末尾
 *   ③ N₂ + 3H₂ ⇌ 2NH₃（高温、高压、催化剂）    同上，可逆号
 * 老教材还有 =(点燃)= 的写法，一并支持。
 *
 * parseEqLine 把条件提出来，返回与 frac.js 同构的 segments（'t' 文本段 +
 * 'c' 条件段），聊天页复用分式的排版容器，'c' 段画成「条件小字在上、
 * 箭头在下」。无条件、非化学行、数学行一律返回 null，一个字都不动——
 * 方程式排版是锦上添花，绝不能把普通文本改坏。
 */

// 条件词表：内容里出现任一词条才认。没有词条的括号（如「(放热)」「(气体)」）
// 不是反应条件，保持原样。
var COND_KW = ['点燃', '加热', '高温', '高压', '光照', '电解', '通电', '煅烧',
  '放电', '催化', 'Δ', '一定条件', '浓硫酸', '脱水', '微热', '水浴', '灼烧']

// 条件内容允许的字符：中文、字母数字、Δ/°/℃、顿号逗号、上下标、连字符、
// 斜杠（'Cu/Δ' 这类「催化剂/条件」写法，v1.19.2 随 ASCII 夹条件一并放行）
var COND_OK = /^[\u4e00-\u9fa5A-Za-z0-9Δ°℃·、，,\s⁰¹²³⁴⁵⁶⁷⁸⁹₀₁₂₃₄₅₆₇₈₉\-—\/]+$/

// 化学式允许的字符：元素符号、数字、上下标、电荷、括号、箭头、↑↓、结晶水点
var FORMULA_OK = /^[A-Za-z0-9⁰-⁹₀-₉+\-·↑↓=⇌→()\[\]\s]*$/

function normCond(t) {
  return String(t).trim().replace(/^条件\s*[:：]\s*/, '').trim()
}

function isCondition(t) {
  var c = normCond(t)
  if (!c || c.length > 16) return false
  if (!COND_OK.test(c)) return false
  for (var i = 0; i < COND_KW.length; i++) {
    if (c.indexOf(COND_KW[i]) >= 0) return true
  }
  return false
}

// 化学性门槛：行里得有下标数字或「大写字母+数字」，x = 1 这类不碰
function chemGate(s) {
  if (/[₀₁₂₃₄₅₆₇₈₉]/.test(s)) return true
  if (/[A-Z][a-z]?\d/.test(s)) return true
  return false
}

export function parseEqLine(line) {
  var s = String(line || '').trim()
  if (s.length < 5) return null
  var cond = null
  var m

  // ASCII 夹条件（v1.19.2）：'CH₃CH₂OH --Cu/Δ--> CH₃CHO + H₂O'。
  // 注意真实管线里 fmt.fixArrow 已把 '-->' 转成 '→'，所以设备上实际看到的是
  // '--Cu/Δ→'——两种形态都要认。安全性仍由 isCondition 的词表把关：
  // 'A -- 3 → B' 这类非条件文本不含词条，原样不动。
  var mAscii = /--\s*([^\s\-→⇌=]{1,16})\s*(?:-->|→)/.exec(s)
  if (mAscii && isCondition(mAscii[1])) {
    cond = normCond(mAscii[1])
    s = s.slice(0, mAscii.index) + '→' + s.slice(mAscii.index + mAscii[0].length)
  }

  if (!/[→⇌=]/.test(s)) return null
  if (!chemGate(s)) return null

  // 老式 =(点燃)=：条件夹在两个等号之间，替换成一个 = 当箭头
  m = /=\s*[（(]([^（）()]{1,20})[）)]\s*=/.exec(s)
  if (m && isCondition(m[1])) {
    cond = normCond(m[1])
    s = s.slice(0, m.index) + '=' + s.slice(m.index + m[0].length)
  }

  // ① 条件紧跟箭头：→（MnO₂ 催化）/ ⇌(高温)
  if (cond === null) {
    m = /([→⇌])\s*[（(]([^（）()]{1,20})[）)]/.exec(s)
    if (m && isCondition(m[2])) {
      cond = normCond(m[2])
      s = s.slice(0, m.index) + m[1] + s.slice(m.index + m[0].length)
    }
  }

  // ② 条件在式子末尾：（条件：点燃）/（高温、高压、催化剂）
  if (cond === null) {
    m = /[（(]([^（）()]{1,20})[）)]\s*$/.exec(s)
    if (m && isCondition(m[1])) {
      cond = normCond(m[1])
      s = s.slice(0, m.index).replace(/\s+$/, '')
    }
  }

  if (cond === null) return null

  // 条件提出后，剩下的必须是纯化学式文本，且至少有一个箭头。
  // 这一刀保证「成绩 →（提高）90 分」这类非化学行不会被改坏。
  var parts = s.split(/[→⇌=]/)
  if (parts.length < 2) return null
  var hasContent = false
  for (var i = 0; i < parts.length; i++) {
    if (!parts[i].trim()) continue
    if (!FORMULA_OK.test(parts[i])) return null
    if (/[A-Za-z]/.test(parts[i])) hasContent = true
  }
  if (!hasContent) return null

  var segs = []
  var re = /[→⇌=]/g
  var last = 0
  var mm
  while ((mm = re.exec(s))) {
    var before = s.slice(last, mm.index)
    if (before) segs.push({ k: 't', s: before })
    segs.push({ k: 'c', arrow: mm[0], cond: cond })
    last = mm.index + 1
  }
  if (last < s.length) segs.push({ k: 't', s: s.slice(last) })
  return segs
}
