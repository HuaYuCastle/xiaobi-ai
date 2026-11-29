/* 结构式渲染共用层：从回答文本里提取 @smiles 指令、构建结构图行。
 *
 * 抽出来的原因：对话页（chat.vue）与历史详情页（history.vue）必须用同一套
 * 解析与尺寸策略——否则同一段回答在两处显示不一致（历史页曾直接显示 SMILES 原文）。
 *
 * 尺寸统一由 utils/molStyle.js 提供（v1.15）：此前三处页面各存一份数字，
 * 改一处漏一处会让同一分子在对话页与大图页大小不一致。
 *   原子 <= 14  并排小图（196x88 / 300x96）
 *   原子 >  14  单列宽图 860x106
 *   原子 >  20  单列大图 860x110
 */
import { molInfo, inspectSmiles, svgUri } from './mol.js'
import { auditMolecule, normalizeFormula, hasFail, firstFail } from './chemAudit.js'
import { lookupMol } from './molLib.js'
import { lewisInfo, lewisReason } from './lewis.js'
import { condensedToSmiles } from './condensed.js'
import { graphsIsomorphic } from './vf2.js'
import { BOX } from './molStyle.js'

// 环闭合数字出现了两次以上，却没识别出任何环 —— 说明环长超过了 findRings 的
// 16 键上限，结构会被当成链摆。这不是错误，但必须告诉用户"画的是链不是环"。
function ringClosureSuspect(smiles, graph) {
  if (!graph) return ''
  if (graph.rings && graph.rings.length) return ''
  var bare = String(smiles || '').replace(/\[[^\]]*\]/g, '')
  var cnt = {}
  for (var i = 0; i < bare.length; i++) {
    var c = bare.charAt(i)
    if (c >= '1' && c <= '9') cnt[c] = (cnt[c] || 0) + 1
  }
  for (var k in cnt) {
    if (cnt[k] >= 2) return '结构含超过 16 元的环，暂不支持绘制，已按链展示'
  }
  return ''
}

// 配位化合物：金属写在方括号里、后面跟多个配体。解析器不认这种写法，
// 但"无法解析"和"写法不支持"对用户是两件事，要分开说（v1.13.0）。
var METALS = { Cu: 1, Fe: 1, Zn: 1, Ag: 1, Ni: 1, Co: 1, Mn: 1, Al: 1, Cr: 1, Pt: 1, Au: 1, Hg: 1, Pb: 1, Sn: 1, Ti: 1, Mo: 1, W: 1, Mg: 1, Ca: 1, Na: 1, K: 1 }
function looksComplex(smiles) {
  var m = /\[([A-Z][a-z]?)[^\]]*\(/.exec(String(smiles || ''))
  return !!(m && METALS[m[1]])
}

// 从回答里抠出 @SMILES 指令：模型有时套 <SMILES> 标签、有时几个挤在一行、
// 有时写在句子末尾。这里只做"宽松提取"，提取失败就当普通文字留着。
var SMI_RE = /^[A-Za-z0-9@+\-\[\]\(\)=#$:\/\\\.%\*]+$/

// 数学行不是结构式。2026-11-28 真机实测：分式方程
// `(2x+1)/(x-1)-3/(x+2)=1` 通过 SMI_RE 与"含等号/括号/数字"两条判据，
// 被裸行兜底当成 SMILES，解析失败后在答案上方挂一行
// 「未绘制：(2x+1)/(x-1)…（SMILES 无法解析）」，而这一行本来该竖排成分式。
// 判据：同时出现 = 与 / 的裸行是方程（SMILES 的立体斜杠不会和等号同现）；
// 含上标字符的是排版后的数学式，也不是 SMILES。
// 上标只认 ²³¹⁰⁴-⁹⁺⁻ⁿ（U+00B2/B3/B9, U+2070, U+2074-2079, U+207A-C, U+207F）——
// 下标 ₀-₉（U+2080-2089）不能算数学：CH₃ 的下标是合法结构简式，
// 旧范围 \u2070-\u209f 把下标一锅端，方程式整行被误判成数学（v1.18.7 实测）。
function mathLike(t) {
  var s = String(t || '')
  if (s.indexOf('=') >= 0 && s.indexOf('/') >= 0) return true
  if (/[\u00b2\u00b3\u00b9\u2070\u2074-\u2079\u207a-\u207c\u207f]/.test(s)) return true
  return false
}

export function looksLikeSmiles(tok) {
  if (!tok || tok.length < 2 || tok.length > 160) return false
  if (!SMI_RE.test(tok)) return false
  if (!/[A-Za-z]/.test(tok)) return false
  return true
}

// 真分子式每个元素符号只出现一次（Hill 序的硬性要求）。
// 2026-11-28 实测：C1CCCCC1 是环己烷的 SMILES，但环闭合编号被 normalizeFormula
// 当成原子计数，整串被算成 C6 —— 于是这一行结构被当作分子式丢掉，连中文名
// 一起消失，而且不进 failed，界面上没有任何痕迹。环己烷 / 环戊烷在 molLib.js
// 里存的正是这种写法，模型照库输出时 100% 命中。
// 结晶水按 normalizeFormula 的口径先切掉，否则 CuSO4·5H2O 里两个 O 会被误判重复。
function hasRepeatedElement(tok) {
  var head = String(tok).split('·')[0].split('•')[0]
  var seen = {}
  var re = /([A-Z][a-z]?)/g
  var m
  while ((m = re.exec(head))) {
    if (seen[m[1]]) return true
    seen[m[1]] = 1
  }
  return false
}

// 分子式：交给 chemAudit 的正规解析器判断（含元素白名单、下标归一化）。
// 必须带数字——否则 "CCO" 这种三字母 SMILES 会被误当分子式从标签里抠走。
// 无碳分子式（H2O / O2）同样覆盖，调用方不必再单独判断。
export function looksLikeFormula(tok) {
  if (!tok || tok.length < 2 || tok.length > 30) return false
  if (!/[0-9₀-₉]/.test(tok)) return false
  if (normalizeFormula(tok) === '') return false
  return !hasRepeatedElement(tok)
}

// 宽松版：只问"长得像化学式吗"，不区分真分子式与结构简式。
// 专给标签边界用：C2H5OH、CH3CH2OH 这类简式不该被当成第二个结构画出来。
// 不能用严格版——严格版会把它判成结构，导致一行里的标签被截断成新分子。
export function looksLikeFormulaLoose(tok) {
  if (!tok || tok.length < 2 || tok.length > 30) return false
  if (!/[0-9₀-₉]/.test(tok)) return false
  return normalizeFormula(tok) !== ''
}

// 分子式 → SMILES（配平场景专用）：H₂O/CO₂/O₂ 是方程式常客，结构渲染器
// 都支持，但 condensedToSmiles 的 hasC 检查会拒；低级烷烃/烯/炔（CH₄/C₂H₆/
// C₃H₈/C₂H₄/C₂H₂）结构唯一，分子式即结构。只配平行（行含「配平」）按
// 映射表放行，其他场景保持跳过。C₄H₁₀ 起有异构歧义，不进表。
var FORMULA_SMILES = {
  'H₂O': 'O', 'H2O': 'O', 'CO₂': 'O=C=O', 'CO2': 'O=C=O', 'O₂': 'O=O', 'O2': 'O=O',
  'CH₄': 'C', 'CH4': 'C', 'C₂H₆': 'CC', 'C2H6': 'CC', 'C₃H₈': 'CCC', 'C3H8': 'CCC',
  'C₂H₄': 'C=C', 'C2H4': 'C=C', 'C₂H₂': 'C#C', 'C2H2': 'C#C'
}

function extractEquation(line, found) {
  if (mathLike(line)) return
  // ASCII 夹条件（v1.19.2）：'CH3CH2OH --Cu/Δ--> CH3CHO + H2O' 归一化为
  // '→'，条件挂到生成物首物质的箭头上方（与段首条件捕获同一路径）。
  // fmt.fixArrow 已把 '-->' 转成 '→'，设备上实际是 '--Cu/Δ→'，两种都认；
  // 'A -- 3 → B' 这类非条件文本不含中文/Δ 词，保持原样不误伤。
  var condArrow = ''
  var norm = line.replace(/--\s*([^\s\-→⇌=]{1,16})\s*(?:-->|→)/g, function (whole, c) {
    if (!/[\u4e00-\u9fa5Δ]/.test(c)) return whole   // 非条件文本原样保留
    if (!condArrow) condArrow = c
    return '→'
  })
  var m = /(→|⇌|==>|-->|==)/.exec(norm)
  if (!m) return
  var arrowCh = m[1] === '⇌' ? '⇌' : '→'
  var isDoubleEq = m[1] === '=='
  var allowFormula = norm.indexOf('配平') >= 0
  var segs = norm.split(/→|⇌|==>|-->|==/)
  if (segs.length < 2) return
  var hits = []
  for (var si = 0; si < segs.length; si++) {
    var toks = segs[si].split(/[+\s]+/)
    var segFirst = true   // 段内首个「解析成功」的物质才带箭头标记
    var segCond = ''      // 段首条件文字（浓硫酸/Δ/点燃），挂到首物质的箭头上方
    if (si === 1 && condArrow) segCond = condArrow
    for (var ti = 0; ti < toks.length; ti++) {
      var rawOrig = toks[ti]
      if (!rawOrig) continue
      // 剥行首「配平」前缀（可带冒号）。其余中文保留——'浓硫酸/Δ'
      // 这类条件 token 不能被前缀剥离吃掉
      var raw = rawOrig.replace(/^配平\s*[：:]?/, '')
      if (!raw) continue
      // 括号条件紧贴物质（'（浓硫酸/Δ）CH3COOC2H5'，括号后无空格）：
      // 剥出条件段让物质部分继续解析——否则整 token 解析失败，物质丢失
      //（真机验收 1.20.5 实测乙酸乙酯因此消失）
      var condPfx = ''
      var pm = /^[（(]([^（）()]+)[)）]/.exec(raw)
      if (pm && /[A-Z]/.test(raw.slice(pm[0].length))) {
        condPfx = pm[1]
        raw = raw.slice(pm[0].length)
      }
      // 剥系数（2H2O 的 2）、状态符号（↑↓）、聚集态标注、'==' 残留
      var s = raw.replace(/^=+/, '').replace(/^[0-9]+/, '').replace(/[↑↓△]+$/, '').replace(/^[（(]?[sgl]?[)）]?$/, '')
      if (!s || s.length < 2 || s.length > 40 || !/[A-Z]/.test(s)) {
        // 非物质 token：段首的中文/Δ 条件（浓硫酸/Δ/点燃）捕获给箭头上方。
        // 判定用未污染的 rawOrig——前导剥离会把「浓」当标点剥掉
        var condCand = (condPfx || rawOrig).replace(/^[（(]/, '').replace(/[)）]$/, '')
        if (si > 0 && !segCond && condCand.length <= 12 && /[\u4e00-\u9fa5Δ]/.test(condCand)) segCond = condCand
        continue
      }
      if (si > 0 && !segCond && condPfx) segCond = condPfx
      // 结构简式优先；解析失败且是配平行时按分子式映射兜底
      var sm = condensedToSmiles(s)
      if (!sm && allowFormula && FORMULA_SMILES[s]) sm = FORMULA_SMILES[s]
      if (!sm) continue
      hits.push({ smiles: sm, label: raw.slice(0, 12), formula: '', eq: true, eqArrow: (si > 0 && segFirst) ? arrowCh : '', cond: (si > 0 && segFirst) ? segCond : '' })
      segFirst = false
    }
  }
  if (isDoubleEq && hits.length < 2) return    // '==' 行至少 2 个物质才像方程式
  for (var h = 0; h < hits.length; h++) found.push(hits[h])
}

export function extractMols(text) {
  if (!text) return { text: text, mols: [] }
  var src = String(text).split('<SMILES>').join(' ').split('</SMILES>').join(' ')
  // 新提示词前缀 @//smiles/（可带尾斜杠）归一化为 @smiles，走同一条解析路径
  src = src.replace(/@\/\/\s*smiles\s*\/?/gi, '@smiles')
  var lines = src.split('\n')
  var keep = []
  var found = []

  for (var i = 0; i < lines.length; i++) {
    var line = lines[i]
    if (line.toLowerCase().indexOf('@smiles') < 0) {
      // 方程式行：结构简式逐个画出来（文字仍保留在正文）
      extractEquation(line, found)
      keep.push(line)
      continue
    }
    var buf = line
    var leftover = ''
    while (true) {
      var at = buf.toLowerCase().indexOf('@smiles')
      if (at < 0) { leftover += buf; break }
      leftover += buf.slice(0, at)
      buf = buf.slice(at + 7).replace(/^[:：\s]+/, '')
      var nxt = buf.toLowerCase().indexOf('@smiles')
      var chunk = nxt < 0 ? buf : buf.slice(0, nxt)
      buf = nxt < 0 ? '' : buf.slice(nxt)
      var parts = chunk.split(/\s+/)
      var p = 0
      while (p < parts.length) {
        var tok = parts[p]
        if (!tok) { p++; continue }
        // 分子式不是结构：CH3CH2OH / C2H6O 这类既符合 SMILES 字符集又带数字的
        // token 在方程式里全是分子式，不能当第二个结构截断（方程式实测 2026-11-21）。
        // 无碳分子式（H2O / O2）也由 looksLikeFormula 一并覆盖。
        // 环闭合编号（C1CCCCC1）靠"元素符号不得重复"排除在分子式之外，见 hasRepeatedElement。
        var tokIsFormula = looksLikeFormula(tok)
        if (!looksLikeSmiles(tok) || tokIsFormula) {
          p++
          continue
        }
        if (looksLikeSmiles(tok)) {
          var tail = []
          for (var q2 = p + 1; q2 < parts.length; q2++) {
            if (!parts[q2]) continue
            // 分子式本身也符合 SMILES 的字符集（C6H6O），不能在这里当第二个 SMILES 截断。
            // 这里用宽松版：C2H5OH 之类的结构简式同样属于标签，不该另起一个结构。
            if (looksLikeSmiles(parts[q2]) && !looksLikeFormulaLoose(parts[q2])) break
            tail.push(parts[q2])
          }
          // 新约定：@//smiles/ SMILES 中文名 分子式。
          // 分子式是可选的，有就拿来和结构算出来的比对；没有就跳过这项检查。
          // 但同一行还写着方程式时（… C2H6O CH3CH2OH + CH3COOH → …），尾部的 H2O
          // 是反应物/生成物，不是这个结构的分子式——带运算符就整段放弃提取，
          // 否则会给结构挂上错误分子式，触发一次假的"分子式不符"。
          var formula = ''
          var hasEq = false
          for (var qe = 0; qe < tail.length; qe++) {
            if (tail[qe] === '+' || tail[qe] === '→' || tail[qe] === '⇌') { hasEq = true; break }
          }
          if (tail.length && !hasEq) {
            var last = tail[tail.length - 1].replace(/[，。；,.;：:]$/, '')
            if (looksLikeFormula(last)) { formula = last; tail.pop() }
          }
          var label = tail.join(' ').slice(0, 12)
          found.push({ smiles: tok, label: label, formula: formula })
          p += tail.length + 1 + (formula ? 1 : 0)
        } else {
          p++
        }
      }
    }
    if (leftover.replace(/\s/g, '').length > 0) keep.push(leftover.replace(/\s+$/, ''))
  }

  var rest = keep.join('\n')
  // 有的模型把 SMILES 塞进 ``` 代码块，或直接单起一行，也要认
  if (!found.length) {
    var fence = /```[a-zA-Z]*\n([^\n`]{2,160})\n```/.exec(rest)
    if (fence) {
      var f1 = fence[1].replace(/\s/g, '')
      if (f1.charAt(0) !== '@' && looksLikeSmiles(f1) && !looksLikeFormula(f1) && !mathLike(f1)) found.push({ smiles: f1, label: '', formula: '' })
    }
  }
  if (!found.length) {
    var lines2 = rest.split('\n')
    for (var l2 = 0; l2 < lines2.length; l2++) {
      var ln = lines2[l2].replace(/[`\s]/g, '')
      if (!ln || ln.length > 160) continue
      // 严格版已覆盖无碳分子式（O2 / H2O / NaCl），不用再单独判断一次
      if (looksLikeFormula(ln)) continue
      if (mathLike(ln)) continue
      // '==' 是数学/方程式条件写法，SMILES 只用单 '=' 表双键
      if (ln.indexOf('==') >= 0) continue
      if (!looksLikeSmiles(ln)) continue
      // 必须有环闭合数字或支链记号，避免把普通单词当结构式
      if (!/(=|#|\(|\d|c1|C1|n1|\*)/.test(ln)) continue
      found.push({ smiles: ln, label: '', formula: '' })
      break
    }
  }

  // 同构去重：@smiles 与方程式提取会给出同一物质（酯化方程式两边都写，
  // CH3COOH 与 CC(=O)O 字符串不同但同构）。保序留首个，VF2 配对。
  if (found.length > 1) {
    var dedup = []
    var dgraphs = []
    for (var df = 0; df < found.length; df++) {
      var dchk = inspectSmiles(found[df].smiles)
      if (!dchk.ok) continue
      var dup = false
      for (var dg = 0; dg < dgraphs.length; dg++) {
        if (graphsIsomorphic(dchk.graph, dgraphs[dg])) { dup = true; break }
      }
      if (!dup) { dedup.push(found[df]); dgraphs.push(dchk.graph) }
    }
    found = dedup
  }

  return {
    text: rest.replace(/\n{3,}/g, '\n\n').replace(/^\s+/, ''),
    mols: found
  }
}

// 结构图按 SMILES + 尺寸 缓存，避免每次重算（一条回答可能被重绘很多次）。
// 无上限的缓存在长对话多分子场景会吃掉 QuickJS 内存：超 80 条整表清空。
// 命中是按 key 全等，清空只损失重算时间（布局 0.1~2ms/个），不损失正确性。
var MOL_CACHE = {}
var MOL_CACHE_MAX = 80

export function molFor(smiles, bw, bh, style) {
  var st = style || 'condensed'
  var key = st + '|' + bw + 'x' + bh + '|' + smiles
  var hit = MOL_CACHE[key]
  if (!hit) {
    hit = MOL_CACHE[key] = molInfo(smiles, '#eef2fa', bw, bh, st)
    var n = 0
    for (var k in MOL_CACHE) n++
    if (n > MOL_CACHE_MAX) MOL_CACHE = {}
  }
  return hit
}

// 电子式与结构式共用一套尺寸与缓存；缓存 key 前缀 L 区分渲染器，
// 否则同一分子在两种模式下会互相命中对方的图。
function infoFor(smiles, mode, bw, bh, style) {
  if (mode !== 'lewis') return molFor(smiles, bw, bh, style)
  var key = 'L' + bw + 'x' + bh + '|' + smiles
  var hit = MOL_CACHE[key]
  if (!hit) {
    hit = MOL_CACHE[key] = lewisInfo(smiles, '#eef2fa', bw, bh)
    var n = 0
    for (var k in MOL_CACHE) n++
    if (n > MOL_CACHE_MAX) MOL_CACHE = {}
  }
  return hit
}

/**
 * 构建结构图行
 * @param {Array} mols extractMols 产出的 [{smiles,label,formula}]
 * @param {number} max 内联最多显示几个（默认 3）
 *
 * 2026-11-21 起多了三件事：
 *   - 名称命中结构库时以库为准（防止模型把苯酚画成苯甲醛这类错误）
 *   - 每个分子做化学审计（价态/芳香性/分子式/名称官能团），汇总 issues
 *   - 画不出来的不再静默丢掉，进 failed 并带可读原因，界面补一行原文
 */
export function buildMolRows(mols, max, opts) {
  var inline = max || 3
  var mode = (opts && opts.mode) || ''
  var style = (opts && opts.style) || 'condensed'
  var isLewis = mode === 'lewis'
  var probe = []
  var failed = []
  var issues = []
  for (var i0 = 0; i0 < mols.length; i0++) {
    var raw = mols[i0] || {}
    var lib = lookupMol(raw.label)
    var smiles = lib ? lib.smiles : raw.smiles
    var label = lib ? lib.name : (raw.label || '')
    var stated = raw.formula || (lib ? lib.formula : '')
    var eff = { smiles: smiles, label: label, formula: stated, fromLib: !!lib, eq: !!raw.eq, eqArrow: raw.eqArrow || '', cond: raw.cond || '' }
    var inf0 = infoFor(smiles, mode, BOX.probe.w, BOX.probe.h, style)
    if (!inf0) {
      var chk = inspectSmiles(smiles)
      var why = chk && chk.reason ? chk.reason : '布局失败（原子未能全部落位）'
      if (isLewis) { var lr = lewisReason(smiles); if (lr) why = lr }
      else if (looksComplex(smiles)) why = '配位化合物暂不支持绘制，已保留化学式'
      failed.push({ smiles: smiles, label: label, reason: why })
      continue
    }
    // 大环没被识别成环，名称里的「环」字规则会误判成冲突 —— 先算出来，
    // 让审计跳过那一条，最后统一以 warn 提示"画的是链不是环"。
    var rw = ringClosureSuspect(smiles, inf0.graph)
    var au = auditMolecule(inf0, label, stated, !!lib, { bigRing: !!rw })
    // v1.13.0：阻断级问题不再出图。错的结构画得越漂亮，越容易被当成正确答案。
    var fm = firstFail(au.findings)
    if (fm) {
      failed.push({ smiles: smiles, label: label, reason: fm })
      continue
    }
    var warns = []
    for (var q0 = 0; q0 < au.findings.length; q0++) {
      if (au.findings[q0].level === 'warn') warns.push(au.findings[q0].msg)
    }
    if (rw) warns.push(rw)
    for (var q1 = 0; q1 < warns.length; q1++) {
      var msg = warns[q1]
      if (label) msg = label + '：' + msg
      if (issues.indexOf(msg) < 0) issues.push(msg)
    }
    probe.push({ m: eff, atoms: inf0.atoms || 0, info: inf0, audit: au })
  }
  if (!probe.length) {
    return { rows: [], more: 0, total: 0, valid: [], cols: 1, boxW: BOX.mid.w, boxH: BOX.mid.h, issues: issues, failed: failed }
  }

  var n = probe.length
  var wide = false
  // 原子多的分子在 164px 的三列格里根本看不清标签，直接改成单列大图
  var big = false
  for (var i1 = 0; i1 < n; i1++) {
    if (probe[i1].atoms > 20) big = true
    else if (probe[i1].atoms > 14) wide = true
  }

  // 反应式行（v1.18.8）：全部物质来自同一方程式（都带 eq 标记）时，
  // 按方程式顺序单行排开，物质间插箭头——网格布局看不出谁反应谁生成。
  // 一行最多 4 个物质（4×176 + 3×44 ≈ 836 < 908），超出走「看全部」。
  var eqMode = n >= 2 && n <= 4
  if (eqMode) {
    for (var e0 = 0; e0 < n; e0++) { if (!probe[e0].m.eq) { eqMode = false; break } }
  }
  if (eqMode) {
    var eqRow = []
    for (var e1 = 0; e1 < n; e1++) {
      var ite = probe[e1]
      if (ite.m.eqArrow && eqRow.length) eqRow.push({ arrow: ite.m.eqArrow, cond: ite.m.cond || '' })
      var ieq = infoFor(ite.m.smiles, mode, BOX.eq.w, BOX.eq.h, style) || ite.info
      eqRow.push({
        uri: ieq.uri,
        label: ite.m.label || '',
        smiles: ite.m.smiles,
        st: 'width: ' + ieq.w + 'px; height: ' + ieq.h + 'px;'
      })
    }
    var eqValid = []
    for (var e2 = 0; e2 < n; e2++) eqValid.push(probe[e2].m)
    return { rows: [eqRow], more: 0, total: n, valid: eqValid, cols: n, boxW: BOX.eq.w, boxH: BOX.eq.h, issues: issues, failed: failed }
  }

  var shown = probe.slice(0, inline)
  var cols = shown.length
  if (big || wide) cols = 1        // 中大分子：单列占满卡片，避免并排挤压
  if (cols > 3) cols = 3
  // 电子式的圆点比键线占地方，两列以上字会糊在一起
  if (isLewis && cols > 2) cols = 2

  // 单列框按复杂度分级。高度上限是硬约束：936x280 屏上顶栏约 58px、AI 头约 25px、
  // 输入栏约 60px，消息区只剩约 135px。以前的 860x180 / 860x230 图卡把分子下半
  // （常常正好是苯环）推到输入栏以下——截图看起来像「环上半丢失」，实际是被挡住。
  // 真机 A/B 探针确认：SVG 的 line/path 全部正常渲染，纯粹是图卡太高。
  // 宽度继续给足（分子横向铺开），高度一律压到 110 以内，保证整图一屏可见。
  var boxH = BOX.small.h
  var boxW = BOX.small.w
  if (cols === 1) {
    if (big) { boxW = BOX.big.w; boxH = BOX.big.h }         // >20 原子：宽图 + 受限高度
    else if (wide) { boxW = BOX.wide.w; boxH = BOX.wide.h }  // >14 原子
    else { boxW = BOX.mid.w; boxH = BOX.mid.h }              // 小分子
  } else if (cols === 2) {
    boxW = BOX.two.w
    boxH = BOX.two.h
  }
  // 下面还要放一个「看全部」按钮，图压扁一点点
  if (n > shown.length) boxH = boxH - 10

  var rows = []
  for (var r0 = 0; r0 < shown.length; r0 += cols) {
    var row = []
    for (var c0 = r0; c0 < r0 + cols && c0 < shown.length; c0++) {
      var it = shown[c0]
      var info = infoFor(it.m.smiles, mode, boxW, boxH, style) || it.info
      row.push({
        uri: info.uri,
        label: it.m.label || '',
        // 带上 SMILES：点击内联图时用来打开单分子大图（放大/恢复原状）
        smiles: it.m.smiles,
        st: 'width: ' + info.w + 'px; height: ' + info.h + 'px;'
      })
    }
    rows.push(row)
  }
  var valid = []
  for (var v0 = 0; v0 < probe.length; v0++) valid.push(probe[v0].m)
  return {
    rows: rows,
    more: n - shown.length,
    total: n,
    valid: valid,
    cols: cols,
    boxW: boxW,
    boxH: boxH,
    issues: issues,
    failed: failed
  }
}

/** 打开「全部结构」大图页：写文件 → 跳页。chat / history 共用 */
export async function openMolsView(fs, falcon, list) {
  if (!list || !list.length) return false
  try { await fs.writeFile('/userdisk/penai_mols.json', JSON.stringify(list)) } catch (e) {}
  try { falcon.navTo('mols', {}) } catch (e2) { return false }
  return true
}

