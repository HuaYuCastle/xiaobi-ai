// 分式识别测试
//
// 这个模块的失败模式是"误判"：把 TCP/IP、日期、URL 当成分数后，
// 正文会被拆成竖排的分子分母，读起来比不转换更糟。所以用例里一半是反例。
//
// 用法：node penai/tools/tests/frac_test.mjs
import fs from 'fs'
import path from 'path'
import vm from 'vm'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const SRC = path.resolve(__dirname, '../../src/utils/frac.js')

let fail = 0
const ok = (cond, msg) => {
  if (cond) console.log('ok    ' + msg)
  else { fail++; console.log('FAIL  ' + msg) }
}

// frac.js 是 ESM，项目没有 type:module；在 vm 里剥掉 export 直接跑
const src = fs.readFileSync(SRC, 'utf8')
  .replace(/export\s+function/g, 'function')
  .split('\n')
  .filter((l) => l.indexOf('export default') !== 0)
  .join('\n')
const ctx = {}
vm.createContext(ctx)
vm.runInContext(src + '\nthis.parseFracLine = parseFracLine;', ctx)
const parse = ctx.parseFracLine

const fracs = (segs) => (segs || []).filter((s) => s.k === 'f')

// ---- 正例：应该竖排 ----
let r = parse('1/2')
ok(fracs(r).length === 1 && fracs(r)[0].num === '1' && fracs(r)[0].den === '2', '1/2 → 1 竖排 2')

r = parse('所以答案是1/2。')
ok(fracs(r).length === 1, '句中 1/2 识别为分式')
ok(r[0].k === 't' && r[0].s === '所以答案是', '前半句保留为文本')
ok(r[r.length - 1].k === 't' && r[r.length - 1].s === '。', '句号留在文本段')

r = parse('sin x+log₁₀(x)/cos x')
ok(fracs(r).length === 1, '整行复杂分式识别')
ok(fracs(r)[0].num === 'sin x+log₁₀(x)' && fracs(r)[0].den === 'cos x',
  '分子分母切分正确（' + (fracs(r)[0] || {}).num + ' / ' + (fracs(r)[0] || {}).den + '）')

r = parse('(a+b)/(c+d)')
ok(fracs(r).length === 1 && fracs(r)[0].num === 'a+b' && fracs(r)[0].den === 'c+d',
  '括号组作为分子分母，外层括号被横线取代（' + (fracs(r)[0] || {}).num + ' / ' + (fracs(r)[0] || {}).den + '）')

r = parse('x/y')
ok(fracs(r).length === 1, '单字母 x/y 也竖排')

r = parse('½')
ok(fracs(r).length === 1 && fracs(r)[0].num === '1' && fracs(r)[0].den === '2',
  'Unicode ½ 还原成 1 竖排 2')

r = parse('概率约为 3/4 左右')
ok(fracs(r).length === 1, '句中 3/4 识别')

// ---- 反例：必须原样保留 ----
const keep = ['TCP/IP', 'https://a.com/b', '2026/11/19', 'km/h', '100km/h', 'W/Hz', 'and/or', '1/2/3']
for (const t of keep) {
  ok(parse(t) === null, '不误判：' + t)
}

r = parse('A/B 测试怎么做')
ok(fracs(r).length === 0, '中文里的 A/B 术语不误判')

r = parse('访问 https://a.com/x/y 看看')
ok(fracs(r).length === 0, 'URL 里的斜杠不当作分式')

// ---- 结构约束 ----
r = parse('1/2')
ok(typeof fracs(r)[0].w === 'number' && fracs(r)[0].w >= 22, '分式带横线宽度 w')
ok(parse('没有分数的普通一句话') === null, '无斜杠直接返回 null')
ok(parse('') === null && parse(null) === null, '空输入安全')

// ---- 物理表达式 ----
// 物理的坑和数学不同：单位写成 m/s（不是分式）、公式写成 a=F/m（是分式）、
// 复合下标 F_net、整行公式里只有一个分数要竖排。这几条错一个就会被客户看到。

r = parse('速度 v=s/t')
ok(fracs(r).length === 1 && fracs(r)[0].num === 's', '中文公式行 v=s/t 竖排（等号给语境）')

r = parse('密度 ρ=m/V')
ok(fracs(r).length === 1, 'ρ=m/V 竖排')

r = parse('欧姆定律 R=U/I')
ok(fracs(r).length === 1, 'R=U/I 竖排')

r = parse('a=F/m 单位 m/s²')
ok(fracs(r).length === 1 && fracs(r)[0].num === 'F',
  '同一行里公式右边转、后面的单位不转（分式数 ' + fracs(r).length + '）')

r = parse('Eₖ=1/2mv²')
ok(fracs(r).length === 1 && fracs(r)[0].num === '1' && fracs(r)[0].den === '2',
  'Eₖ=1/2mv² 只竖排 1/2，不把整行当分数')

r = parse('Δx=v₀t+1/2at²')
ok(fracs(r).length === 1, '多分式公式行只认真正的分数')

// ---- 单位必须原样保留 ----
const units = ['m/s', 'N/m', 'J/K', 'm/s²', 'kg·m/s²', 'km/h', 'W/Hz']
for (const t of units) ok(parse(t) === null, '单位不误判：' + t)

// ---- 根式 ----
r = parse('v=√(2gh)')
ok(r && r.length === 2 && r[0].k === 't' && r[1].k === 'r' && r[1].body === '2gh',
  'v=√(2gh) 产出根式段（' + JSON.stringify(r && r.map((x) => x.k)) + '）')
ok(r && r[1].w >= 22, '根式带上横线宽度 w')

r = parse('√(3) 加 1/2')
ok(r && r.length === 3 && r[0].k === 'r' && r[2].k === 'f', '根号与分式可在同一行混排')

r = parse('T=2π√(l/g)')
ok(r && r.some((x) => x.k === 'r' && x.body === 'l/g'), '根号内保持原文，不嵌竖排')

// ---- 矢量：字母 + U+20D7 组合箭头 → 结构，页面自己画（该字形在笔端字体里缺失）----
const VEC = String.fromCharCode(0x20d7)
r = parse('F' + VEC + '=ma' + VEC)
ok(r && r.length === 3 && r[0].k === 'v' && r[0].body === 'F' && r[2].k === 'v',
  '矢量识别为结构段（' + JSON.stringify(r && r.map((x) => x.k)) + '）')
ok((parse('速度 v' + VEC + '=v0') || []).some(function (x) { return x.k === 'v' }), '中文行里的矢量也能识别')

// ---- v1.12.0：括号配对扫描（旧词法漏判的四类 + 分式方程）----
// 客户反馈"只有一部分分式是竖排"，根因就是下面前四条：嵌套括号、方括号、
// 乘积分子、根号分子。每条都锁死，避免以后改回窄词法。
r = parse('x = (-b±√(b²-4ac))/(2a)')
ok(fracs(r).length === 1, '求根公式（嵌套括号）竖排')
ok(fracs(r)[0] && fracs(r)[0].num === '-b±√(b²-4ac)' && fracs(r)[0].den === '2a',
  '求根公式分子分母正确（' + (fracs(r)[0] || {}).num + ' / ' + (fracs(r)[0] || {}).den + '）')

r = parse('x = [-b±√(b²-4ac)]/(2a)')
ok(fracs(r).length === 1, '求根公式（方括号写法）竖排')
ok(fracs(r)[0] && fracs(r)[0].num === '-b±√(b²-4ac)', '方括号作为分组被剥掉')

r = parse('(3x+2)(x+2)/[(x-1)(x²-1)]')
ok(fracs(r).length === 1 && fracs(r)[0].num === '(3x+2)(x+2)',
  '乘积分子完整（' + (fracs(r)[0] || {}).num + '）')
ok(fracs(r)[0] && fracs(r)[0].den === '(x-1)(x²-1)', '方括号分母去掉外层方括号')

r = parse('√(3)/2')
ok(fracs(r).length === 1 && fracs(r)[0].num === '√(3)', '根号分子竖排（√(3)/2）')

r = parse('1/[n(n+1)]')
ok(fracs(r).length === 1 && fracs(r)[0].den === 'n(n+1)', '分母方括号 + 嵌套括号')

r = parse('(2x+1)/3 - (x-1)/2 = 1')
ok(fracs(r).length === 2, '分式方程去分母前：两个分式都竖排')

r = parse('x/(x-1) - 2 = 3/(x+1)')
ok(fracs(r).length === 2, '分式方程原式：两个分式都竖排')

r = parse("f'(x) = 3x²/4 + x/2")
ok(fracs(r).length === 2, '带等号的幂分子与单字母分母都竖排')

r = parse('所以 y = 2x/3 + 1/4')
ok(fracs(r).length === 2, '带等号的系数分子竖排')

r = parse('S = (a+b)h/2')
ok(fracs(r).length === 1 && fracs(r)[0].den === '2', '梯形面积：括号组后接字母仍是一个分子')

r = parse('V = (1/3)πr²h')
ok(fracs(r).length === 1, '圆锥体积：括号内的分数识别')

r = parse('1/R = 1/R₁ + 1/R₂')
ok(fracs(r).length === 3, '并联电阻：三个分式全竖排')

r = parse('tanθ = (v₀sinθ)/(v₀cosθ)')
ok(fracs(r).length === 1, '物理分式：希腊字母参与原子')

r = parse('a = (v-v₀)/t')
ok(fracs(r).length === 1, '加速度定义式竖排')

r = parse('x₁ = (-b+√Δ)/(2a)，x₂ = (-b-√Δ)/(2a)')
ok(fracs(r).length === 2, '一行两个求根公式都竖排')

r = parse('x = 1/(√3-1)')
ok(fracs(r).length === 1, '分母含根号（无括号形式）')

// ---- v1.12.0 反例：放宽原子后仍不得误判 ----
const keep2 = [
  '2026/11/19 下午', '/data/config.json', 'http://x.cn/a/b/c',
  '60m/s', 'mol/L', 'kg·m/s²', '16:9', 'a/b/c', 'C1CCCCC1', 'c1ccccc1O',
  'TCP/IP 协议栈'
]
for (const t of keep2) {
  const rr = parse(t)
  const nf = rr ? (rr.filter((x) => x.k === 'f').length) : 0
  ok(nf === 0, '放宽后不误判：' + t + (nf ? '（误判 ' + nf + ' 处）' : ''))
}

// 根号内部不参与分式扫描：√(l/g) 里的斜杠是根号内容
r = parse('T=2π√(l/g)')
ok(r && r.some((x) => x.k === 'r' && x.body === 'l/g'), '根号内斜杠不被当作分式')

// ---- 界面接入（改坏了不会报错，只会退回斜线显示）----
// v1.17 起分行管线抽到 utils/lines.js，chat.vue 与 history.vue 共用
const vue = fs.readFileSync(path.resolve(__dirname, '../../src/pages/chat/chat.vue'), 'utf8')
const linesJs = fs.readFileSync(path.resolve(__dirname, '../../src/utils/lines.js'), 'utf8')
ok(/import \{ parseFracLine \} from '\.\/frac\.js'/.test(linesJs), 'lines.js 引入 parseFracLine')
ok(/import \{[^}]*wrapText[^}]*\} from '\.\.\/\.\.\/utils\/lines\.js'/.test(vue), 'chat.vue 走共享 lines.js 管线')
ok(/ln\.frac/.test(vue), '模板按 ln.frac 分流')
ok(/fracBar\(sg\)/.test(vue), '有分式横线样式方法')
ok(/radBar\(sg\)/.test(vue), '有根号上横线样式方法')
ok(/sg\.k === 'r'/.test(vue), '模板渲染根号段')
ok(/sg\.k === 'v'/.test(vue), '模板渲染矢量段')
ok(/parseFracLine\(line\)/.test(linesJs), '折行前先判断分式，避免把分子分母切开')

console.log(fail === 0 ? 'OK  frac_test 全部通过' : 'FAIL ' + fail + ' 项')
process.exit(fail === 0 ? 0 : 1)
