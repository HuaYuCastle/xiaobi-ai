/* 行级排版共享层 —— v1.17.0
 *
 * 对话页与历史页共用的"文本 → 行"处理：
 *   wrapText   按显示宽度手动插 \n（Falcon 的 text 不自动换行），
 *              分式/根号/化学方程式条件行不劈行，化学式不从中间断开
 *   styleLines 行级样式标记（标题加粗、斜体）+ 分式/方程式 segments
 *
 * v1.16 之前这套逻辑只活在 chat.vue 里，历史页自己另写了一个 wrapSimple，
 * 结果同一段回答两处分式排法不一样、历史里的方程式条件还是行内括号。
 * v1.17 抽到这里，两页强制同一条管线。
 *
 * 段结构（与 frac.js / eq.js 对齐）：
 *   { t, frac }        该行有竖排单元，frac = segments 数组
 *   { t, b/i/a }       行级粗体/斜体/强调色
 *   { t }              普通文本行
 * segments 的 k：'t' 文本 / 'f' 分式 / 'v' 矢量 / 'r' 根号 / 'c' 反应条件
 */
import { parseFracLine } from './frac.js'
import { parseEqLine } from './eq.js'
import { plainify } from './api.js'

export var NO_HEAD = '，。、；：？！）》」』】〕｝〉‧・,.!?;:)]}%℃'

export function charEm(ch) {
  var code = ch.charCodeAt(0)
  if (code < 128) return ch === ' ' ? 0.32 : 0.55
  if (code === 0xa0) return 0.32 /* nbsp：Falcon 行首不折叠，用于续行缩进 */
  if (code >= 0x2070 && code <= 0x209f) return 0.5
  if (code >= 0x00b0 && code <= 0x00bf) return 0.5
  return 1
}

// 一条线是不是化学方程式：含等号/箭头，且几乎没有中文
function isEqLine(line) {
  if (!line || line.length < 6) return false
  if (line.indexOf('=') < 0 && line.indexOf('→') < 0 && line.indexOf('⇌') < 0) return false
  var cjk = 0
  for (var i = 0; i < line.length; i++) {
    var c = line.charCodeAt(i)
    if (c > 0x3400 && c < 0x9fff) cjk++
  }
  return cjk <= 3
}

// 化学式里会出现的字符（拉丁字母、数字、括号、电荷、箭头、结晶水点、SMILES 记号）。
// 上下标必须算进来：plainify 早已把 H2O 转成 H₂O，若这里不认 ₀-₉ / ⁰-⁹，
// 行尾扫描会在 CH₃ 的下标处停下，(CH₃-) 就会被从中间劈成 "CH₃" + "-)"。
function isFChar(c) {
  var code = c.charCodeAt(0)
  if (code >= 48 && code <= 57) return true
  if (code >= 65 && code <= 90) return true
  if (code >= 97 && code <= 122) return true
  if (code >= 0x2070 && code <= 0x209f) return true   // ⁰¹²³… 上标 / ₀₁₂… 下标
  return '()[]+↑↓·.=→⇌-@/\\#%'.indexOf(c) >= 0
}

// 行级样式标记：Falcon 渲染器不支持 <text> 嵌套（会崩），行内混排做不了，
// 只支持"整行级"格式：markdown 标题/加粗/斜体独占行 + 提示词固定格式的三个标题行。
// 返回 [{t: 显示文本, b: 粗体, i: 斜体, a: 强调色}]
var HEAD_WORDS = { '题目分析': 1, '分步解析': 1, '答案': 1, '解题思路': 1, '考点': 1 }

export function styleLines(text) {
  var src = String(text || '').split('\n')
  var out = []
  for (var i = 0; i < src.length; i++) {
    var line = src[i]
    var tr = line.replace(/^\s+|\s+$/g, '')
    if (!line) { out.push({ t: ' ' }); continue }
    // 分式：整行数学式或行内 a/b 都交给页面竖排（见 utils/frac.js）
    var fr = parseFracLine(line)
    if (fr) { out.push({ t: line, frac: fr }); continue }
    // 化学方程式：条件提出画在箭头上方（见 utils/eq.js），段结构复用分式容器
    var eq = parseEqLine(line)
    if (eq) { out.push({ t: line, frac: eq }); continue }
    if (HEAD_WORDS[tr] || HEAD_WORDS[tr.replace(/[：:]$/, '')]) {
      out.push({ t: line, b: 1, a: 1 }); continue
    }
    var h = /^#{1,6}\s+(.*)$/.exec(line)
    if (h) { out.push({ t: h[1], b: 1, a: 1 }); continue }
    var b1 = /^\*\*([^*]+)\*\*$/.exec(tr)
    if (b1) { out.push({ t: b1[1], b: 1 }); continue }
    var i1 = /^\*([^*]+)\*$/.exec(tr)
    if (i1) { out.push({ t: i1[1], i: 1 }); continue }
    out.push({ t: line })
  }
  return out
}

export function emOf(str) {
  var w = 0
  for (var i = 0; i < str.length; i++) w += charEm(str.charAt(i))
  return w
}

/* 长方程式专用换行：只在空格处断，绝不在化学式中间切；续行缩进两格。
   返回 null 表示"这条按普通规则处理"（比如式子里没有空格、断了更难看） */
function wrapEquation(line, maxEm) {
  var parts = line.split(/\s+/)
  var toks = []
  for (var i = 0; i < parts.length; i++) if (parts[i]) toks.push(parts[i])
  if (toks.length < 2) return null

  for (var k = 0; k < toks.length; k++) if (emOf(toks[k]) > maxEm - 2) return null

  var out = []
  var cur = ''
  var curW = 0
  for (var t = 0; t < toks.length; t++) {
    var tok = toks[t]
    var w = emOf(tok)
    var add = cur ? 1 + w : w
    if (cur && curW + add > maxEm) {
      out.push(cur)
      // 续行缩进：普通空格行首被渲染器折叠，必须用 nbsp
      cur = '  ' + tok
      curW = 0.64 + w
    } else {
      cur = cur ? (cur + ' ' + tok) : tok
      curW += add
    }
  }
  if (cur) out.push(cur)
  return out.length > 1 ? out.join(String.fromCharCode(10)) : null
}

// 流式期间：已换行的段落按完整文本清洗，正在输入的末行原样保留，
// 避免把没写完的 \frac{1}{ 或 CH3CH2O 处理成半截（等这一行写完再洗）
export function cleanLive(t) {
  var s = String(t || '')
  var cut = s.lastIndexOf('\n')
  if (cut < 0) return s
  try { return plainify(s.slice(0, cut)) + s.slice(cut) } catch (e) { return s }
}

/* 超宽行拆分：只在中西文标点处切，切点不会落在分子/分母中间。
   没有标点可切时原样返回——宁可右侧被裁，也不把分式劈成两半。 */
function splitWide(line, maxEm) {
  var seps = '，、；：,;'
  var parts = []
  var cur = ''
  for (var i = 0; i < line.length; i++) {
    var c = line.charAt(i)
    cur += c
    if (seps.indexOf(c) >= 0) { parts.push(cur); cur = '' }
  }
  if (cur) parts.push(cur)
  if (parts.length < 2) return [line]
  var out = []
  var buf = ''
  for (var k = 0; k < parts.length; k++) {
    var p = parts[k]
    if (buf && emOf(buf + p) > maxEm) { out.push(buf); buf = p }
    else buf += p
  }
  if (buf) out.push(buf)
  return out
}

export function wrapText(text, maxEm) {
  if (!text) return ''
  var src = String(text).split('\n')
  var out = []
  for (var li = 0; li < src.length; li++) {
    var line = src[li]
    if (!line) { out.push(''); continue }
    // 含分式/根号的行默认不折行：竖排后宽度由内容决定，按字符数切会把分子分母或
    // 根号与被开方数劈开。但整行超过 maxEm 时右侧会被裁掉，所以超宽时按标点切段，
    // 每段再各自排版（v1.12.0）。化学方程式条件行同理：条件与箭头是一个竖排单元，
    // 劈开就散架了（v1.16.0）。
    if (parseFracLine(line) || parseEqLine(line)) {
      if (emOf(line) <= maxEm) { out.push(line); continue }
      var ws = splitWide(line, maxEm)
      for (var wi = 0; wi < ws.length; wi++) out.push(ws[wi])
      continue
    }
    // 先看是不是长方程式：够宽就不动它，超宽就按运算符断行
    if (isEqLine(line)) {
      if (emOf(line) <= maxEm) { out.push(line); continue }
      var eq = wrapEquation(line, maxEm)
      if (eq) { out.push(eq); continue }
    }
    var cur = ''
    var w = 0
    var i = 0
    var guard = 0
    while (i < line.length && guard++ < 20000) {
      var ch = line.charAt(i)
      var cw = charEm(ch)
      if (w + cw > maxEm) {
        // 别把化学式从中间劈开：把行尾那段连续的公式字符整体挪到下一行
        var rs = cur.length
        while (rs > 0 && isFChar(cur.charAt(rs - 1))) rs--
        var runLen = cur.length - rs
        // 上限放到 48：让 OC[C@@H](O)[C@H](O)[C@H](O)CO 这类长 SMILES 整段换行，
        // 而不是在 @@ 中间劈开
        if (rs > 0 && runLen >= 2 && runLen <= 48 && cur.slice(rs).indexOf(' ') < 0) {
          out.push(cur.slice(0, rs))
          cur = cur.slice(rs)
          w = emOf(cur)
        } else
        if (NO_HEAD.indexOf(ch) >= 0 && cur.length > 1) {
          // 行首禁则：标点不留到下一行开头
          var last = cur.charAt(cur.length - 1)
          out.push(cur.slice(0, cur.length - 1))
          cur = last
          w = charEm(last)
        } else {
          var sp = cur.lastIndexOf(' ')
          if (sp > 0 && ch.charCodeAt(0) < 128) {
            out.push(cur.slice(0, sp))
            cur = cur.slice(sp + 1)
            w = 0
            for (var q = 0; q < cur.length; q++) w += charEm(cur.charAt(q))
          } else {
            out.push(cur)
            cur = ''
            w = 0
          }
        }
      }
      cur += ch
      w += cw
      i++
    }
    out.push(cur)
  }
  return out.join('\n')
}
