/* 同分异构体枚举（v1.18.2）
 *
 * 教学场景：学生问「C5H12 有几种同分异构体」，模型容易漏答或重复。
 * 这里枚举出全部结构异构体（不含顺反立体），用于核对模型的答案并补缺。
 *
 * 算法：
 *   烷基 = 根树（根度 ≤ 3，其余 ≤ 4），按「根 + 非增序子树」生成，每个
 *   多重集恰好生成一次；烷烃 = 烷基挂 H 后按「全根最小 canonical」去重。
 *   烯/炔/二烯 = 烷烃骨架上选边升键级（价态 ≤ 4 校验）后去重。
 *   环烷 = 环长 k + 环上挂烷基，按（根×方向）最小串去重。
 *
 * 输出：每个异构体 { smiles, name }，name 为中文系统命名。
 */
import { inspectSmiles } from './mol.js'
import { graphsIsomorphic } from './vf2.js'

/* ---------------- 图表示与 canonical ---------------- */

/* tree: { n, adj: [[j,...]] } */
function treeCanonical(t, root, parent) {
  // 有根树的 canonical 串：'C' + 子树串按字典序加括号
  var kids = []
  for (var k = 0; k < t.adj[root].length; k++) {
    var to = t.adj[root][k]
    if (to === parent) continue
    kids.push(treeCanonical(t, to, root))
  }
  kids.sort()
  var s = 'C'
  for (var q = 0; q < kids.length; q++) s += '(' + kids[q] + ')'
  return s
}

/* 无根树 canonical：对所有根取最小 rooted canonical。
 * 这是树的标准完整不变量：两树同构 ⇔ 最小串相等。 */
function unrootedCanonical(t) {
  var best = null
  for (var r = 0; r < t.n; r++) {
    var s = treeCanonical(t, r, -1)
    if (best === null || s < best) best = s
  }
  return best
}

/* ---------------- 烷基枚举 ---------------- */

var ALKYL_MEMO = {}

/* CkH(2k+1) 烷基的 canonical 串数组（根 = 连接点，根度 ≤ 3）。
 * 生成规则：根 + 1~3 个子烷基，parts 非增、串也非增 → 每个多重集恰好一次。 */
function alkylForms(k) {
  if (ALKYL_MEMO[k]) return ALKYL_MEMO[k]
  if (k === 1) { ALKYL_MEMO[1] = ['C']; return ALKYL_MEMO[1] }
  var res = []
  var m = k - 1
  function build(parts, idx, chosen) {
    if (idx === parts.length) {
      var s = 'C'
      for (var q = 0; q < chosen.length; q++) s += '(' + chosen[q] + ')'
      res[s] = 1
      return
    }
    var cand = alkylForms(parts[idx])
    for (var i = 0; i < cand.length; i++) {
      if (chosen.length && cand[i] > chosen[chosen.length - 1]) continue
      chosen.push(cand[i])
      build(parts, idx + 1, chosen)
      chosen.pop()
    }
  }
  // parts：m 的非增划分，1~3 段
  for (var a = m; a >= 1; a--) {
    var rem = m - a
    if (rem === 0) build([a], 0, [])
    else for (var b = Math.min(a, rem); b >= 1; b--) {
      var c = rem - b
      if (c > b) continue
      if (c === 0) build([a, b], 0, [])
      else build([a, b, c], 0, [])
    }
  }
  var out = []
  for (var key in res) out.push(key)
  out.sort()
  ALKYL_MEMO[k] = out
  return out
}

/* ---------------- 树 ↔ SMILES ---------------- */

/* 从 adjacency + 双/三键列表发 SMILES（环外树，无环） */
function treeToSmiles(n, adj, orders) {
  // orders: {i-j: 2 or 3}（键 i<j）
  var visited = []
  for (var i = 0; i < n; i++) visited.push(false)
  function emit(v, parent) {
    var kids = []
    for (var k = 0; k < adj[v].length; k++) {
      var to = adj[v][k]
      if (to === parent) continue
      kids.push(to)
    }
    // 分支按「子树大小」排序不稳定也无妨；用编号排序保证确定性
    kids.sort(function (x, y) { return x - y })
    var s = 'C'
    var a = v < kids.length ? 0 : 0
    void a
    for (var q = 0; q < kids.length; q++) {
      var to2 = kids[q]
      var key = v < to2 ? v + '-' + to2 : to2 + '-' + v
      var bo = orders[key] || 1
      var sub = emit(to2, v)
      var body = (bo === 2 ? '=' : bo === 3 ? '#' : '') + sub
      if (q === kids.length - 1) s += body
      else s += '(' + body + ')'
    }
    return s
  }
  return emit(0, -1)
}

/* ---------------- 烷烃枚举 ---------------- */

/* 返回 [{ smiles, name }]；n ≤ 8 */
export function alkaneIsomers(n) {
  if (n < 1 || n > 8) return []
  var forms = alkylForms(n)
  // 烷基挂 H 即烷烃；同一烷烃会因「选不同叶子当根」重复出现，
  // 用无根 canonical 去重。
  var seen = {}
  var out = []
  for (var i = 0; i < forms.length; i++) {
    var t = formToTree(forms[i])
    var ck = unrootedCanonical(t)
    if (seen[ck]) continue
    seen[ck] = 1
    out.push(treeInfo(t))
  }
  for (var q = 0; q < out.length; q++) out[q].name = alkaneName(out[q])
  return out
}

/* 调试用：暴露内部枚举（测试核对去重用） */
export function debugForms(n) { return alkylForms(n).map(function (f) { return { form: f, tree: formToTree(f), key: unrootedCanonical(formToTree(f)) } }) }
export function debugCanonical(t, orders) { return canonicalWithOrders(t, orders) }

/* canonical 串 → 树（邻接） */
function formToTree(form) {
  // form: 'C(...)C(...)' 嵌套
  var nodes = []
  function parse(s, pos, parent) {
    var idx = nodes.length
    nodes.push({ parent: parent, kids: [] })
    if (parent >= 0) nodes[parent].kids.push(idx)
    pos++ // 跳过 'C'
    while (s.charAt(pos) === '(') {
      pos++
      var r = parse(s, pos, idx)
      pos = r
      if (s.charAt(pos) === ')') pos++
    }
    return pos
  }
  parse(form, 0, -1)
  var adj = []
  for (var i = 0; i < nodes.length; i++) adj.push([])
  for (var j = 0; j < nodes.length; j++) {
    for (var q = 0; q < nodes[j].kids.length; q++) {
      adj[j].push(nodes[j].kids[q])
      adj[nodes[j].kids[q]].push(j)
    }
  }
  return { n: nodes.length, adj: adj }
}

function treeInfo(t) {
  var orders = {}
  var smiles = treeToSmiles(t.n, t.adj, orders)
  return { smiles: smiles, t: t, orders: orders }
}

/* ---------------- 烯烃 / 炔烃 / 二烯（骨架选边升键级） ---------------- */

function unsaturateIsomers(n, kind) {
  // kind: 'ene'(1 双键) / 'yne'(1 叁键) / 'diene'(2 双键)
  if (n < (kind === 'ene' ? 2 : kind === 'yne' ? 2 : 3)) return []
  var alkanes = alkaneIsomers(n)
  var seen = {}
  var out = []
  for (var i = 0; i < alkanes.length; i++) {
    var t = alkanes[i].t
    var edges = []
    for (var a = 0; a < t.n; a++) {
      for (var b = 0; b < t.adj[a].length; b++) {
        var to = t.adj[a][b]
        if (to > a) edges.push([a, to])
      }
    }
    var need = kind === 'diene' ? 2 : 1
    var chosen = []
    function pick(start, usedValence) {
      if (chosen.length === need) {
        var orders = {}
        for (var q = 0; q < chosen.length; q++) {
          var e = chosen[q]
          var key = e[0] < e[1] ? e[0] + '-' + e[1] : e[1] + '-' + e[0]
          orders[key] = kind === 'yne' ? 3 : 2
        }
        // 价态校验：每碳 used = Σ键级 ≤ 4
        var val = []
        for (var v = 0; v < t.n; v++) val.push(0)
        for (var b2 = 0; b2 < t.n; b2++) {
          for (var c = 0; c < t.adj[b2].length; c++) {
            var to2 = t.adj[b2][c]
            var key2 = b2 < to2 ? b2 + '-' + to2 : to2 + '-' + b2
            val[b2] += orders[key2] || 1
          }
        }
        for (var v3 = 0; v3 < t.n; v3++) if (val[v3] > 4) return
        // canonical（带键级的树 canonical：把键级写进串）
        var ck = canonicalWithOrders(t, orders)
        if (seen[ck]) return
        seen[ck] = 1
        var sm = treeToSmiles(t.n, t.adj, orders)
        out.push({ smiles: sm, t: t, orders: orders })
        return
      }
      for (var e2 = start; e2 < edges.length; e2++) {
        var ed = edges[e2]
        // 端点价态：树度 + 升级后的额外 1（双）或 2（叁）
        var extra = kind === 'yne' ? 2 : 1
        if ((t.adj[ed[0]].length + extra) > 4 || (t.adj[ed[1]].length + extra) > 4) continue
        chosen.push(ed)
        pick(e2 + 1, usedValence)
        chosen.pop()
      }
    }
    pick(0, 0)
  }
  for (var w = 0; w < out.length; w++) out[w].name = unsatName(out[w], kind)
  return out
}

function canonicalWithOrders(t, orders) {
  // 树 canonical，子树串前带与父的键级。排序键必须含键级前缀，
  // 否则「等串不同级」的子节点排序不稳定，min-over-roots 不再是完整不变量。
  function rec(v, parent) {
    var kids = []
    for (var k = 0; k < t.adj[v].length; k++) {
      var to = t.adj[v][k]
      if (to === parent) continue
      var key = v < to ? v + '-' + to : to + '-' + v
      var o = orders[key] || 1
      var s = rec(to, v)
      var pre = o === 2 ? '=' : o === 3 ? '#' : ''
      kids.push({ pre: pre, s: s, token: pre + s })
    }
    kids.sort(function (x, y) { return x.token < y.token ? -1 : x.token > y.token ? 1 : 0 })
    var s2 = 'C'
    for (var q = 0; q < kids.length; q++) s2 += '(' + kids[q].token + ')'
    return s2
  }
  // 双重心处理简化：枚举所有根取最小（树小，代价可忽略）
  var best = null
  for (var r = 0; r < t.n; r++) {
    var s3 = rec(r, -1)
    if (best === null || s3 < best) best = s3
  }
  return best
}

export function alkeneIsomers(n) {
  if (n < 2 || n > 6) return []
  return unsaturateIsomers(n, 'ene')
}

export function alkyneIsomers(n) {
  if (n < 2 || n > 6) return []
  return unsaturateIsomers(n, 'yne')
}

export function dieneIsomers(n) {
  if (n < 3 || n > 6) return []
  return unsaturateIsomers(n, 'diene')
}

/* ---------------- 环烷烃（CnH2n，n ≤ 5） ----------------
 * 环上每个碳可挂 0~2 个取代基（1,1-二甲基环丙烷这类），取代基为直链
 * （甲基/乙基；n ≤ 5 时 extra ≤ 2 不会出现支链取代基）。 */

export function cycloalkaneIsomers(n) {
  if (n < 3 || n > 5) return []
  var seen = {}
  var out = []
  for (var k = 3; k <= n; k++) {
    var extra = n - k
    // 每个位置的取代基大小列表（非增，如 [1,1] 表示同碳两个甲基）
    assign(0, [])
  }
  function assign(pos, chosen) {
    if (pos === k) {
      var sum = 0
      for (var q = 0; q < chosen.length; q++) {
        for (var w = 0; w < chosen[q].length; w++) sum += chosen[q][w]
      }
      if (sum !== extra) return
      var g = buildCycle(k, chosen)
      var ck = cycleCanonical(g)
      if (seen[ck]) return
      seen[ck] = 1
      out.push(g)
      return
    }
    // 位置 pos 的取代基组合：[]、[1]、[2]、[1,1]（extra ≥ 2 时）
    var opts = [[]]
    if (extra >= 1) opts.push([1])
    if (extra >= 2) { opts.push([2]); opts.push([1, 1]) }
    for (var o = 0; o < opts.length; o++) assign(pos + 1, chosen.concat([opts[o]]))
  }
  for (var w = 0; w < out.length; w++) {
    out[w] = cycleInfo(out[w])
    out[w].name = cycloName(out[w])
  }
  return out
}

function buildCycle(k, lists) {
  // 环 k 个碳；lists[i] = 该位置取代基大小数组（[]=无）
  var adj = []
  var i
  var total = k
  for (i = 0; i < k; i++) total += lists[i].length ? lists[i].reduce(function (a, b) { return a + b }, 0) : 0
  for (i = 0; i < total; i++) adj.push([])
  for (i = 0; i < k; i++) {
    adj[i].push((i + 1) % k)
    adj[(i + 1) % k].push(i)
  }
  var next = k
  for (i = 0; i < k; i++) {
    for (var s = 0; s < lists[i].length; s++) {
      var sz = lists[i][s]
      var prev = i
      for (var q = 0; q < sz; q++) {
        adj[prev].push(next)
        adj[next].push(prev)
        prev = next
        next++
      }
    }
  }
  return { n: next, adj: adj, ring: k, lists: lists }
}

function cycleCanonical(g) {
  // 环 + 取代基：对（根环原子 × 方向）取最小串，环串含每位置的取代基树串
  var best = null
  for (var r = 0; r < g.ring; r++) {
    for (var dir = 0; dir < 2; dir++) {
      var s = 'R' + g.ring + ':'
      for (var step = 0; step < g.ring; step++) {
        var pos = dir === 0 ? (r + step) % g.ring : (r - step + g.ring) % g.ring
        var subs = []
        for (var q = 0; q < g.adj[pos].length; q++) {
          var to = g.adj[pos][q]
          if (to === (pos + 1) % g.ring || to === (pos - 1 + g.ring) % g.ring) continue
          subs.push(treeCanonFrom(g, to, pos))
        }
        subs.sort()
        for (var w = 0; w < subs.length; w++) s += '[' + subs[w] + ']'
        s += '|'
      }
      if (best === null || s < best) best = s
    }
  }
  return best
}

/* 从 attach 出发的取代基树 canonical（parent = 环原子） */
function treeCanonFrom(g, v, parent) {
  var kids = []
  for (var k = 0; k < g.adj[v].length; k++) {
    var to = g.adj[v][k]
    if (to === parent) continue
    kids.push(treeCanonFrom(g, to, v))
  }
  kids.sort()
  var s = 'C'
  for (var q = 0; q < kids.length; q++) s += '(' + kids[q] + ')'
  return s
}

function cycleInfo(g) {
  return { smiles: cycleToSmiles(g), g: g, orders: {} }
}

function cycleToSmiles(g) {
  var k = g.ring
  var s = ''
  for (var i = 0; i < k; i++) {
    var branches = []
    for (var q = 0; q < g.adj[i].length; q++) {
      var to = g.adj[i][q]
      if (to === (i + 1) % k || to === (i - 1 + k) % k) continue
      branches.push(chainSmiles(g, to, i))
    }
    branches.sort()
    var b = ''
    for (var w = 0; w < branches.length; w++) b += '(' + branches[w] + ')'
    // 首原子带环开数字，末原子带环闭数字：C1CC1
    s += 'C' + (i === 0 ? '1' : '') + b
  }
  return s + '1'
}

function chainSmiles(g, start, parent) {
  var cur = start
  var s = 'C'
  var prev = parent
  var guard = 0
  while (guard++ < 8) {
    var nxt = -1
    for (var q = 0; q < g.adj[cur].length; q++) {
      var to = g.adj[cur][q]
      if (to === prev || to < g.ring) continue
      nxt = to
      break
    }
    if (nxt < 0) break
    s += 'C'
    prev = cur
    cur = nxt
  }
  return s
}

/* ---------------- 命名 ---------------- */

var GAN_NAME = ['', '甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸']
var ALKYL_NAME = { 1: '甲基', 2: '乙基', 3: '丙基', 4: '丁基' }

function longestChain(t) {
  // 两次 BFS 求最长链端点
  function bfs(src) {
    var dist = []
    var prev = []
    for (var i = 0; i < t.n; i++) { dist.push(-1); prev.push(-1) }
    dist[src] = 0
    var q = [src]
    var head = 0
    var far = src
    while (head < q.length) {
      var v = q[head++]
      for (var k = 0; k < t.adj[v].length; k++) {
        var to = t.adj[v][k]
        if (dist[to] < 0) { dist[to] = dist[v] + 1; prev[to] = v; q.push(to); if (dist[to] > dist[far]) far = to }
      }
    }
    return { dist: dist, prev: prev, far: far }
  }
  var r1 = bfs(0)
  var r2 = bfs(r1.far)
  // 回溯路径
  var path = []
  var cur = r2.far
  while (cur >= 0) { path.push(cur); cur = r2.prev[cur] }
  return path
}

function alkaneName(info) {
  var t = info.t
  if (t.n === 1) return '甲烷'
  var path = longestChain(t)
  // 编号从两端各算一遍，取代基定位序列小者优先（2-甲基丁烷 vs 3-甲基丁烷）
  function build(rev) {
    var onPath = {}
    var L = path.length
    for (var i = 0; i < L; i++) onPath[rev ? path[L - 1 - i] : path[i]] = i + 1
    var subs = {}
    for (var v = 0; v < t.n; v++) {
      if (onPath[v]) continue
      var attach = -1
      for (var k = 0; k < t.adj[v].length; k++) {
        if (onPath[t.adj[v][k]]) { attach = t.adj[v][k]; break }
      }
      if (attach < 0) continue
      var size = branchSize(t, v, onPath)
      var key = onPath[attach] + '-' + size
      subs[key] = (subs[key] || 0) + 1
    }
    return subs
  }
  var s1 = build(false)
  var s2 = build(true)
  function seqOf(subs) {
    var ks = []
    for (var kk in subs) ks.push(parseInt(kk, 10))
    ks.sort(function (x, y) { return x - y })
    return ks.join(',')
  }
  var subs = seqOf(s2) < seqOf(s1) ? s2 : s1
  // 组装：2-甲基丁烷 / 2,2-二甲基丙烷
  var keys = []
  for (var key2 in subs) keys.push(key2)
  keys.sort(function (x, y) {
    var a = parseInt(x, 10), b = parseInt(y, 10)
    return a - b
  })
  var name = ''
  for (var q = 0; q < keys.length; q++) {
    var parts = keys[q].split('-')
    var loc2 = parseInt(parts[0], 10)
    var sz = parseInt(parts[1], 10)
    var cnt = subs[keys[q]]
    name += locRepeat(loc2, cnt) + '-' + numCN(cnt) + ALKYL_NAME[sz]
  }
  name += GAN_NAME[path.length] + '烷'
  return name
}

function branchSize(t, start, exclude) {
  // start 不在链上；数它所在分支的大小
  var seen = {}
  var q = [start]
  seen[start] = 1
  var head = 0
  var cnt = 0
  while (head < q.length) {
    var v = q[head++]
    cnt++
    for (var k = 0; k < t.adj[v].length; k++) {
      var to = t.adj[v][k]
      if (seen[to] || exclude[to]) continue
      seen[to] = 1
      q.push(to)
    }
  }
  return cnt
}

function numCN(x) { return x === 1 ? '' : x === 2 ? '二' : x === 3 ? '三' : x === 4 ? '四' : String(x) }
function locRepeat(loc, cnt) {
  var out = []
  for (var i = 0; i < cnt; i++) out.push(loc)
  return out.join(',')
}

function unsatName(info, kind) {
  var t = info.t
  var orders = info.orders
  var multi = []
  for (var key in orders) {
    if (orders[key] >= 2) {
      var pp = key.split('-')
      multi.push([parseInt(pp[0], 10), parseInt(pp[1], 10), orders[key]])
    }
  }
  // 主链 = 包含全部多重键的最长简单路径（枚举全部点对路径，n ≤ 6 很快）
  var best = null
  for (var s0 = 0; s0 < t.n; s0++) {
    var visited = []
    for (var v0 = 0; v0 < t.n; v0++) visited.push(false)
    visited[s0] = true
    dfsPath([s0], visited)
  }
  function dfsPath(path, visited) {
    var ok = true
    for (var m = 0; m < multi.length; m++) {
      var a = multi[m][0], b = multi[m][1]
      var hit = false
      for (var i = 0; i + 1 < path.length; i++) {
        if ((path[i] === a && path[i + 1] === b) || (path[i] === b && path[i + 1] === a)) { hit = true; break }
      }
      if (!hit) { ok = false; break }
    }
    if (ok) {
      if (best === null || path.length > best.length ||
        (path.length === best.length && pathKey(path) < bestKey())) { best = path.slice() }
    }
    var last = path[path.length - 1]
    for (var k = 0; k < t.adj[last].length; k++) {
      var to = t.adj[last][k]
      if (visited[to]) continue
      visited[to] = true
      path.push(to)
      dfsPath(path, visited)
      path.pop()
      visited[to] = false
    }
  }
  function pathKey(p) { return p.join(',') }
  function bestKey() { return best ? best.join(',') : '' }
  var path = best
  // 编号：从两端各算一遍，多重键定位向量小者优先，其次取代基定位
  function numbering(rev) {
    var pos = {}
    var L = path.length
    for (var i = 0; i < L; i++) pos[rev ? path[L - 1 - i] : path[i]] = i + 1
    var locs = []
    for (var m2 = 0; m2 < multi.length; m2++) {
      locs.push(Math.min(pos[multi[m2][0]], pos[multi[m2][1]]))
    }
    locs.sort(function (x, y) { return x - y })
    var subs = {}
    for (var v = 0; v < t.n; v++) {
      if (pos[v]) continue
      var attach = -1
      for (var k = 0; k < t.adj[v].length; k++) {
        if (pos[t.adj[v][k]]) { attach = t.adj[v][k]; break }
      }
      if (attach < 0) continue
      var size = branchSize(t, v, pos)
      var key2 = pos[attach] + '-' + size
      subs[key2] = (subs[key2] || 0) + 1
    }
    return { locs: locs, subs: subs }
  }
  var n1 = numbering(false)
  var n2 = numbering(true)
  var pick = n1
  if (n2.locs.join() < n1.locs.join()) pick = n2
  else if (n2.locs.join() === n1.locs.join() && subsKey(n2) < subsKey(n1)) pick = n2
  function subsKey(nn) {
    var ks = []
    for (var kk in nn.subs) ks.push(kk)
    ks.sort()
    return ks.join('|')
  }
  var name = ''
  var keys = []
  for (var key3 in pick.subs) keys.push(key3)
  keys.sort(function (x, y) { return parseInt(x, 10) - parseInt(y, 10) })
  for (var q = 0; q < keys.length; q++) {
    var parts = keys[q].split('-')
    var locN = parseInt(parts[0], 10)
    var szN = parseInt(parts[1], 10)
    var cntN = pick.subs[keys[q]]
    name += locRepeat(locN, cntN) + '-' + numCN(cntN) + ALKYL_NAME[szN]
  }
  var suffix = kind === 'yne' ? '炔' : kind === 'diene' ? '二烯' : '烯'
  if (pick.locs.length) name += pick.locs.join(',') + '-'
  name += GAN_NAME[path.length] + suffix
  return name
}

function cycloName(info) {
  var g = info.g
  var k = g.ring
  // 每个环位置的取代基大小列表
  var posSubs = []
  for (var i = 0; i < k; i++) {
    var list = []
    for (var q = 0; q < g.adj[i].length; q++) {
      var to = g.adj[i][q]
      if (to === (i + 1) % k || to === (i - 1 + k) % k) continue
      list.push(chainLen(g, to, i))
    }
    list.sort(function (x, y) { return y - x })
    posSubs.push(list)
  }
  var any = false
  for (var c = 0; c < k; c++) if (posSubs[c].length) any = true
  if (!any) return '环' + GAN_NAME[k] + '烷'
  // 编号：枚举（起点 × 方向），取代基定位序列最小者优先
  var best = null
  for (var st = 0; st < k; st++) {
    for (var dir = 0; dir < 2; dir++) {
      var seq = []
      for (var step = 0; step < k; step++) {
        var pos = dir === 0 ? (st + step) % k : (st - step + k) % k
        for (var w = 0; w < posSubs[pos].length; w++) seq.push(step + 1)
      }
      seq.sort(function (x, y) { return x - y })
      var sk = seq.join(',')
      if (best === null || sk < best) best = sk
    }
  }
  // 按最优编号组装：同一尺寸的取代基合并定位（1,2-二甲基），总共只有
  // 一个取代基时省略定位（甲基环丙烷）
  for (var st2 = 0; st2 < k; st2++) {
    for (var dir2 = 0; dir2 < 2; dir2++) {
      var seq2 = []
      var entries = []
      for (var step2 = 0; step2 < k; step2++) {
        var pos2 = dir2 === 0 ? (st2 + step2) % k : (st2 - step2 + k) % k
        for (var w2 = 0; w2 < posSubs[pos2].length; w2++) {
          seq2.push(step2 + 1)
          entries.push({ loc: step2 + 1, size: posSubs[pos2][w2] })
        }
      }
      seq2.sort(function (x, y) { return x - y })
      if (seq2.join(',') !== best) continue
      var bySize = {}
      for (var e = 0; e < entries.length; e++) {
        if (!bySize[entries[e].size]) bySize[entries[e].size] = []
        bySize[entries[e].size].push(entries[e].loc)
      }
      var sizes = []
      for (var sz in bySize) sizes.push(parseInt(sz, 10))
      sizes.sort(function (x, y) { return x - y })
      var name = ''
      for (var q = 0; q < sizes.length; q++) {
        var locs = bySize[sizes[q]].sort(function (x, y) { return x - y })
        if (entries.length > 1) name += locs.join(',') + '-'
        name += numCN(bySize[sizes[q]].length) + ALKYL_NAME[sizes[q]]
      }
      return name + '环' + GAN_NAME[k] + '烷'
    }
  }
  return '环' + GAN_NAME[k] + '烷'
}

function chainLen(g, start, parent) {
  var cur = start
  var prev = parent
  var len = 1
  var guard = 0
  while (guard++ < 8) {
    var nxt = -1
    for (var q = 0; q < g.adj[cur].length; q++) {
      var to = g.adj[cur][q]
      if (to === prev || to < g.ring) continue
      nxt = to
      break
    }
    if (nxt < 0) break
    len++
    prev = cur
    cur = nxt
  }
  return len
}

/* ---------------- 总入口 ---------------- */

/* ---------------- 含氧：醇 / 醚（CnH2n+2O） ----------------
 * 完整枚举：醇 = 烷骨架每非等价碳挂 OH；醚 = 烷基两两经 O 桥。
 * 只支持单氧（CnH2n+2O）；CnH2nO（醛/酮/烯醇/环醚混交）不枚举，
 * 因为「共 N 种」的说法会对不上全集。 */

/* 元素感知的树 canonical：全根最小串（完整不变量） */
function graphCanonical(g) {
  function rec(v, parent) {
    var kids = []
    for (var k = 0; k < g.adj[v].length; k++) {
      var to = g.adj[v][k]
      if (to === parent) continue
      kids.push(rec(to, v))
    }
    kids.sort()
    var s = g.atoms[v]
    for (var q = 0; q < kids.length; q++) s += '(' + kids[q] + ')'
    return s
  }
  var best = null
  for (var r = 0; r < g.n; r++) {
    var s2 = rec(r, -1)
    if (best === null || s2 < best) best = s2
  }
  return best
}

function graphSmiles(g) {
  function emit(v, parent) {
    var kids = []
    for (var k = 0; k < g.adj[v].length; k++) {
      var to = g.adj[v][k]
      if (to === parent) continue
      kids.push(to)
    }
    kids.sort(function (x, y) { return x - y })
    var s = g.atoms[v]
    for (var q = 0; q < kids.length; q++) {
      var sub = emit(kids[q], v)
      if (q === kids.length - 1) s += sub
      else s += '(' + sub + ')'
    }
    return s
  }
  return emit(0, -1)
}

/* 烷基 canonical 串 → 中文名（甲/乙/丙/异丙/丁/异丁/仲丁/叔丁） */
function alkylCN(form) {
  var n = 0
  for (var i = 0; i < form.length; i++) if (form.charAt(i) === 'C') n++
  if (n === 1) return '甲'
  if (n === 2) return '乙'
  if (n === 3) return form === 'C(C)(C)' ? '异丙' : '丙'
  if (n === 4) {
    if (form === 'C(C)(C)(C)') return '叔丁'
    if (form === 'C(C(C))(C)') return '仲丁'
    if (form === 'C(C(C)(C))') return '异丁'
    return '丁'
  }
  return null
}

/* 烷基 canonical 串 → 树（复用 formToTree） */
function alkylGraph(form) {
  return formToTree(form)
}

export function alcoholIsomers(n) {
  if (n < 1 || n > 5) return []
  var alkanes = alkaneIsomers(n)   // n 个碳的骨架，一个 H 换成 OH
  var seen = {}
  var out = []
  for (var i = 0; i < alkanes.length; i++) {
    var t = alkanes[i].t
    for (var v = 0; v < t.n; v++) {
      if (t.adj[v].length > 3) continue   // 挂 O 后该碳 ≤ 4 价
      var g = { n: t.n + 1, adj: [], atoms: [] }
      for (var a = 0; a < t.n; a++) {
        g.adj.push(t.adj[a].slice())
        g.atoms.push('C')
      }
      g.adj.push([v])
      g.atoms.push('O')
      g.adj[v].push(t.n)
      var ck = graphCanonical(g)
      if (seen[ck]) continue
      seen[ck] = 1
      out.push({ smiles: graphSmiles(g), name: alcoholName(g, v), g: g })
    }
  }
  return out
}

/* 醇命名：主链 = 经过 OH 碳的最长碳链；编号让 OH 位最小 */
function alcoholName(g, ohV) {
  var cN = g.n - 1
  if (cN === 1) return '甲醇'
  // ohV 的各碳分支深度（节点数）与最深节点
  var branches = []
  for (var k = 0; k < g.adj[ohV].length; k++) {
    var to = g.adj[ohV][k]
    if (g.atoms[to] !== 'C') continue
    var visited = {}
    visited[ohV] = 1
    var res = deepest(to, ohV, g, visited, 1)
    branches.push({ head: to, depth: res.depth, far: res.far })
  }
  branches.sort(function (x, y) { return y.depth - x.depth })
  var b1 = branches[0]
  var b2 = branches.length > 1 ? branches[1] : null
  var chainLen = 1 + b1.depth + (b2 ? b2.depth : 0)
  // 链端：浅枝的 far（或 ohV 本身当端点）… 深枝 far
  var endA = b2 ? b2.far : ohV
  var endB = b1.far
  // 编号：从 endA（浅侧）数，ohV 定位 = b2 ? b2.depth + 1 : 1
  var ohLoc = b2 ? b2.depth + 1 : 1
  // 链上原子序列
  var path = pathBetween(g, endA, endB, ohV)
  var onPath = {}
  for (var p = 0; p < path.length; p++) onPath[path[p]] = p + 1
  // 取代基（碳，非链上）
  var subs = {}
  for (var v = 0; v < g.n; v++) {
    if (g.atoms[v] !== 'C' || onPath[v]) continue
    var attach = -1
    for (var q = 0; q < g.adj[v].length; q++) {
      var to2 = g.adj[v][q]
      if (g.atoms[to2] === 'C' && onPath[to2]) { attach = to2; break }
    }
    if (attach < 0) continue
    var size = branchSizeC(g, v, onPath)
    var key = onPath[attach] + '-' + size
    subs[key] = (subs[key] || 0) + 1
  }
  var name = ''
  var keys = []
  for (var key2 in subs) keys.push(key2)
  keys.sort(function (x, y) { return parseInt(x, 10) - parseInt(y, 10) })
  for (var w = 0; w < keys.length; w++) {
    var parts = keys[w].split('-')
    name += locRepeat(parseInt(parts[0], 10), subs[keys[w]]) + '-' + numCN(subs[keys[w]]) + ALKYL_NAME[parseInt(parts[1], 10)]
  }
  if (chainLen > 2) name += ohLoc
  return name + '-' + GAN_NAME[chainLen] + '醇'
}

function deepest(v, parent, g, visited, depth) {
  // 从 v 出发（不含 parent）能走的最深节点数与最远节点
  visited[v] = 1
  var best = { depth: depth, far: v }
  for (var k = 0; k < g.adj[v].length; k++) {
    var to = g.adj[v][k]
    if (to === parent || visited[to] || g.atoms[to] !== 'C') continue
    var r = deepest(to, v, g, visited, depth + 1)
    if (r.depth > best.depth) best = r
  }
  return best
}

function pathBetween(g, a, b, via) {
  // a 到 b 的路径（树中唯一）；via 仅用于调试
  var prev = []
  var visited = []
  for (var i = 0; i < g.n; i++) { prev.push(-1); visited.push(false) }
  visited[a] = 1
  var q = [a]
  var head = 0
  while (head < q.length) {
    var v = q[head++]
    if (v === b) break
    for (var k = 0; k < g.adj[v].length; k++) {
      var to = g.adj[v][k]
      if (!visited[to]) { visited[to] = 1; prev[to] = v; q.push(to) }
    }
  }
  var path = []
  var cur = b
  while (cur >= 0) { path.push(cur); cur = prev[cur] }
  path.reverse()
  return path
}

function branchSizeC(g, start, exclude) {
  var seen = {}
  var q = [start]
  seen[start] = 1
  var head = 0
  var cnt = 0
  while (head < q.length) {
    var v = q[head++]
    cnt++
    for (var k = 0; k < g.adj[v].length; k++) {
      var to = g.adj[v][k]
      if (seen[to] || exclude[to] || g.atoms[to] !== 'C') continue
      seen[to] = 1
      q.push(to)
    }
  }
  return cnt
}

export function etherIsomers(n) {
  if (n < 2 || n > 5) return []
  var seen = {}
  var out = []
  for (var a = 1; a * 2 <= n; a++) {
    var b = n - a
    var la = alkylForms(a)
    var lb = alkylForms(b)
    for (var i = 0; i < la.length; i++) {
      for (var j = 0; j < lb.length; j++) {
        if (a === b && lb[j] > la[i]) continue   // 两侧同大时只取非增组合
        var ga = alkylGraph(la[i])
        var gb = alkylGraph(lb[j])
        var g = { n: ga.n + gb.n + 1, adj: [], atoms: [] }
        for (var q = 0; q < ga.n; q++) { g.adj.push(ga.adj[q].slice()); g.atoms.push('C') }
        for (var r = 0; r < gb.n; r++) {
          var adj2 = []
          for (var s = 0; s < gb.adj[r].length; s++) adj2.push(gb.adj[r][s] + ga.n)
          g.adj.push(adj2)
          g.atoms.push('C')
        }
        var oIdx = ga.n + gb.n
        g.adj.push([0, ga.n])
        g.atoms.push('O')
        g.adj[0].push(oIdx)
        g.adj[ga.n].push(oIdx)
        var ck = graphCanonical(g)
        if (seen[ck]) continue
        seen[ck] = 1
        var na = alkylCN(la[i])
        var nb = alkylCN(lb[j])
        var nm = a === b ? '二' + na : (la[i] <= lb[j] ? na + nb : nb + na)
        out.push({ smiles: graphSmiles(g), name: nm + '醚', g: g })
      }
    }
  }
  return out
}

/* 按分子式枚举：'C5H12' / 'C4H10O' / 'C2H5OH' → [{smiles,name}]，不支持返回 null */
export function enumerateIsomers(formula) {
  var f = String(formula || '')
  if (!/^C\d{0,2}H\d{1,2}(O\d{0,2})?$/.test(f)) f = extractFormula(f) || ''
  var mm = /^C(\d{1,2})H(\d{1,2})(O(\d{1,2})?)?$/.exec(f)
  if (!mm) return null
  var n = parseInt(mm[1], 10)
  var h = parseInt(mm[2], 10)
  var hasO = mm[3] !== undefined
  var oN = hasO ? (mm[4] ? parseInt(mm[4], 10) : 1) : 0
  if (oN > 1) return null
  if (hasO) {
    if (h !== 2 * n + 2) return null
    var al = alcoholIsomers(n)
    var et = etherIsomers(n)
    if (!al.length && !et.length) return null
    var list = al.concat(et)
    list.breakdown = '醇 ' + al.length + ' 种 + 醚 ' + et.length + ' 种'
    return list
  }
  var out = null
  if (h === 2 * n + 2) out = alkaneIsomers(n)
  else if (h === 2 * n) {
    out = alkeneIsomers(n).concat(cycloalkaneIsomers(n))
  } else if (h === 2 * n - 2) {
    out = alkyneIsomers(n).concat(dieneIsomers(n))
  }
  if (!out || !out.length) return null
  return out
}

/* 从问题文本提取归一分子式：'C2H5OH' → 'C2H6O'，'C5H12' → 'C5H12' */
export function extractFormula(text) {
  var t = String(text || '').replace(/\s/g, '')
  var mF = /C(\d{0,2})H(\d{1,2})(O(\d{0,2}))?(H)?/.exec(t)
  if (!mF) return null
  var c = mF[1] === '' ? 1 : parseInt(mF[1], 10)
  var h = parseInt(mF[2], 10)
  var oN = 0
  if (mF[3] !== undefined) oN = mF[4] === '' || mF[4] === undefined ? 1 : parseInt(mF[4], 10)
  if (mF[5]) h += 1   // 'OH' 写法的那个 H
  var f = 'C' + c + 'H' + h
  if (oN) f += 'O' + (oN > 1 ? oN : '')
  return f
}

/* ---------------- 答案核对（对话页接入） ----------------
 * 用户问「C5H12 的同分异构体」时，枚举全部结构异构体与模型的 @smiles
 * 列表做 VF2 配对：缺的补画并给名字，全对给确认。只认问题里带
 * 「同分异构」+ 分子式的场景，其余不碰。 */
export function verifyIsomerAnswer(question, mols) {
  var q = String(question || '')
  if (q.indexOf('同分异构') < 0) return null
  var formula = extractFormula(q)
  if (!formula) return null
  var enumed = enumerateIsomers(formula)
  if (!enumed || enumed.length > 14) return null
  var modelGraphs = []
  for (var i = 0; i < mols.length; i++) {
    var smi = mols[i] && mols[i].smiles
    if (!smi) continue
    var chk = inspectSmiles(smi)
    if (chk.ok) modelGraphs.push({ graph: chk.graph, used: false, formula: chk.formula })
  }
  if (!modelGraphs.length) return null
  var matched = []
  var missing = []
  for (var e = 0; e < enumed.length; e++) {
    var chkE = inspectSmiles(enumed[e].smiles)
    if (!chkE.ok) continue
    var hit = -1
    for (var g = 0; g < modelGraphs.length; g++) {
      if (modelGraphs[g].used) continue
      if (graphsIsomorphic(chkE.graph, modelGraphs[g].graph)) { hit = g; break }
    }
    if (hit >= 0) {
      modelGraphs[hit].used = true
      matched.push(enumed[e])
    } else {
      missing.push(enumed[e])
    }
  }
  // 没配上任何枚举项的回答结构不能静默丢掉（v1.19.2，warn 分级补全）：
  //   与已配对枚举项同构 → 模型重复列出同一异构体；
  //   与谁都不同构 → 不是该分子式的同分异构体（枚举成功即全集，同分子式
  //   必然配上，剩下只能是分子式写错的），按 P7 的 warn 级提示，不拦图。
  var dups = 0
  var extras = 0
  var extraF = []
  for (var g2 = 0; g2 < modelGraphs.length; g2++) {
    if (modelGraphs[g2].used) continue
    var isDup = false
    for (var e2 = 0; e2 < enumed.length; e2++) {
      var chkE2 = inspectSmiles(enumed[e2].smiles)
      if (chkE2.ok && graphsIsomorphic(chkE2.graph, modelGraphs[g2].graph)) { isDup = true; break }
    }
    if (isDup) dups++
    else {
      extras++
      var ef = modelGraphs[g2].formula || ''
      if (ef && extraF.indexOf(ef) < 0) extraF.push(ef)
    }
  }
  var head = '核对：' + formula + ' 共 ' + enumed.length + ' 种结构异构体'
  if (enumed.breakdown) head += '（' + enumed.breakdown + '）'
  head += '（不含顺反异构）'
  var note
  if (!missing.length) {
    note = head + '，回答已覆盖 ' + matched.length + ' 种，无遗漏。'
  } else {
    var names = []
    for (var w = 0; w < missing.length; w++) names.push(missing[w].name)
    note = head + '，回答覆盖 ' + matched.length + ' 种，缺 ' + missing.length + ' 种：' + names.join('、') + '（已补画）。'
  }
  if (dups) note += '另有 ' + dups + ' 个结构重复列出。'
  if (extras) note += '另有 ' + extras + ' 个结构不是 ' + formula + ' 的同分异构体' + (extraF.length ? '（分子式 ' + extraF.join('、') + '）' : '') + '。'
  var missMols = []
  for (var w2 = 0; w2 < missing.length; w2++) {
    missMols.push({ smiles: missing[w2].smiles, label: missing[w2].name })
  }
  return { note: note, missing: missMols, formula: formula, total: enumed.length, covered: matched.length }
}
