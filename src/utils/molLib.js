/* 高中高频分子结构库（2026-11-21）
 *
 * 作用有两个：
 *   1) 名称命中时以库里的结构为准。模型偶尔会把苯酚写成苯甲醛、把乙酸乙酯
 *      写成乙酸——这类错误靠语法校验抓不到，用一张可信的小表直接兜住。
 *   2) 给"名称 ↔ 结构"提供对照基准：库里同时存分子式，测试会按 SMILES 重算
 *      分子式并与表里比对，写错一个字符就会在 CI 里暴露。
 *
 * 收录原则：只收高中教材/题目里高频、且 SMILES 能确定写对的分子。
 * 有异构体歧义的名字（二甲苯、丁醇）不收，避免"以库为准"反而选错异构体。
 * 复杂天然产物（蔗糖、胆固醇、紫杉醇）暂不收。
 */

export var LIB_VERSION = 1

export var MOL_LIB = [
  // ---- 烃 ----
  { name: '甲烷', aliases: ['沼气'], smiles: 'C', formula: 'CH4' },
  { name: '乙烷', smiles: 'CC', formula: 'C2H6' },
  { name: '丙烷', smiles: 'CCC', formula: 'C3H8' },
  { name: '丁烷', smiles: 'CCCC', formula: 'C4H10' },
  { name: '乙烯', smiles: 'C=C', formula: 'C2H4' },
  { name: '丙烯', smiles: 'CC=C', formula: 'C3H6' },
  { name: '乙炔', smiles: 'C#C', formula: 'C2H2' },
  { name: '1,3-丁二烯', aliases: ['丁二烯'], smiles: 'C=CC=C', formula: 'C4H6' },
  { name: '异戊二烯', smiles: 'CC(=C)C=C', formula: 'C5H8' },
  { name: '2-丁烯', aliases: ['丁烯'], smiles: 'CC=CC', formula: 'C4H8' },
  { name: '异丁烯', aliases: ['2-甲基丙烯'], smiles: 'CC(=C)C', formula: 'C4H8' },
  { name: '新戊烷', aliases: ['2,2-二甲基丙烷'], smiles: 'CC(C)(C)C', formula: 'C5H12' },
  { name: '苯', smiles: 'c1ccccc1', formula: 'C6H6' },
  { name: '甲苯', smiles: 'Cc1ccccc1', formula: 'C7H8' },
  { name: '乙苯', smiles: 'CCc1ccccc1', formula: 'C8H10' },
  { name: '苯乙烯', smiles: 'C=Cc1ccccc1', formula: 'C8H8' },
  { name: '苯乙炔', smiles: 'C#Cc1ccccc1', formula: 'C8H6' },
  { name: '萘', smiles: 'c1ccc2ccccc2c1', formula: 'C10H8' },
  { name: '蒽', smiles: 'c1ccc2cc3ccccc3cc2c1', formula: 'C14H10' },
  { name: '菲', smiles: 'c1ccc2c(c1)ccc1ccccc12', formula: 'C14H10' },
  { name: '环己烷', smiles: 'C1CCCCC1', formula: 'C6H12' },
  { name: '环戊烷', smiles: 'C1CCCC1', formula: 'C5H10' },

  // ---- 卤代烃 ----
  { name: '氯甲烷', smiles: 'CCl', formula: 'CH3Cl' },
  { name: '溴乙烷', smiles: 'CCBr', formula: 'C2H5Br' },
  { name: '三氯甲烷', aliases: ['氯仿'], smiles: 'ClC(Cl)Cl', formula: 'CHCl3' },
  { name: '四氯化碳', smiles: 'ClC(Cl)(Cl)Cl', formula: 'CCl4' },
  { name: '氯苯', smiles: 'Clc1ccccc1', formula: 'C6H5Cl' },
  { name: '氯乙烯', smiles: 'C=CCl', formula: 'C2H3Cl' },
  { name: '1,2-二氯乙烷', aliases: ['二氯乙烷'], smiles: 'ClCCCl', formula: 'C2H4Cl2' },
  { name: '四氟乙烯', smiles: 'C(F)(F)=C(F)F', formula: 'C2F4' },
  { name: '三硝基甲苯', aliases: ['TNT'], smiles: 'Cc1c([N+](=O)[O-])cc([N+](=O)[O-])cc1[N+](=O)[O-]', formula: 'C7H5N3O6' },

  // ---- 醇 / 酚 / 醚 ----
  { name: '甲醇', smiles: 'CO', formula: 'CH4O' },
  { name: '乙醇', aliases: ['酒精'], smiles: 'CCO', formula: 'C2H6O' },
  { name: '丙醇', smiles: 'CCCO', formula: 'C3H8O' },
  { name: '异丙醇', smiles: 'CC(C)O', formula: 'C3H8O' },
  { name: '乙二醇', smiles: 'OCCO', formula: 'C2H6O2' },
  { name: '丙三醇', aliases: ['甘油'], smiles: 'OCC(O)CO', formula: 'C3H8O3' },
  { name: '苯酚', aliases: ['石炭酸'], smiles: 'Oc1ccccc1', formula: 'C6H6O' },
  { name: '乙醚', smiles: 'CCOCC', formula: 'C4H10O' },
  { name: '甲醚', aliases: ['二甲醚'], smiles: 'COC', formula: 'C2H6O' },
  { name: '环氧乙烷', smiles: 'C1CO1', formula: 'C2H4O' },
  { name: '苯甲醇', aliases: ['苄醇'], smiles: 'OCc1ccccc1', formula: 'C7H8O' },

  // ---- 醛 / 酮 / 酸 / 酯 ----
  { name: '甲醛', smiles: 'C=O', formula: 'CH2O' },
  { name: '乙醛', smiles: 'CC=O', formula: 'C2H4O' },
  { name: '丙醛', smiles: 'CCC=O', formula: 'C3H6O' },
  { name: '丙烯醛', smiles: 'C=CC=O', formula: 'C3H4O' },
  { name: '苯甲醛', smiles: 'O=Cc1ccccc1', formula: 'C7H6O' },
  { name: '丙酮', smiles: 'CC(C)=O', formula: 'C3H6O' },
  { name: '丁酮', aliases: ['甲乙酮'], smiles: 'CCC(C)=O', formula: 'C4H8O' },
  { name: '环己酮', smiles: 'O=C1CCCCC1', formula: 'C6H10O' },
  { name: '甲酸', aliases: ['蚁酸'], smiles: 'O=CO', formula: 'CH2O2' },
  { name: '乙酸', aliases: ['醋酸'], smiles: 'CC(=O)O', formula: 'C2H4O2' },
  { name: '草酸', smiles: 'O=C(O)C(=O)O', formula: 'C2H2O4' },
  { name: '苯甲酸', smiles: 'OC(=O)c1ccccc1', formula: 'C7H6O2' },
  { name: '水杨酸', smiles: 'OC(=O)c1ccccc1O', formula: 'C7H6O3' },
  { name: '乳酸', smiles: 'CC(O)C(=O)O', formula: 'C3H6O3' },
  { name: '柠檬酸', smiles: 'OC(=O)CC(O)(CC(=O)O)C(=O)O', formula: 'C6H8O7' },
  { name: '硬脂酸', smiles: 'CCCCCCCCCCCCCCCCCC(=O)O', formula: 'C18H36O2' },
  { name: '软脂酸', aliases: ['棕榈酸'], smiles: 'CCCCCCCCCCCCCCCC(=O)O', formula: 'C16H32O2' },
  { name: '油酸', smiles: 'CCCCCCCCC=CCCCCCCCC(=O)O', formula: 'C18H34O2' },
  { name: '丙酸', smiles: 'CCC(=O)O', formula: 'C3H6O2' },
  { name: '丙烯酸', smiles: 'C=CC(=O)O', formula: 'C3H4O2' },
  { name: '己二酸', aliases: ['肥酸'], smiles: 'OC(=O)CCCCC(=O)O', formula: 'C6H10O4' },
  { name: '对苯二甲酸', smiles: 'OC(=O)c1ccc(cc1)C(=O)O', formula: 'C8H6O4' },
  { name: '甲酸甲酯', smiles: 'COC=O', formula: 'C2H4O2' },
  { name: '甲酸乙酯', smiles: 'CCOC=O', formula: 'C3H6O2' },
  { name: '乙酸甲酯', smiles: 'COC(C)=O', formula: 'C3H6O2' },
  { name: '乙酸乙酯', smiles: 'CCOC(C)=O', formula: 'C4H8O2' },
  { name: '苯甲酸乙酯', smiles: 'CCOC(=O)c1ccccc1', formula: 'C9H10O2' },

  // ---- 含氮 / 含硫 ----
  { name: '甲胺', smiles: 'CN', formula: 'CH5N' },
  { name: '乙胺', smiles: 'CCN', formula: 'C2H7N' },
  { name: '苯胺', smiles: 'Nc1ccccc1', formula: 'C6H7N' },
  { name: '尿素', smiles: 'NC(N)=O', formula: 'CH4N2O' },
  { name: '乙酰胺', smiles: 'CC(N)=O', formula: 'C2H5NO' },
  { name: '硝基苯', smiles: 'O=[N+]([O-])c1ccccc1', formula: 'C6H5NO2' },
  { name: '苯磺酸', smiles: 'OS(=O)(=O)c1ccccc1', formula: 'C6H6O3S' },
  { name: '乙二胺', smiles: 'NCCN', formula: 'C2H8N2' },
  { name: '己二胺', aliases: ['1,6-己二胺'], smiles: 'NCCCCCCN', formula: 'C6H16N2' },
  { name: '苯甲胺', aliases: ['苄胺'], smiles: 'NCc1ccccc1', formula: 'C7H9N' },
  { name: '三聚氰胺', smiles: 'Nc1nc(N)nc(N)n1', formula: 'C3H6N6' },

  // ---- 杂环 ----
  { name: '吡啶', smiles: 'c1ccncc1', formula: 'C5H5N' },
  { name: '呋喃', smiles: 'c1ccoc1', formula: 'C4H4O' },
  { name: '噻吩', smiles: 'c1ccsc1', formula: 'C4H4S' },
  { name: '吡咯', smiles: 'c1cc[nH]c1', formula: 'C4H5N' },
  { name: '咪唑', smiles: 'c1c[nH]cn1', formula: 'C3H4N2' },
  { name: '吲哚', smiles: 'c1ccc2[nH]ccc2c1', formula: 'C8H7N' },
  { name: '喹啉', smiles: 'c1ccc2ncccc2c1', formula: 'C9H7N' },

  // ---- 糖 / 氨基酸 ----
  { name: '葡萄糖', smiles: 'OCC(O)C(O)C(O)C(O)C=O', formula: 'C6H12O6' },
  { name: '果糖', smiles: 'OCC(=O)C(O)C(O)C(O)CO', formula: 'C6H12O6' },
  { name: '蔗糖', smiles: 'OCC1OC(OC2(CO)OC(O)C(O)C2CO)C(O)C(O)C1O', formula: 'C12H22O11' },
  { name: '麦芽糖', smiles: 'OCC1OC(OC2OC(CO)C(O)C(O)C2O)C(O)C(O)C1O', formula: 'C12H22O11' },
  { name: '甘氨酸', smiles: 'NCC(=O)O', formula: 'C2H5NO2' },
  { name: '丙氨酸', aliases: ['L-丙氨酸'], smiles: 'C[C@@H](N)C(=O)O', formula: 'C3H7NO2' },
  { name: '缬氨酸', aliases: ['L-缬氨酸'], smiles: 'CC(C)[C@@H](C(=O)O)N', formula: 'C5H11NO2' },
  { name: '亮氨酸', aliases: ['L-亮氨酸'], smiles: 'CC(C)C[C@@H](C(=O)O)N', formula: 'C6H13NO2' },
  { name: '异亮氨酸', aliases: ['L-异亮氨酸'], smiles: 'CC[C@H](C)[C@@H](C(=O)O)N', formula: 'C6H13NO2' },
  { name: '苯丙氨酸', aliases: ['L-苯丙氨酸'], smiles: 'N[C@@H](Cc1ccccc1)C(=O)O', formula: 'C9H11NO2' },
  { name: '脯氨酸', aliases: ['L-脯氨酸'], smiles: 'OC(=O)[C@@H]1CCCN1', formula: 'C5H9NO2' },
  { name: '半胱氨酸', aliases: ['L-半胱氨酸'], smiles: 'N[C@@H](CS)C(=O)O', formula: 'C3H7NO2S' },
  { name: '蛋氨酸', aliases: ['L-蛋氨酸', '甲硫氨酸'], smiles: 'CSCC[C@@H](C(=O)O)N', formula: 'C5H11NO2S' },
  { name: '丝氨酸', aliases: ['L-丝氨酸'], smiles: 'N[C@@H](CO)C(=O)O', formula: 'C3H7NO3' },
  { name: '苏氨酸', aliases: ['L-苏氨酸'], smiles: 'C[C@H](O)[C@@H](N)C(=O)O', formula: 'C4H9NO3' },
  { name: '天冬氨酸', aliases: ['L-天冬氨酸'], smiles: 'N[C@@H](CC(=O)O)C(=O)O', formula: 'C4H7NO4' },
  { name: '谷氨酸', aliases: ['L-谷氨酸'], smiles: 'N[C@@H](CCC(=O)O)C(=O)O', formula: 'C5H9NO4' },
  { name: '天冬酰胺', aliases: ['L-天冬酰胺'], smiles: 'N[C@@H](CC(=O)N)C(=O)O', formula: 'C4H8N2O3' },
  { name: '谷氨酰胺', aliases: ['L-谷氨酰胺'], smiles: 'N[C@@H](CCC(=O)N)C(=O)O', formula: 'C5H10N2O3' },
  { name: '精氨酸', aliases: ['L-精氨酸'], smiles: 'N[C@@H](CCCNC(=N)N)C(=O)O', formula: 'C6H14N4O2' },
  { name: '组氨酸', aliases: ['L-组氨酸'], smiles: 'N[C@@H](Cc1c[nH]cn1)C(=O)O', formula: 'C6H9N3O2' },

  // ---- 常见药物 / 生活物质 ----
  { name: '阿司匹林', aliases: ['乙酰水杨酸'], smiles: 'CC(=O)Oc1ccccc1C(=O)O', formula: 'C9H8O4' },
  { name: '对乙酰氨基酚', aliases: ['扑热息痛'], smiles: 'CC(=O)Nc1ccc(O)cc1', formula: 'C8H9NO2' },
  { name: '布洛芬', smiles: 'CC(C)Cc1ccc(cc1)C(C)C(=O)O', formula: 'C13H18O2' },
  { name: '咖啡因', smiles: 'Cn1c(=O)c2c(ncn2C)n(C)c1=O', formula: 'C8H10N4O2' },
  { name: '阿莫西林', smiles: 'CC1(C)S[C@@H]2[C@H](NC(=O)[C@H](N)c3ccc(O)cc3)C(=O)N2[C@H]1C(=O)O', formula: 'C16H19N3O5S' },
  // 2026-11-21：模型把青霉素G 的噻唑烷环写成六元环（S 后多一个 CH2），
  // 结构校验按图算出 C17H20N2O4S 并标了"分子式不一致"。校验是对的，
  // 但用户看到的是错图——收进库后名称命中即用下列标准结构。
  { name: '青霉素G', aliases: ['苄青霉素', '青霉素G钠', '青霉素G钾', '青霉素'], smiles: 'CC1(C)S[C@@H]2[C@H](NC(=O)Cc3ccccc3)C(=O)N2[C@H]1C(=O)O', formula: 'C16H18N2O4S' },
  { name: '青霉素V', aliases: ['苯氧甲基青霉素'], smiles: 'CC1(C)S[C@@H]2[C@H](NC(=O)COc3ccccc3)C(=O)N2[C@H]1C(=O)O', formula: 'C16H18N2O5S' },
  { name: '维生素C', aliases: ['抗坏血酸'], smiles: 'OC[C@H](O)[C@H]1OC(=O)C(O)=C1O', formula: 'C6H8O6' },
  { name: '香草醛', aliases: ['香兰素'], smiles: 'COc1cc(C=O)ccc1O', formula: 'C8H8O3' },

  // ---- v1.13.0 扩充：教材与题目里的常见小分子、卤代物、酯、含氮化合物与天然产物 ----
  // 每条都经过「解析成功 + 审计无问题 + 分子式与结构一致」三项校验后才进表；
  // 有异构歧义的名字（丁醇、戊烷等）不收，避免「以库为准」反而选错异构体。
  { name: '环丙烷', smiles: 'C1CC1', formula: 'C3H6' },
  { name: '环丁烷', smiles: 'C1CCC1', formula: 'C4H8' },
  { name: '环己烯', smiles: 'C1=CCCCC1', formula: 'C6H10' },
  { name: '1,3-环己二烯', smiles: 'C1=CC=CCC1', formula: 'C6H8' },
  { name: '对二甲苯', smiles: 'Cc1ccc(C)cc1', formula: 'C8H10' },
  { name: '联苯', smiles: 'c1ccc(cc1)c1ccccc1', formula: 'C12H10' },
  { name: '甲基环己烷', smiles: 'CC1CCCCC1', formula: 'C7H14' },
  { name: '溴苯', smiles: 'Brc1ccccc1', formula: 'C6H5Br' },
  { name: '碘甲烷', smiles: 'CI', formula: 'CH3I' },
  { name: '溴甲烷', smiles: 'CBr', formula: 'CH3Br' },
  { name: '氯乙烷', smiles: 'CCCl', formula: 'C2H5Cl' },
  { name: '1,2-二溴乙烷', smiles: 'BrCCBr', formula: 'C2H4Br2' },
  { name: '氯化苄', aliases: ['苄基氯'], smiles: 'ClCc1ccccc1', formula: 'C7H7Cl' },
  { name: '三氯乙烯', smiles: 'ClC=C(Cl)Cl', formula: 'C2HCl3' },
  { name: '四氯乙烯', smiles: 'ClC(Cl)=C(Cl)Cl', formula: 'C2Cl4' },
  { name: '乙二醇二甲醚', smiles: 'COCCOC', formula: 'C4H10O2' },
  { name: '苯甲醚', aliases: ['茴香醚'], smiles: 'COc1ccccc1', formula: 'C7H8O' },
  { name: '烯丙醇', smiles: 'C=CCO', formula: 'C3H6O' },
  { name: '环己醇', smiles: 'OC1CCCCC1', formula: 'C6H12O' },
  { name: '环己胺', smiles: 'NC1CCCCC1', formula: 'C6H13N' },
  { name: '苯乙醚', smiles: 'CCOc1ccccc1', formula: 'C8H10O' },
  { name: '二苯醚', smiles: 'c1ccc(Oc2ccccc2)cc1', formula: 'C12H10O' },
  { name: '丁醛', smiles: 'CCCC=O', formula: 'C4H8O' },
  { name: '苯乙酮', smiles: 'CC(=O)c1ccccc1', formula: 'C8H8O' },
  { name: '乙二醛', smiles: 'O=CC=O', formula: 'C2H2O2' },
  { name: '肉桂醛', smiles: 'O=CC=Cc1ccccc1', formula: 'C9H8O' },
  { name: '环戊酮', smiles: 'O=C1CCCC1', formula: 'C5H8O' },
  { name: '丁酸', smiles: 'CCCC(=O)O', formula: 'C4H8O2' },
  { name: '乙酸酐', smiles: 'CC(=O)OC(=O)C', formula: 'C4H6O3' },
  { name: '乙酸丙酯', smiles: 'CCCOC(C)=O', formula: 'C5H10O2' },
  { name: '乙酸丁酯', smiles: 'CCCCOC(C)=O', formula: 'C6H12O2' },
  { name: '甲酸丙酯', smiles: 'CCCOC=O', formula: 'C4H8O2' },
  { name: '水杨酸甲酯', smiles: 'COC(=O)c1ccccc1O', formula: 'C8H8O3' },
  { name: '苯甲酸甲酯', smiles: 'COC(=O)c1ccccc1', formula: 'C8H8O2' },
  { name: '丙烯酸甲酯', smiles: 'COC(=O)C=C', formula: 'C4H6O2' },
  { name: '乙二酸二乙酯', smiles: 'CCOC(=O)C(=O)OCC', formula: 'C6H10O4' },
  { name: '乳酸乙酯', smiles: 'CCOC(=O)C(C)O', formula: 'C5H10O3' },
  { name: '邻苯二甲酸', smiles: 'OC(=O)c1ccccc1C(=O)O', formula: 'C8H6O4' },
  { name: '顺丁烯二酸', smiles: 'OC(=O)C=CC(=O)O', formula: 'C4H4O4' },
  { name: '二甲胺', smiles: 'CNC', formula: 'C2H7N' },
  { name: '三甲胺', smiles: 'CN(C)C', formula: 'C3H9N' },
  { name: '二乙胺', smiles: 'CCNCC', formula: 'C4H11N' },
  { name: '乙腈', smiles: 'CC#N', formula: 'C2H3N' },
  { name: '丙烯腈', smiles: 'C=CC#N', formula: 'C3H3N' },
  { name: '硝基甲烷', smiles: 'C[N+](=O)[O-]', formula: 'CH3NO2' },
  { name: '苯甲酰胺', smiles: 'NC(=O)c1ccccc1', formula: 'C7H7NO' },
  { name: '哌啶', smiles: 'C1CCNCC1', formula: 'C5H11N' },
  { name: '吡咯烷', smiles: 'C1CCNC1', formula: 'C4H9N' },
  { name: '对氨基苯酚', smiles: 'Nc1ccc(O)cc1', formula: 'C6H7NO' },
  { name: '磺胺', smiles: 'Nc1ccc(S(N)(=O)=O)cc1', formula: 'C6H8N2O2S' },
  { name: '糠醛', smiles: 'O=Cc1ccco1', formula: 'C5H4O2' },
  { name: '吡嗪', smiles: 'c1cnccn1', formula: 'C4H4N2' },
  { name: '嘧啶', smiles: 'c1cncnc1', formula: 'C4H4N2' },
  { name: '哒嗪', smiles: 'c1ccnnc1', formula: 'C4H4N2' },
  { name: '苯并呋喃', smiles: 'c1ccc2occc2c1', formula: 'C8H6O' },
  { name: '酪氨酸', smiles: 'NC(Cc1ccc(O)cc1)C(=O)O', formula: 'C9H11NO3' },
  { name: '色氨酸', smiles: 'NC(Cc1c[nH]c2ccccc12)C(=O)O', formula: 'C11H12N2O2' },
  { name: '赖氨酸', smiles: 'NCCCCC(N)C(=O)O', formula: 'C6H14N2O2' },
  { name: '核糖', smiles: 'OCC(O)C(O)C(O)C=O', formula: 'C5H10O5' },
  { name: '环庚烷', smiles: 'C1CCCCCC1', formula: 'C7H14' },
  { name: '环辛烷', smiles: 'C1CCCCCCC1', formula: 'C8H16' },
  { name: '环戊烯', smiles: 'C1=CCCC1', formula: 'C5H8' },
  { name: '1,4-环己二烯', smiles: 'C1C=CCC=C1', formula: 'C6H8' },
  { name: '乙烯基乙炔', smiles: 'C=CC#C', formula: 'C4H4' },
  { name: '二氯甲烷', smiles: 'ClCCl', formula: 'CH2Cl2' },
  { name: '乙二醇单乙醚', smiles: 'CCOCCO', formula: 'C4H10O2' },
  { name: '糠醇', smiles: 'OCc1ccco1', formula: 'C5H6O2' },
  { name: '2-苯乙醇', smiles: 'OCCc1ccccc1', formula: 'C8H10O' },
  { name: '季戊四醇', smiles: 'OCC(CO)(CO)CO', formula: 'C5H12O4' },
  { name: '戊醛', smiles: 'CCCCC=O', formula: 'C5H10O' },
  { name: '苯丙酮', smiles: 'CCC(=O)c1ccccc1', formula: 'C9H10O' },
  { name: '丙二酸', smiles: 'OC(=O)CC(=O)O', formula: 'C3H4O4' },
  { name: '丁二酸', smiles: 'OC(=O)CCC(=O)O', formula: 'C4H6O4' },
  { name: '戊二酸', smiles: 'OC(=O)CCCC(=O)O', formula: 'C5H8O4' },
  { name: '对甲苯磺酸', smiles: 'Cc1ccc(S(=O)(=O)O)cc1', formula: 'C7H8O3S' },
  { name: '三氟乙酸', smiles: 'OC(=O)C(F)(F)F', formula: 'C2HF3O2' },
  { name: '苯甲腈', smiles: 'N#Cc1ccccc1', formula: 'C7H5N' },
  { name: 'N-甲基苯胺', smiles: 'CNc1ccccc1', formula: 'C7H9N' },
  { name: '二苯胺', smiles: 'c1ccc(Nc2ccccc2)cc1', formula: 'C12H11N' },
  { name: '异喹啉', smiles: 'c1ccc2cnccc2c1', formula: 'C9H7N' },
  { name: '吡唑', smiles: 'c1cc[nH]n1', formula: 'C3H4N2' },
  { name: '噻唑', smiles: 'c1cscn1', formula: 'C3H3NS' },
  { name: '四氢呋喃', smiles: 'C1CCOC1', formula: 'C4H8O' },
  { name: '苹果酸', smiles: 'OC(=O)C(O)CC(=O)O', formula: 'C4H6O5' },
  { name: '酒石酸', smiles: 'OC(=O)C(O)C(O)C(=O)O', formula: 'C4H6O6' },
  { name: '苯佐卡因', smiles: 'CCOC(=O)c1ccc(N)cc1', formula: 'C9H11NO2' },
  { name: '萘普生', smiles: 'COc1ccc2cc(C(C)C(=O)O)ccc2c1', formula: 'C14H14O3' }
]

// 名称归一化：去掉空格、括号、标点，只留中英文数字。
// 只做"整名匹配"，不做包含匹配——"苯" 绝不能命中"苯甲酸"。
export function normName(s) {
  return String(s || '')
    .replace(/[\s\u3000]/g, '')
    .replace(/[（）()【】\[\]{}·、,，。.；;：:!！?？"'“”‘’]/g, '')
    .toLowerCase()
}

var INDEX = null

function buildIndex() {
  INDEX = {}
  for (var i = 0; i < MOL_LIB.length; i++) {
    var e = MOL_LIB[i]
    INDEX[normName(e.name)] = e
    var al = e.aliases || []
    for (var j = 0; j < al.length; j++) INDEX[normName(al[j])] = e
  }
}

/** 按名称/别名精确查库，未命中返回 null
 *
 * 「主名（别名）」这种组合标签（青霉素G（苄青霉素）、阿司匹林(乙酰水杨酸)）
 * 整串归一化后与任何条目都不等，先按括号/分隔符拆段再逐段精确查。
 * 逐段仍然是整名匹配，不做包含匹配——「苯」依旧不会命中「苯甲酸」。
 */
export function lookupMol(name) {
  if (!INDEX) buildIndex()
  var raw = String(name || '')
  var k = normName(raw)
  if (!k) return null
  if (INDEX[k]) return INDEX[k]
  if (!/[（）()【】\[\]{}·、,，;；\/]/.test(raw)) return null
  var parts = raw.split(/[（）()【】\[\]{}·、,，;；\/]+/)
  for (var i = 0; i < parts.length; i++) {
    var pk = normName(parts[i])
    if (pk && INDEX[pk]) return INDEX[pk]
  }
  return null
}
