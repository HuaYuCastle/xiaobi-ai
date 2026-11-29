第三方组件与许可声明

一、npm 依赖（通过 npm 安装，不随仓库分发二进制）

  aiot-vue-cli 1.0.32    MIT    https://registry.npmjs.org/aiot-vue-cli
  falcon-ui    2.0.2     MIT    https://registry.npmjs.org/falcon-ui

二、字体

  src/utils/glyphs.js 中的字形轮廓由 Noto 字体生成，字体二进制不随仓库分发。
  字体软件按 SIL Open Font License 1.1 授权，许可全文见本仓库 OFL-1.1.txt。

三、拼音与词频数据（随安装包分发的数据子集）

  src/data/pinyin-data.js 与 pinyin-assoc.js 等文件由下列开源数据经去重、
  截断、重排与格式转换生成：

    mozillazg/pinyin-data          v0.16.0  MIT  © 2016 mozillazg
    mozillazg/phrase-pinyin-data   v0.20.0  MIT  © 2017 mozillazg
    fxsjy/jieba（仅词频表，未用分词程序） MIT  © 2013 Sun Junyi

  上述数据汇总了 Unicode Unihan Database（Unicode License v3，© Unicode, Inc.）、
  CC-CEDICT（CC BY-SA 3.0，https://cc-cedict.org）、汉典网（zdic.net）等来源。
  这些派生数据子集依 CC BY-SA 3.0 以相同方式共享，与本仓库其余源码的
  Apache-2.0 主许可相互独立：本仓库的 Apache-2.0 授权不覆盖上述派生数据，
  该数据的许可与署名要求以本节及应用内许可页为准。需要副本者可通过
  HuaYuCastle@qq.com 联系。

  src/data/english-data.js（约 1885 词）为依公开常用英语词汇自研整理的
  高频词表，未直接复制特定第三方词库，随 Apache-2.0 主许可授权。

四、图标

  app_icon.png 为本项目自研，随 Apache-2.0 主许可授权。

五、许可说明

  本项目源码为独立实现，主许可采用 Apache-2.0，见 LICENSE。
  第三方依赖、字体、数据与图标的许可信息见上文；字体许可全文见 OFL-1.1.txt，
  应用内许可全文见 src/data/license-notice.js。
