<template>
  <div style="display: flex; flex-direction: column; width: 100%; height: 100%; background-color: #0f1016;">
    <div style="display: flex; flex-direction: row; align-items: center; justify-content: space-between; padding-left: 12px; padding-right: 10px; padding-top: 5px; padding-bottom: 5px; background-color: #1b1d27;">
      <div style="display: flex; flex-direction: row; align-items: flex-end;">
        <text style="font-size: 19px; color: #ffffff;">{{ title }}</text>
        <text style="font-size: 14px; color: #6b7688; padding-left: 8px; padding-bottom: 2px;">{{ countLabel }}</text>
      </div>
      <div style="display: flex; flex-direction: row; align-items: center;">
        <text @click="zoomOut" style="font-size: 17px; color: #c8cfdd; background-color: #2b3040; padding-left: 11px; padding-right: 11px; padding-top: 3px; padding-bottom: 3px; border-radius: 5px;">−</text>
        <text style="font-size: 13px; color: #8a93a8; width: 62px; text-align: center;">{{ k }}px/键</text>
        <text @click="zoomIn" style="font-size: 17px; color: #c8cfdd; background-color: #2b3040; padding-left: 11px; padding-right: 11px; padding-top: 3px; padding-bottom: 3px; border-radius: 5px;">＋</text>
        <text @click="resetZoom" style="font-size: 15px; color: #c8cfdd; background-color: #2b3040; padding-left: 10px; padding-right: 10px; padding-top: 4px; padding-bottom: 4px; border-radius: 5px; margin-left: 8px; margin-right: 8px;">1:1</text>
        <text @click="close" style="font-size: 16px; color: #c8cfdd; background-color: #2b3040; padding-left: 14px; padding-right: 14px; padding-top: 4px; padding-bottom: 4px; border-radius: 5px;">{{ items.length === 1 ? '恢复原状' : '关闭' }}</text>
      </div>
    </div>

    <scroller style="flex: 1;" scroll-direction="vertical" :show-scrollbar="true">
      <div style="padding-left: 10px; padding-right: 10px; padding-top: 8px;">
        <div v-if="!items.length" style="padding-top: 30px; display: flex; flex-direction: row; justify-content: center;">
          <text style="font-size: 18px; color: #6b7688;">没有可显示的结构</text>
        </div>

        <!-- 一次一个分子、按当前倍率渲染：复杂分子不再被压进小框，
             图比屏宽时卡片内横向滚动查看。倍率可调（− / ＋ / 1:1）。 -->
        <div v-for="(g, gi) in items" :key="'m' + gi" style="flex-direction: column; background-color: #171b26; border-radius: 8px; padding-top: 6px; padding-bottom: 6px; padding-left: 4px; padding-right: 4px; margin-bottom: 8px;">
          <scroller style="width: 908px;" scroll-direction="horizontal" :show-scrollbar="false">
            <image :src="g.uri" :style="g.st"></image>
          </scroller>
          <div style="display: flex; flex-direction: row; align-items: center; justify-content: space-between; padding-left: 8px; padding-right: 8px; padding-top: 3px;">
            <text style="font-size: 15px; color: #9dc0ee;">{{ g.label }}</text>
            <div style="display: flex; flex-direction: row; align-items: center;">
              <text v-if="g.wide" style="font-size: 12px; color: #6b7688; margin-right: 8px;">图宽 {{ g.px }}px · 左右滑动看全</text>
              <text @click="exportSvg(gi)" style="font-size: 12px; color: #0f1016; background-color: #6ee7a8; border-radius: 4px; padding-left: 6px; padding-right: 6px; padding-top: 2px; padding-bottom: 2px;">导出 SVG</text>
            </div>
          </div>
          <text v-if="g.info" style="font-size: 12px; color: #7f8aa0; padding-left: 8px; padding-right: 8px; padding-top: 2px;">{{ g.info }}</text>
        </div>
        <text v-if="tip" style="font-size: 13px; color: #6ee7a8; padding-left: 8px; padding-top: 2px;">{{ tip }}</text>
        <div style="height: 24px;"></div>
      </div>
    </scroller>
  </div>
</template>

<script>
import fs from 'fs'
import { buildPrimitives, molInfo, molarMass, unsaturationOf, primsToSvg } from '../../utils/mol.js'
import { BIG_K, ZOOM_MIN, ZOOM_MAX, ZOOM_STEP } from '../../utils/molStyle.js'

var FILE = '/userdisk/penai_mols.json'

// 立体信息摘要：手性中心与顺反，只在真的算出来时显示。
// R/S 只在单个手性中心时标注——多手性中心的 CIP 次序会互相依赖，本实现不做那套。
function stereoText(geo) {
  var parts = []
  if (!geo) return ''
  if (geo.formula) {
    parts.push(geo.formula)
    var mm = molarMass(geo.formula)
    if (mm !== null) parts.push('分子量 ' + mm.toFixed(2))
  }
  // 不饱和度 Ω = (2C+2−H−X+N)/2（v1.18.5）：离子等闭壳层规则不适用时
  // 返回 null，不显示——宁可不给数，不给错数
  var om = unsaturationOf(geo.graph)
  if (om !== null) parts.push('不饱和度 Ω=' + om)
  if (geo.atoms) parts.push(geo.atoms + ' 个重原子')
  var rings = geo.graph && geo.graph.rings ? geo.graph.rings.length : 0
  if (rings) parts.push(rings + ' 个环')
  var st = geo.stereo || {}
  var ch = st.chiral || []
  if (ch.length === 1) parts.push('手性中心 ' + ch[0].rs)
  else if (ch.length > 1) parts.push('手性中心 ' + ch.length + ' 个')
  var ez = (st.ez || []).filter(function (e) { return e.ok })
  if (ez.length) {
    var cis = 0
    for (var i = 0; i < ez.length; i++) if (ez[i].cis) cis++
    var trans = ez.length - cis
    var seg = []
    if (cis) seg.push('顺式 ' + cis + ' 处')
    if (trans) seg.push('反式 ' + trans + ' 处')
    parts.push('双键 ' + seg.join('、'))
  }
  return parts.join(' · ')
}

export default {
  data() {
    return {
      raw: [],
      items: [],
      total: 0,
      k: BIG_K,
      kMin: ZOOM_MIN,
      kMax: ZOOM_MAX,
      kStep: ZOOM_STEP,
      tip: ''
    }
  },
  computed: {
    title() {
      var one = this.items.length === 1
      if (!one || !this.items[0].label) return '结构图'
      // 顶栏多了倍率控件，长名称会把按钮挤出屏幕；名称在图下方仍完整显示
      var s = String(this.items[0].label)
      return s.length > 14 ? s.slice(0, 14) + '…' : s
    },
    countLabel() {
      return this.total ? '共 ' + this.total + ' 个' : ''
    }
  },
  mounted() {
    this.load()
  },
  methods: {
    async load() {
      var list = []
      try {
        var raw = await fs.readFile(FILE)
        list = JSON.parse(String(raw))
      } catch (e) {
        list = []
      }
      if (!Array.isArray(list)) list = []
      this.raw = list
      this.render()
    },
    render() {
      var list = this.raw
      var k = this.k
      var items = []
      for (var i = 0; i < list.length; i++) {
        var geo = null
        var info = null
        try {
          // 先量自然尺寸，再按当前倍率 K 定框——等价 1:1 渲染，
          // 复杂分子（阿莫西林 ~25 原子）标签约 19px，不会再缩成 4px
          geo = buildPrimitives(list[i].smiles, { color: '#eef2fa' })
          if (geo) {
            var bw = Math.max(120, Math.round((geo.bbox.w + 0.56) * k))
            var bh = Math.max(80, Math.round((geo.bbox.h + 0.56) * k))
            info = molInfo(list[i].smiles, '#eef2fa', bw, bh)
          }
        } catch (e2) {
          info = null
        }
        if (!info) continue
        items.push({
          uri: info.uri,
          label: (list[i].label || String(list[i].smiles || '').slice(0, 26)),
          st: 'width: ' + info.w + 'px; height: ' + info.h + 'px;',
          wide: info.w > 900,
          px: info.w,
          h: info.h,
          info: stereoText(geo)
        })
      }
      this.items = items
      this.total = items.length
    },
    zoomIn() {
      if (this.k >= this.kMax) return
      this.k = Math.min(this.kMax, this.k + this.kStep)
      this.render()
    },
    zoomOut() {
      if (this.k <= this.kMin) return
      this.k = Math.max(this.kMin, this.k - this.kStep)
      this.render()
    },
    resetZoom() {
      if (this.k === BIG_K) return
      this.k = BIG_K
      this.render()
    },
    // 导出当前分子为 SVG 文件（v1.18.5）：渲染器本就先产 SVG 再转 data URI，
    // 导出零额外渲染成本。文件名用 ASCII（序号+时间），避开 vfat 中文编码问题。
    async exportSvg(gi) {
      var it = this.items[gi]
      var src = this.raw[gi]
      if (!it || !src) return
      try {
        var geo = buildPrimitives(src.smiles, { color: '#eef2fa' })
        if (!geo) { this.tip = '导出失败：结构无法解析'; return }
        var svg = primsToSvg(geo, it.px, it.h)
        var d = new Date()
        var pad = function (x) { return (x < 10 ? '0' : '') + x }
        var name = 'mol_' + (gi + 1) + '_' + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds()) + '.svg'
        var dir = '/userdisk/PenAI_Export/mols'
        try { await fs.mkdir('/userdisk/PenAI_Export') } catch (e1) {}
        try { await fs.mkdir(dir) } catch (e2) {}
        await fs.writeFile(dir + '/' + name, svg)
        this.tip = '已导出 ' + dir + '/' + name
      } catch (e) {
        this.tip = '导出失败：' + (e && e.message ? e.message : String(e))
      }
      var self = this
      setTimeout(function () { self.tip = '' }, 4000)
    },
    close() {
      this.$page.finish()
    }
  }
}
</script>

<style>
</style>
