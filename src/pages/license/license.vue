<template>
  <div style="display: flex; flex-direction: column; width: 100%; height: 100%; background-color: #0f1016;">
    <div style="display: flex; flex-direction: row; align-items: center; padding-left: 12px; padding-right: 12px; padding-top: 8px; padding-bottom: 8px; background-color: #1b1d27;">
      <text style="font-size: 22px; color: #ffffff;">开源许可与第三方数据说明</text>
      <text @click="close" style="font-size: 16px; color: #8ab4f8; margin-left: auto;">返回</text>
    </div>
    <scroller style="flex: 1;" scroll-direction="vertical">
      <div style="padding-left: 12px; padding-right: 12px; padding-top: 10px; padding-bottom: 30px;">
        <text v-for="(t, i) in paras" :key="'lp' + i" style="font-size: 15px; line-height: 23px; color: #aab3c5; padding-bottom: 12px;">{{ t }}</text>
      </div>
    </scroller>
  </div>
</template>

<script>
import LICENSE_PARAS from '../../data/license-notice.js'

export default {
  data() {
    return { paras: LICENSE_PARAS }
  },
  methods: {
    close() {
      this.$page.finish()
    }
  }
}
</script>
