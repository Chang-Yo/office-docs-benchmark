# Office Docs Benchmark 1.1.1 · 两次测量的交叉复核

本页由 validation/study.ts 从两套原始记录生成。两边各有 55893 个计划位置，详细测量共 498 个不同文件，连同稳定性与异常组按原始字节去重后共 4465 份。多轮、多库、错配类型和同一组的不同配置均有重复。

## 结果适用范围

按冻结规则保留 72 个组内配对方向，撤回 115 个，另有 937 个证据不足。方向以同一组、格式、指标和双方共同可测文件为限。只描述指定输入和环境。安装独立性、误判及复核者身份等还需对照复核记录。

## 原有清单的可取得范围

同一份旧文档在本表只列一次。沿用原清单的语言标签。online 和 landing 在各自的取样日按内容指纹取得。缺口包含未能从原链接取得的其他来源。公开组只比较可重建字段，不能代替旧版私人 Office 参照。

|格式|原标签|原清单|首批 online|发布页 landing|仍缺|
|---|---|---|---|---|---|
|docx|zh|30|0|30|0|
|docx|en|30|21|8|1|
|pptx|zh|21|0|21|0|
|pptx|en|39|10|29|0|
|xlsx|zh|19|9|10|0|
|xlsx|en|41|17|10|14|

补充组独立报告，按原先选样记录与其他组分开核对。两批的语言和文件大小分布有偏，不能支持对中文与英文表现的总体推断。

## 任务完成与失败

斜线两边依次是首测和复测。未完成数含阻断和异常样本的普通拒绝，正常拒绝可能符合预期。阻断表示前序调用失去上下文，没有再执行这次调用。工具错误单列，只能说明证据缺口。

|配置|文件|每次计划|未完成位置|涉及文件|其中阻断|工具错误|
|---|---|---|---|---|---|---|
|multi|45|2430|216 / 216|8 / 8|0 / 0|0 / 0|
|single|45|1215|216 / 216|8 / 8|0 / 0|0 / 0|
|three|45|3645|216 / 216|8 / 8|0 / 0|0 / 0|
|more|57|4617|92 / 92|4 / 4|36 / 36|0 / 0|
|field|192|15552|162 / 162|4 / 4|0 / 0|0 / 0|
|confirm|96|7776|54 / 54|1 / 1|0 / 0|0 / 0|
|robust|3970|11910|1536 / 1536|778 / 778|0 / 0|0 / 0|
|landing|108|8748|108 / 108|4 / 4|0 / 0|0 / 0|

## 固定观测与结论

固定观测变化按计划位置统计，含状态、原因、内容计数与质量明细。辅助列是视口信号与覆盖变化。逐文件读数变化不含计时。出现反转的项目是各类结论的子集。完整说明见 decision-配置/decision.json，复算差异见 reproduce-配置。

|配置|固定观测变化|辅助变化|参照变化|逐文件读数变化|保留|撤回|证据不足|发生反转|
|---|---|---|---|---|---|---|---|---|
|multi|0|0|0|0|10|0|166|1|
|single|0|0|0|0|0|0|0|0|
|three|0|0|0|0|21|0|507|2|
|more|0|3|0|0|18|19|65|0|
|field|5|3|0|18|14|30|64|1|
|confirm|4|3|0|12|5|27|76|5|
|robust|9|0|0|0|0|0|0|0|
|landing|0|1|0|0|4|39|59|0|

## 计时复核

同文件同库同轮的中位数按 32 毫秒和较小值的 20% 取较宽容差。缺少可配对读数不算复现。范围相交、分离和硬件不同只统计超差项，不能证明超差的具体成因。完整尝试和行号见 timing.jsonl。

|配置|带内|超差|缺读数|范围相交|范围分离|硬件不同|
|---|---|---|---|---|---|---|
|multi|1474|2|144|0|2|0|
|single|664|2|144|2|0|0|
|three|2283|3|144|3|0|0|
|more|2986|17|75|6|11|0|
|field|10223|25|120|6|19|0|
|confirm|5094|28|62|16|12|0|
|landing|5629|131|72|35|96|0|

- multi 的首条计时超差为 D02 · docx-preview · R3 · 首次打开 · 短暂稳定。中位数由 108.90 ms 变为 168.50 ms，容差 32.00 ms。两边从 records.jsonl 第 2091 行和第 2091 行查起。
- single 的首条计时超差为 P01 · vue-office · R3 · 同页重开 · 视口信号。中位数由 93.60 ms 变为 29.45 ms，容差 32.00 ms。两边从 records.jsonl 第 1146 行和第 1146 行查起。
- three 的首条计时超差为 P04 · pptxjs · R1 · 同页重开 · 视口信号。中位数由 111.30 ms 变为 159.40 ms，容差 32.00 ms。两边从 records.jsonl 第 529 行和第 529 行查起。
- more 的首条计时超差为 X015 · vue-office · R1 · 同页重开 · 视口信号。中位数由 12.65 ms 变为 51.50 ms，容差 32.00 ms。两边从 records.jsonl 第 1178 行和第 1178 行查起。
- field 的首条计时超差为 NP2786 · office-lite · R1 · 首次打开 · 接口回调。中位数由 168.20 ms 变为 127.00 ms，容差 32.00 ms。两边从 records.jsonl 第 1046 行和第 1046 行查起。
- field 首测的 91 张工作表中有 2 张文本地址冲突，另有 6 张无可用文字锚点。对应表的 CSV 项暂停计分。
- field 复测的 91 张工作表中有 2 张文本地址冲突，另有 6 张无可用文字锚点。对应表的 CSV 项暂停计分。
- confirm 的首条计时超差为 ND3343 · office-lite · R1 · 首次打开 · 接口回调。中位数由 218.60 ms 变为 150.90 ms，容差 32.00 ms。两边从 records.jsonl 第 133 行和第 133 行查起。
- confirm 首测的 44 张工作表中有 1 张文本地址冲突，另有 5 张无可用文字锚点。对应表的 CSV 项暂停计分。
- confirm 复测的 44 张工作表中有 1 张文本地址冲突，另有 5 张无可用文字锚点。对应表的 CSV 项暂停计分。
- landing 的首条计时超差为 P059 · pptxjs · R1 · 同页重开 · 接口回调。中位数由 702.95 ms 变为 584.60 ms，容差 116.92 ms。两边从 records.jsonl 第 122 行和第 122 行查起。

## 按条件保留的比较

方向 A 或 B 对应表中左侧或右侧库。每个数字为 A 减 B。时间和画面差越小越好，其余比率越大越好。pp 表示百分点。三轮依次为两轮宽视口和一轮窄视口。各轮区间、共同样本编号和失效条件可在决议中追查。不得用这些分项宣布总冠军。

|配置|格式|组|A / B|指标|共同文件|方向|首测各轮差|复测各轮差|
|---|---|---|---|---|---|---|---|---|
|multi|docx|自制专项|docx-preview / vue-office|首次打开 · 接口回调|5|A|-76.30 ms · -74.96 ms · -79.26 ms|-81.12 ms · -78.20 ms · -81.18 ms|
|multi|docx|自制专项|docx-preview / vue-office|首次打开 · 视口信号|5|A|-64.28 ms · -63.26 ms · -68.24 ms|-68.02 ms · -65.72 ms · -69.04 ms|
|multi|docx|自制专项|docx-preview / vue-office|首次打开 · 短暂稳定|5|A|-72.28 ms · -71.48 ms · -75.40 ms|-77.82 ms · -73.56 ms · -78.48 ms|
|multi|docx|自制专项|docx-preview / vue-office|同页重开 · 接口回调|5|A|-69.77 ms · -69.39 ms · -70.42 ms|-72.52 ms · -74.39 ms · -71.89 ms|
|multi|docx|自制专项|docx-preview / vue-office|同页重开 · 视口信号|5|A|-61.66 ms · -62.58 ms · -63.01 ms|-63.48 ms · -66.83 ms · -64.51 ms|
|multi|docx|自制专项|docx-preview / vue-office|同页重开 · 短暂稳定|5|A|-69.84 ms · -70.91 ms · -70.61 ms|-72.69 ms · -74.43 ms · -71.15 ms|
|multi|xlsx|自制专项|sheetjs / vue-office|Excel 参照文字 D8|5|A|4.55 pp · 4.55 pp · 4.55 pp|4.55 pp · 4.55 pp · 4.55 pp|
|multi|xlsx|自制专项|sheetjs / vue-office|首次打开 · 接口回调|5|A|-85.88 ms · -84.32 ms · -84.32 ms|-89.36 ms · -86.44 ms · -84.22 ms|
|multi|xlsx|自制专项|sheetjs / vue-office|首次打开 · 短暂稳定|5|A|-82.12 ms · -81.28 ms · -80.18 ms|-85.54 ms · -83.20 ms · -79.88 ms|
|multi|xlsx|自制专项|sheetjs / vue-office|可解析数字 D8|5|A|10.48 pp · 10.48 pp · 10.48 pp|10.48 pp · 10.48 pp · 10.48 pp|
|three|docx|自制专项|docx-preview / vue-office|首次打开 · 接口回调|5|A|-76.18 ms · -76.86 ms · -76.80 ms|-79.48 ms · -78.72 ms · -79.78 ms|
|three|docx|自制专项|docx-preview / vue-office|首次打开 · 视口信号|5|A|-63.94 ms · -64.92 ms · -65.02 ms|-67.68 ms · -66.52 ms · -67.32 ms|
|three|docx|自制专项|docx-preview / vue-office|首次打开 · 短暂稳定|5|A|-71.26 ms · -73.18 ms · -73.22 ms|-76.18 ms · -75.22 ms · -77.84 ms|
|three|docx|自制专项|docx-preview / vue-office|同页重开 · 接口回调|5|A|-69.49 ms · -70.31 ms · -68.58 ms|-74.36 ms · -72.43 ms · -71.77 ms|
|three|docx|自制专项|docx-preview / vue-office|同页重开 · 视口信号|5|A|-61.73 ms · -62.79 ms · -61.07 ms|-66.49 ms · -64.23 ms · -62.26 ms|
|three|docx|自制专项|docx-preview / vue-office|同页重开 · 短暂稳定|5|A|-69.38 ms · -70.88 ms · -68.84 ms|-74.31 ms · -72.35 ms · -70.61 ms|
|three|docx|自制专项|office-lite / vue-office|首次打开 · 接口回调|5|A|-65.88 ms · -66.74 ms · -66.92 ms|-69.68 ms · -68.28 ms · -69.98 ms|
|three|docx|自制专项|office-lite / vue-office|首次打开 · 视口信号|5|A|-71.42 ms · -72.38 ms · -72.94 ms|-75.72 ms · -74.24 ms · -75.64 ms|
|three|docx|自制专项|office-lite / vue-office|首次打开 · 短暂稳定|5|A|-78.50 ms · -80.18 ms · -80.60 ms|-83.86 ms · -82.90 ms · -86.44 ms|
|three|docx|自制专项|office-lite / vue-office|同页重开 · 接口回调|5|A|-72.17 ms · -73.08 ms · -72.03 ms|-76.87 ms · -74.89 ms · -74.90 ms|
|three|docx|自制专项|office-lite / vue-office|同页重开 · 视口信号|5|A|-67.41 ms · -68.25 ms · -67.85 ms|-71.38 ms · -69.28 ms · -69.57 ms|
|three|docx|自制专项|office-lite / vue-office|同页重开 · 短暂稳定|5|A|-74.54 ms · -75.78 ms · -75.46 ms|-79.16 ms · -75.75 ms · -77.14 ms|
|three|pptx|自制专项|office-lite / pptxjs|中心偏差 ≤1%|5|A|54.87 pp · 54.87 pp · 54.87 pp|54.87 pp · 54.87 pp · 54.87 pp|
|three|xlsx|自制专项|office-lite / vue-office|Excel 参照文字 D8|5|A|4.55 pp · 4.55 pp · 4.55 pp|4.55 pp · 4.55 pp · 4.55 pp|
|three|xlsx|自制专项|office-lite / vue-office|首次打开 · 接口回调|5|A|-85.00 ms · -83.76 ms · -83.44 ms|-87.24 ms · -86.86 ms · -82.64 ms|
|three|xlsx|自制专项|office-lite / vue-office|首次打开 · 短暂稳定|5|A|-71.00 ms · -68.86 ms · -69.14 ms|-72.82 ms · -72.30 ms · -67.82 ms|
|three|xlsx|自制专项|office-lite / vue-office|可解析数字 D8|5|A|10.48 pp · 10.48 pp · 10.48 pp|10.48 pp · 10.48 pp · 10.48 pp|
|three|xlsx|自制专项|sheetjs / vue-office|Excel 参照文字 D8|5|A|4.55 pp · 4.55 pp · 4.55 pp|4.55 pp · 4.55 pp · 4.55 pp|
|three|xlsx|自制专项|sheetjs / vue-office|首次打开 · 接口回调|5|A|-84.92 ms · -83.86 ms · -82.86 ms|-86.72 ms · -86.68 ms · -83.90 ms|
|three|xlsx|自制专项|sheetjs / vue-office|首次打开 · 短暂稳定|5|A|-82.02 ms · -80.12 ms · -79.16 ms|-82.72 ms · -82.76 ms · -79.90 ms|
|three|xlsx|自制专项|sheetjs / vue-office|可解析数字 D8|5|A|10.48 pp · 10.48 pp · 10.48 pp|10.48 pp · 10.48 pp · 10.48 pp|
|more|docx|历史样本|docx-preview / office-lite|首次打开 · 接口回调|21|A|-52.55 ms · -51.37 ms · -50.97 ms|-53.19 ms · -52.05 ms · -53.62 ms|
|more|pptx|历史样本|office-lite / pptxjs|首次打开 · 接口回调|10|A|-145.26 ms · -141.98 ms · -143.91 ms|-135.46 ms · -141.39 ms · -138.87 ms|
|more|pptx|历史样本|office-lite / pptxjs|首次打开 · 短暂稳定|10|A|-129.88 ms · -131.95 ms · -118.87 ms|-118.73 ms · -129.66 ms · -113.09 ms|
|more|pptx|历史样本|office-lite / pptxjs|同页重开 · 接口回调|10|A|-91.96 ms · -93.34 ms · -102.41 ms|-90.77 ms · -87.86 ms · -99.96 ms|
|more|pptx|历史样本|office-lite / pptxjs|顺序保留的源字符|10|A|3.20 pp · 3.20 pp · 3.20 pp|3.20 pp · 3.20 pp · 3.20 pp|
|more|pptx|历史样本|pptxjs / vue-office|首次打开 · 短暂稳定|10|B|86.36 ms · 87.45 ms · 85.93 ms|77.40 ms · 83.41 ms · 86.74 ms|
|more|pptx|历史样本|pptxjs / vue-office|同页重开 · 接口回调|10|B|59.89 ms · 60.92 ms · 68.20 ms|59.17 ms · 55.89 ms · 66.22 ms|
|more|pptx|历史样本|pptxjs / vue-office|顺序保留的源字符|10|B|-3.07 pp · -3.07 pp · -3.07 pp|-3.07 pp · -3.07 pp · -3.07 pp|
|more|xlsx|历史样本|office-lite / sheetjs|首次打开 · 接口回调|24|A|-816.67 ms · -796.55 ms · -790.56 ms|-785.24 ms · -797.58 ms · -726.45 ms|
|more|xlsx|历史样本|office-lite / sheetjs|首次打开 · 视口信号|23|A|-804.51 ms · -785.25 ms · -779.89 ms|-773.33 ms · -781.66 ms · -712.48 ms|
|more|xlsx|历史样本|office-lite / sheetjs|首次打开 · 短暂稳定|23|A|-804.20 ms · -784.90 ms · -779.43 ms|-772.39 ms · -780.77 ms · -711.62 ms|
|more|xlsx|历史样本|office-lite / sheetjs|同页重开 · 视口信号|23|A|-838.79 ms · -804.17 ms · -797.84 ms|-760.96 ms · -759.87 ms · -712.22 ms|
|more|xlsx|历史样本|office-lite / sheetjs|同页重开 · 短暂稳定|23|A|-838.29 ms · -803.69 ms · -797.20 ms|-760.25 ms · -759.43 ms · -711.81 ms|
|more|xlsx|历史样本|office-lite / vue-office|源文本 D8|21|A|6.58 pp · 6.58 pp · 6.58 pp|6.58 pp · 6.58 pp · 6.58 pp|
|more|xlsx|历史样本|office-lite / vue-office|首次打开 · 接口回调|25|A|-1116.42 ms · -1104.94 ms · -1128.37 ms|-1075.38 ms · -1006.71 ms · -1160.96 ms|
|more|xlsx|历史样本|office-lite / vue-office|首次打开 · 短暂稳定|25|A|-1094.20 ms · -1082.24 ms · -1105.89 ms|-1051.89 ms · -982.22 ms · -1135.62 ms|
|more|xlsx|历史样本|sheetjs / vue-office|源文本 D8|21|A|6.58 pp · 6.58 pp · 6.58 pp|6.58 pp · 6.58 pp · 6.58 pp|
|more|xlsx|历史样本|sheetjs / vue-office|首次打开 · 视口信号|22|B|868.72 ms · 849.33 ms · 843.08 ms|836.05 ms · 846.35 ms · 772.16 ms|
|field|docx|独立 Office 导出验证|docx-preview / office-lite|中心偏差 ≤1%|64|B|-28.04 pp · -28.04 pp · -28.04 pp|-28.04 pp · -28.04 pp · -28.04 pp|
|field|docx|独立 Office 导出验证|docx-preview / office-lite|图片位置、尺寸、图块同时匹配|30|B|-25.00 pp · -25.00 pp · -25.00 pp|-25.00 pp · -25.00 pp · -25.00 pp|
|field|xlsx|独立 Office 导出验证|office-lite / sheetjs|Excel 参照文字 D8|60|B|-3.72 pp · -3.72 pp · -3.72 pp|-3.72 pp · -3.72 pp · -3.72 pp|
|field|xlsx|独立 Office 导出验证|office-lite / sheetjs|Excel 参照文字 AX200|60|B|-10.86 pp · -10.86 pp · -11.35 pp|-10.86 pp · -10.86 pp · -11.35 pp|
|field|xlsx|独立 Office 导出验证|office-lite / sheetjs|源文本 AX200|61|B|-10.98 pp · -10.98 pp · -11.47 pp|-10.98 pp · -10.98 pp · -11.47 pp|
|field|xlsx|独立 Office 导出验证|office-lite / vue-office|Excel 参照文字 D8|40|A|10.45 pp · 10.45 pp · 10.45 pp|10.45 pp · 10.45 pp · 10.45 pp|
|field|xlsx|独立 Office 导出验证|office-lite / vue-office|首次打开 · 接口回调|60|A|-178.62 ms · -177.01 ms · -177.28 ms|-179.86 ms · -178.69 ms · -175.39 ms|
|field|xlsx|独立 Office 导出验证|office-lite / vue-office|Excel 参照文字 AX200|10|A|20.61 pp · 20.61 pp · 20.61 pp|20.61 pp · 20.61 pp · 20.61 pp|
|field|xlsx|独立 Office 导出验证|office-lite / vue-office|源文本 AX200|13|A|12.44 pp · 12.44 pp · 12.44 pp|12.44 pp · 12.44 pp · 12.44 pp|
|field|xlsx|独立 Office 导出验证|sheetjs / vue-office|Excel 参照文字 D8|41|A|10.19 pp · 10.19 pp · 10.19 pp|10.19 pp · 10.19 pp · 10.19 pp|
|field|xlsx|独立 Office 导出验证|sheetjs / vue-office|首次打开 · 接口回调|61|A|-164.08 ms · -163.00 ms · -163.21 ms|-165.75 ms · -164.29 ms · -160.13 ms|
|field|xlsx|独立 Office 导出验证|sheetjs / vue-office|首次打开 · 短暂稳定|61|A|-136.73 ms · -135.59 ms · -133.77 ms|-138.14 ms · -136.77 ms · -131.17 ms|
|field|xlsx|独立 Office 导出验证|sheetjs / vue-office|Excel 参照文字 AX200|10|A|20.61 pp · 20.61 pp · 20.61 pp|20.61 pp · 20.61 pp · 20.61 pp|
|field|xlsx|独立 Office 导出验证|sheetjs / vue-office|源文本 AX200|13|A|12.44 pp · 12.44 pp · 12.44 pp|12.44 pp · 12.44 pp · 12.44 pp|
|confirm|docx|未参与修正的独立验证|docx-preview / office-lite|中心偏差 ≤1%|32|B|-28.20 pp · -28.20 pp · -28.20 pp|-28.20 pp · -28.20 pp · -28.20 pp|
|confirm|xlsx|未参与修正的独立验证|office-lite / sheetjs|Excel 参照文字 AX200|30|B|-6.66 pp · -6.66 pp · -7.45 pp|-6.66 pp · -6.66 pp · -7.45 pp|
|confirm|xlsx|未参与修正的独立验证|office-lite / sheetjs|源文本 AX200|31|B|-6.93 pp · -6.93 pp · -7.59 pp|-6.93 pp · -6.93 pp · -7.59 pp|
|confirm|xlsx|未参与修正的独立验证|office-lite / vue-office|Excel 参照文字 D8|18|A|11.00 pp · 11.00 pp · 11.00 pp|11.00 pp · 11.00 pp · 11.00 pp|
|confirm|xlsx|未参与修正的独立验证|sheetjs / vue-office|Excel 参照文字 D8|18|A|11.00 pp · 11.00 pp · 11.00 pp|11.00 pp · 11.00 pp · 11.00 pp|
|landing|xlsx|发布页重取|office-lite / sheetjs|首次打开 · 接口回调|20|A|-280.26 ms · -280.06 ms · -285.02 ms|-274.76 ms · -279.50 ms · -281.27 ms|
|landing|xlsx|发布页重取|office-lite / sheetjs|首次打开 · 视口信号|20|A|-299.12 ms · -302.91 ms · -305.62 ms|-294.66 ms · -298.60 ms · -304.22 ms|
|landing|xlsx|发布页重取|office-lite / sheetjs|首次打开 · 短暂稳定|20|A|-299.14 ms · -302.87 ms · -305.60 ms|-294.65 ms · -298.59 ms · -304.25 ms|
|landing|xlsx|发布页重取|sheetjs / vue-office|首次打开 · 视口信号|19|B|336.04 ms · 340.30 ms · 343.17 ms|331.22 ms · 333.90 ms · 340.32 ms|

## 撤回原因

同一项可以有多个原因。固定观测、辅助覆盖改变时保守撤回相应组内配对。逐项定位见 observations.jsonl 和 coverage.jsonl。两次都未达到稳定判据时单列证据不足。

|配置|原因代码|项数|
|---|---|---|
|more|auxiliary-coverage-changed|9|
|more|direction-changed|3|
|more|not-stable-in-both|3|
|more|timing-outside-or-unavailable|15|
|field|auxiliary-coverage-changed|16|
|field|fixed-observation-changed|9|
|field|timing-outside-or-unavailable|11|
|confirm|auxiliary-coverage-changed|21|
|confirm|different-paired-populations|2|
|confirm|direction-changed|1|
|confirm|fixed-observation-changed|8|
|confirm|not-stable-in-both|2|
|confirm|tab-scope|2|
|confirm|timing-outside-or-unavailable|13|
|landing|auxiliary-coverage-changed|9|
|landing|direction-changed|1|
|landing|not-stable-in-both|1|
|landing|timing-outside-or-unavailable|39|

## 重复字段和特殊表标签对结果的影响

同一格式同一组内，字节不同的文件可能有完全相同的源文字或单元格记录。另有些工作簿的前两张数据表并非最前面的可见标签，或者表名首尾有空白。主表保留每份文件。再去掉这两类文件，按原规则在每次测量内部重算。下表末两列仅说明各次测量的稳定方向，最终保留还须通过其他复核条件。明细见 decision.json 的 sourceChecks。相同字段不能证明画面或模板相同。这一步也无法发现所有近似模板。

|配置|测量|格式|组|重复字段的编号|特殊表标签的编号|原稳定数|去掉后仍同向且稳定|
|---|---|---|---|---|---|---|---|
|field|首测|pptx|独立 Office 导出验证|NP0016 NP0287 NP0782|—|9|9|
|field|首测|xlsx|独立 Office 导出验证|—|NX0189 NX0679 NX4456|17|17|
|field|复测|pptx|独立 Office 导出验证|NP0016 NP0287 NP0782|—|9|9|
|field|复测|xlsx|独立 Office 导出验证|—|NX0189 NX0679 NX4456|17|17|
|confirm|首测|xlsx|未参与修正的独立验证|—|NX4887|9|9|
|confirm|复测|xlsx|未参与修正的独立验证|—|NX4887|9|9|

## 独立 Excel 地址核对

另选的 64 份候补只检验 CSV 地址对齐，不参加排名。按旧规则和新规则列出有文字且全部地址核对通过的表数。

|阶段|可核工作簿|表|原规则|新规则|新增|失去|冲突|无锚点|
|---|---|---|---|---|---|---|---|---|
|首测|52|71|54|64|10|0|1|6|
|复测|52|71|54|64|10|0|1|6|

两份逐表核对完全一致，原规则能对上的表没有损失，本批候补的完整核对覆盖提升。

## 主读数与覆盖

仅列三方配置，避免重复列出 core 的多库和单库实验。括号内为有读数的文件数及该组计划数。各轮用各自实际分母，这些绝对均值不可相减宣布胜负。应查前面的同文件配对结论。稳定性只有一轮。

|配置|格式|组|库|主读数|首测逐轮均值与覆盖|复测逐轮均值与覆盖|
|---|---|---|---|---|---|---|
|three|docx|自制专项|docx-preview|像素差 >40|5.82% (5/5) · 5.82% (5/5) · 5.82% (5/5)|5.82% (5/5) · 5.82% (5/5) · 5.82% (5/5)|
|three|docx|自制专项|office-lite|像素差 >40|5.61% (5/5) · 5.61% (5/5) · 5.61% (5/5)|5.61% (5/5) · 5.61% (5/5) · 5.61% (5/5)|
|three|docx|自制专项|vue-office|像素差 >40|5.85% (5/5) · 5.85% (5/5) · 5.81% (5/5)|5.85% (5/5) · 5.85% (5/5) · 5.81% (5/5)|
|three|docx|自制验证|docx-preview|像素差 >40|6.42% (2/2) · 6.42% (2/2) · 6.54% (2/2)|6.42% (2/2) · 6.42% (2/2) · 6.54% (2/2)|
|three|docx|自制验证|office-lite|像素差 >40|6.33% (2/2) · 6.33% (2/2) · 6.19% (2/2)|6.33% (2/2) · 6.33% (2/2) · 6.19% (2/2)|
|three|docx|自制验证|vue-office|像素差 >40|6.37% (2/2) · 6.37% (2/2) · 6.60% (2/2)|6.37% (2/2) · 6.37% (2/2) · 6.60% (2/2)|
|three|docx|长文件|docx-preview|像素差 >40|3.39% (1/1) · 3.39% (1/1) · 3.39% (1/1)|3.39% (1/1) · 3.39% (1/1) · 3.39% (1/1)|
|three|docx|长文件|office-lite|像素差 >40|3.53% (1/1) · 3.53% (1/1) · 3.53% (1/1)|3.53% (1/1) · 3.53% (1/1) · 3.53% (1/1)|
|three|docx|长文件|vue-office|像素差 >40|3.05% (1/1) · 3.05% (1/1) · 3.41% (1/1)|3.05% (1/1) · 3.05% (1/1) · 3.41% (1/1)|
|three|pptx|自制专项|office-lite|像素差 >40|4.00% (5/5) · 4.00% (5/5) · 4.83% (5/5)|4.00% (5/5) · 4.00% (5/5) · 4.83% (5/5)|
|three|pptx|自制专项|pptxjs|像素差 >40|2.38% (5/5) · 2.38% (5/5) · 2.42% (5/5)|2.38% (5/5) · 2.38% (5/5) · 2.42% (5/5)|
|three|pptx|自制专项|vue-office|像素差 >40|2.13% (1/5) · 2.13% (1/5) · 2.61% (1/5)|2.13% (1/5) · 2.13% (1/5) · 2.61% (1/5)|
|three|pptx|自制验证|office-lite|像素差 >40|4.08% (2/2) · 4.08% (2/2) · 4.88% (2/2)|4.08% (2/2) · 4.08% (2/2) · 4.88% (2/2)|
|three|pptx|自制验证|pptxjs|像素差 >40|1.98% (2/2) · 1.98% (2/2) · 2.08% (2/2)|1.98% (2/2) · 1.98% (2/2) · 2.08% (2/2)|
|three|pptx|自制验证|vue-office|像素差 >40|— (0/2) · — (0/2) · — (0/2)|— (0/2) · — (0/2) · — (0/2)|
|three|pptx|长文件|office-lite|像素差 >40|3.47% (1/1) · 3.47% (1/1) · 4.26% (1/1)|3.47% (1/1) · 3.47% (1/1) · 4.26% (1/1)|
|three|pptx|长文件|pptxjs|像素差 >40|2.34% (1/1) · 2.34% (1/1) · 2.40% (1/1)|2.34% (1/1) · 2.34% (1/1) · 2.40% (1/1)|
|three|pptx|长文件|vue-office|像素差 >40|— (0/1) · — (0/1) · — (0/1)|— (0/1) · — (0/1) · — (0/1)|
|three|xlsx|自制专项|office-lite|Excel 参照文字 D8|100.00% (5/5) · 100.00% (5/5) · 100.00% (5/5)|100.00% (5/5) · 100.00% (5/5) · 100.00% (5/5)|
|three|xlsx|自制专项|sheetjs|Excel 参照文字 D8|100.00% (5/5) · 100.00% (5/5) · 100.00% (5/5)|100.00% (5/5) · 100.00% (5/5) · 100.00% (5/5)|
|three|xlsx|自制专项|vue-office|Excel 参照文字 D8|95.45% (5/5) · 95.45% (5/5) · 95.45% (5/5)|95.45% (5/5) · 95.45% (5/5) · 95.45% (5/5)|
|three|xlsx|自制验证|office-lite|Excel 参照文字 D8|100.00% (2/2) · 100.00% (2/2) · 100.00% (2/2)|100.00% (2/2) · 100.00% (2/2) · 100.00% (2/2)|
|three|xlsx|自制验证|sheetjs|Excel 参照文字 D8|100.00% (2/2) · 100.00% (2/2) · 100.00% (2/2)|100.00% (2/2) · 100.00% (2/2) · 100.00% (2/2)|
|three|xlsx|自制验证|vue-office|Excel 参照文字 D8|93.75% (2/2) · 93.75% (2/2) · 93.75% (2/2)|93.75% (2/2) · 93.75% (2/2) · 93.75% (2/2)|
|three|xlsx|长文件|office-lite|Excel 参照文字 D8|100.00% (1/1) · 100.00% (1/1) · 100.00% (1/1)|100.00% (1/1) · 100.00% (1/1) · 100.00% (1/1)|
|three|xlsx|长文件|sheetjs|Excel 参照文字 D8|100.00% (1/1) · 100.00% (1/1) · 100.00% (1/1)|100.00% (1/1) · 100.00% (1/1) · 100.00% (1/1)|
|three|xlsx|长文件|vue-office|Excel 参照文字 D8|100.00% (1/1) · 100.00% (1/1) · 100.00% (1/1)|100.00% (1/1) · 100.00% (1/1) · 100.00% (1/1)|
|three|docx|重访|docx-preview|源字符覆盖|98.90% (4/4) · 98.90% (4/4) · 98.90% (4/4)|98.90% (4/4) · 98.90% (4/4) · 98.90% (4/4)|
|three|docx|重访|office-lite|源字符覆盖|99.80% (4/4) · 99.80% (4/4) · 99.80% (4/4)|99.80% (4/4) · 99.80% (4/4) · 99.80% (4/4)|
|three|docx|重访|vue-office|源字符覆盖|98.95% (4/4) · 98.95% (4/4) · 98.95% (4/4)|98.95% (4/4) · 98.95% (4/4) · 98.95% (4/4)|
|three|docx|新留出|docx-preview|源字符覆盖|100.00% (3/3) · 100.00% (3/3) · 100.00% (3/3)|100.00% (3/3) · 100.00% (3/3) · 100.00% (3/3)|
|three|docx|新留出|office-lite|源字符覆盖|100.00% (3/3) · 100.00% (3/3) · 100.00% (3/3)|100.00% (3/3) · 100.00% (3/3) · 100.00% (3/3)|
|three|docx|新留出|vue-office|源字符覆盖|100.00% (3/3) · 100.00% (3/3) · 100.00% (3/3)|100.00% (3/3) · 100.00% (3/3) · 100.00% (3/3)|
|three|pptx|重访|office-lite|源字符覆盖|100.00% (4/4) · 100.00% (4/4) · 100.00% (4/4)|100.00% (4/4) · 100.00% (4/4) · 100.00% (4/4)|
|three|pptx|重访|pptxjs|源字符覆盖|98.13% (4/4) · 98.13% (4/4) · 98.13% (4/4)|98.13% (4/4) · 98.13% (4/4) · 98.13% (4/4)|
|three|pptx|重访|vue-office|源字符覆盖|99.71% (4/4) · 99.71% (4/4) · 99.71% (4/4)|99.71% (4/4) · 99.71% (4/4) · 99.71% (4/4)|
|three|pptx|新留出|office-lite|源字符覆盖|100.00% (3/3) · 100.00% (3/3) · 100.00% (3/3)|100.00% (3/3) · 100.00% (3/3) · 100.00% (3/3)|
|three|pptx|新留出|pptxjs|源字符覆盖|100.00% (3/3) · 100.00% (3/3) · 100.00% (3/3)|100.00% (3/3) · 100.00% (3/3) · 100.00% (3/3)|
|three|pptx|新留出|vue-office|源字符覆盖|100.00% (3/3) · 100.00% (3/3) · 100.00% (3/3)|100.00% (3/3) · 100.00% (3/3) · 100.00% (3/3)|
|three|xlsx|重访|office-lite|源文本 D8|100.00% (4/4) · 100.00% (4/4) · 100.00% (4/4)|100.00% (4/4) · 100.00% (4/4) · 100.00% (4/4)|
|three|xlsx|重访|sheetjs|源文本 D8|100.00% (4/4) · 100.00% (4/4) · 100.00% (4/4)|100.00% (4/4) · 100.00% (4/4) · 100.00% (4/4)|
|three|xlsx|重访|vue-office|源文本 D8|95.83% (3/4) · 95.83% (3/4) · 95.83% (3/4)|95.83% (3/4) · 95.83% (3/4) · 95.83% (3/4)|
|three|xlsx|新留出|office-lite|源文本 D8|100.00% (3/3) · 100.00% (3/3) · 100.00% (3/3)|100.00% (3/3) · 100.00% (3/3) · 100.00% (3/3)|
|three|xlsx|新留出|sheetjs|源文本 D8|100.00% (3/3) · 100.00% (3/3) · 100.00% (3/3)|100.00% (3/3) · 100.00% (3/3) · 100.00% (3/3)|
|three|xlsx|新留出|vue-office|源文本 D8|97.33% (3/3) · 97.33% (3/3) · 97.33% (3/3)|97.33% (3/3) · 97.33% (3/3) · 97.33% (3/3)|
|more|docx|历史样本|docx-preview|源字符覆盖|98.94% (21/21) · 98.94% (21/21) · 98.94% (21/21)|98.94% (21/21) · 98.94% (21/21) · 98.94% (21/21)|
|more|docx|历史样本|office-lite|源字符覆盖|99.04% (21/21) · 99.04% (21/21) · 99.04% (21/21)|99.04% (21/21) · 99.04% (21/21) · 99.04% (21/21)|
|more|docx|历史样本|vue-office|源字符覆盖|98.94% (21/21) · 98.94% (21/21) · 98.94% (21/21)|98.94% (21/21) · 98.94% (21/21) · 98.94% (21/21)|
|more|pptx|历史样本|office-lite|源字符覆盖|100.00% (10/10) · 100.00% (10/10) · 100.00% (10/10)|100.00% (10/10) · 100.00% (10/10) · 100.00% (10/10)|
|more|pptx|历史样本|pptxjs|源字符覆盖|99.87% (10/10) · 99.87% (10/10) · 99.87% (10/10)|99.87% (10/10) · 99.87% (10/10) · 99.87% (10/10)|
|more|pptx|历史样本|vue-office|源字符覆盖|99.87% (10/10) · 99.87% (10/10) · 99.87% (10/10)|99.87% (10/10) · 99.87% (10/10) · 99.87% (10/10)|
|more|xlsx|历史样本|office-lite|源文本 D8|100.00% (26/26) · 100.00% (26/26) · 100.00% (26/26)|100.00% (26/26) · 100.00% (26/26) · 100.00% (26/26)|
|more|xlsx|历史样本|sheetjs|源文本 D8|100.00% (24/26) · 100.00% (24/26) · 100.00% (24/26)|100.00% (24/26) · 100.00% (24/26) · 100.00% (24/26)|
|more|xlsx|历史样本|vue-office|源文本 D8|93.99% (23/26) · 93.99% (23/26) · 93.42% (21/26)|93.99% (23/26) · 93.99% (23/26) · 93.42% (21/26)|
|field|docx|独立 Office 导出验证|docx-preview|像素差 >40|12.25% (64/64) · 12.25% (64/64) · 12.30% (64/64)|12.25% (64/64) · 12.25% (64/64) · 12.30% (64/64)|
|field|docx|独立 Office 导出验证|office-lite|像素差 >40|13.28% (64/64) · 13.28% (64/64) · 13.26% (64/64)|13.28% (64/64) · 13.28% (64/64) · 13.26% (64/64)|
|field|docx|独立 Office 导出验证|vue-office|像素差 >40|11.74% (64/64) · 11.74% (64/64) · 11.08% (64/64)|11.74% (64/64) · 11.74% (64/64) · 11.08% (64/64)|
|field|pptx|独立 Office 导出验证|office-lite|像素差 >40|10.41% (64/64) · 10.41% (64/64) · 10.65% (64/64)|10.41% (64/64) · 10.41% (64/64) · 10.65% (64/64)|
|field|pptx|独立 Office 导出验证|pptxjs|像素差 >40|16.11% (64/64) · 16.11% (64/64) · 16.46% (64/64)|16.11% (64/64) · 16.11% (64/64) · 16.46% (64/64)|
|field|pptx|独立 Office 导出验证|vue-office|像素差 >40|15.01% (64/64) · 15.01% (64/64) · 14.34% (64/64)|15.01% (64/64) · 15.01% (64/64) · 14.34% (64/64)|
|field|xlsx|独立 Office 导出验证|office-lite|Excel 参照文字 D8|94.72% (60/64) · 94.72% (60/64) · 94.72% (60/64)|94.72% (60/64) · 94.72% (60/64) · 94.72% (60/64)|
|field|xlsx|独立 Office 导出验证|sheetjs|Excel 参照文字 D8|98.46% (61/64) · 98.46% (61/64) · 98.46% (61/64)|98.46% (61/64) · 98.46% (61/64) · 98.46% (61/64)|
|field|xlsx|独立 Office 导出验证|vue-office|Excel 参照文字 D8|87.51% (41/64) · 87.51% (41/64) · 87.56% (42/64)|87.51% (41/64) · 87.51% (41/64) · 87.56% (42/64)|
|confirm|docx|未参与修正的独立验证|docx-preview|像素差 >40|12.62% (32/32) · 12.62% (32/32) · 12.65% (32/32)|12.62% (32/32) · 12.62% (32/32) · 12.65% (32/32)|
|confirm|docx|未参与修正的独立验证|office-lite|像素差 >40|13.31% (32/32) · 13.31% (32/32) · 13.23% (32/32)|13.31% (32/32) · 13.31% (32/32) · 13.23% (32/32)|
|confirm|docx|未参与修正的独立验证|vue-office|像素差 >40|12.40% (32/32) · 12.40% (32/32) · 11.89% (32/32)|12.40% (32/32) · 12.40% (32/32) · 11.89% (32/32)|
|confirm|pptx|未参与修正的独立验证|office-lite|像素差 >40|8.94% (32/32) · 8.94% (32/32) · 9.21% (32/32)|8.94% (32/32) · 8.94% (32/32) · 9.21% (32/32)|
|confirm|pptx|未参与修正的独立验证|pptxjs|像素差 >40|11.62% (32/32) · 11.62% (32/32) · 11.97% (32/32)|11.62% (32/32) · 11.62% (32/32) · 11.97% (32/32)|
|confirm|pptx|未参与修正的独立验证|vue-office|像素差 >40|15.55% (32/32) · 15.55% (32/32) · 14.69% (32/32)|15.55% (32/32) · 15.55% (32/32) · 14.69% (32/32)|
|confirm|xlsx|未参与修正的独立验证|office-lite|Excel 参照文字 D8|93.95% (30/32) · 93.95% (30/32) · 93.95% (30/32)|93.95% (30/32) · 93.95% (30/32) · 93.95% (30/32)|
|confirm|xlsx|未参与修正的独立验证|sheetjs|Excel 参照文字 D8|94.73% (30/32) · 94.73% (30/32) · 94.73% (30/32)|94.73% (30/32) · 94.73% (30/32) · 94.73% (30/32)|
|confirm|xlsx|未参与修正的独立验证|vue-office|Excel 参照文字 D8|80.84% (19/32) · 80.84% (19/32) · 82.31% (19/32)|80.84% (19/32) · 80.84% (19/32) · 82.31% (19/32)|
|robust|docx|原项目测试文件|docx-preview|全程完成|85.89% (1439/1439)|85.89% (1439/1439)|
|robust|docx|原项目测试文件|office-lite|全程完成|87.14% (1439/1439)|87.14% (1439/1439)|
|robust|docx|原项目测试文件|vue-office|全程完成|85.75% (1439/1439)|85.75% (1439/1439)|
|robust|pptx|原项目测试文件|office-lite|全程完成|78.01% (482/482)|78.01% (482/482)|
|robust|pptx|原项目测试文件|pptxjs|全程完成|98.13% (482/482)|98.13% (482/482)|
|robust|pptx|原项目测试文件|vue-office|全程完成|69.50% (482/482)|69.50% (482/482)|
|robust|xlsx|原项目测试文件|office-lite|全程完成|85.98% (656/656)|85.98% (656/656)|
|robust|xlsx|原项目测试文件|sheetjs|全程完成|85.67% (656/656)|85.67% (656/656)|
|robust|xlsx|原项目测试文件|vue-office|全程完成|95.73% (656/656)|95.73% (656/656)|
|robust|xlsx|补充项目测试文件|office-lite|全程完成|97.35% (189/189)|97.35% (189/189)|
|robust|xlsx|补充项目测试文件|sheetjs|全程完成|96.30% (189/189)|96.30% (189/189)|
|robust|xlsx|补充项目测试文件|vue-office|全程完成|96.83% (189/189)|96.83% (189/189)|
|robust|docx|补充项目测试文件|docx-preview|全程完成|84.05% (702/702)|84.05% (702/702)|
|robust|docx|补充项目测试文件|office-lite|全程完成|87.32% (702/702)|87.32% (702/702)|
|robust|docx|补充项目测试文件|vue-office|全程完成|84.05% (702/702)|84.05% (702/702)|
|robust|pptx|补充项目测试文件|office-lite|全程完成|74.11% (112/112)|74.11% (112/112)|
|robust|pptx|补充项目测试文件|pptxjs|全程完成|96.43% (112/112)|96.43% (112/112)|
|robust|pptx|补充项目测试文件|vue-office|全程完成|72.32% (112/112)|72.32% (112/112)|
|robust|docx|组合压力|docx-preview|全程完成|100.00% (120/120)|100.00% (120/120)|
|robust|docx|组合压力|office-lite|全程完成|100.00% (120/120)|100.00% (120/120)|
|robust|docx|组合压力|vue-office|全程完成|100.00% (120/120)|100.00% (120/120)|
|robust|pptx|组合压力|office-lite|全程完成|100.00% (120/120)|100.00% (120/120)|
|robust|pptx|组合压力|pptxjs|全程完成|100.00% (120/120)|100.00% (120/120)|
|robust|pptx|组合压力|vue-office|全程完成|100.00% (120/120)|100.00% (120/120)|
|robust|xlsx|组合压力|office-lite|全程完成|100.00% (120/120)|100.00% (120/120)|
|robust|xlsx|组合压力|sheetjs|全程完成|100.00% (120/120)|100.00% (120/120)|
|robust|xlsx|组合压力|vue-office|全程完成|100.00% (120/120)|100.00% (120/120)|
|robust|docx|异常输入|docx-preview|全程完成|10.00% (10/10)|10.00% (10/10)|
|robust|docx|异常输入|office-lite|全程完成|20.00% (10/10)|20.00% (10/10)|
|robust|docx|异常输入|vue-office|全程完成|10.00% (10/10)|10.00% (10/10)|
|robust|pptx|异常输入|office-lite|全程完成|20.00% (10/10)|20.00% (10/10)|
|robust|pptx|异常输入|pptxjs|全程完成|40.00% (10/10)|40.00% (10/10)|
|robust|pptx|异常输入|vue-office|全程完成|10.00% (10/10)|10.00% (10/10)|
|robust|xlsx|异常输入|office-lite|全程完成|20.00% (10/10)|20.00% (10/10)|
|robust|xlsx|异常输入|sheetjs|全程完成|30.00% (10/10)|30.00% (10/10)|
|robust|xlsx|异常输入|vue-office|全程完成|20.00% (10/10)|20.00% (10/10)|
|landing|docx|发布页重取|docx-preview|源字符覆盖|99.81% (38/38) · 99.81% (38/38) · 99.81% (38/38)|99.81% (38/38) · 99.81% (38/38) · 99.81% (38/38)|
|landing|docx|发布页重取|office-lite|源字符覆盖|99.72% (38/38) · 99.72% (38/38) · 99.72% (38/38)|99.72% (38/38) · 99.72% (38/38) · 99.72% (38/38)|
|landing|docx|发布页重取|vue-office|源字符覆盖|99.79% (38/38) · 99.79% (38/38) · 99.79% (38/38)|99.79% (38/38) · 99.79% (38/38) · 99.79% (38/38)|
|landing|pptx|发布页重取|office-lite|源字符覆盖|99.97% (49/50) · 99.97% (49/50) · 99.97% (49/50)|99.97% (49/50) · 99.97% (49/50) · 99.97% (49/50)|
|landing|pptx|发布页重取|pptxjs|源字符覆盖|99.37% (49/50) · 99.37% (49/50) · 99.37% (49/50)|99.37% (49/50) · 99.37% (49/50) · 99.37% (49/50)|
|landing|pptx|发布页重取|vue-office|源字符覆盖|98.89% (47/50) · 98.89% (47/50) · 98.89% (47/50)|98.89% (47/50) · 98.89% (47/50) · 98.89% (47/50)|
|landing|xlsx|发布页重取|office-lite|源文本 D8|100.00% (19/20) · 100.00% (19/20) · 100.00% (19/20)|100.00% (19/20) · 100.00% (19/20) · 100.00% (19/20)|
|landing|xlsx|发布页重取|sheetjs|源文本 D8|100.00% (19/20) · 100.00% (19/20) · 100.00% (19/20)|100.00% (19/20) · 100.00% (19/20) · 100.00% (19/20)|
|landing|xlsx|发布页重取|vue-office|源文本 D8|100.00% (18/20) · 100.00% (18/20) · 100.00% (18/20)|100.00% (18/20) · 100.00% (18/20) · 100.00% (18/20)|

## 需要回查的现象

按文件编号再按行号排序，每类列首例。以下是触发诊断的观测，包括未测量的项目。读数不同可能来自观察范围不同，不能直接断定是渲染错误。完整列表见相应 audit-配置/audit.json。

|配置|测量|现象代码|触发位置|不同文件|首例文件 · 库 · 行号|
|---|---|---|---|---|---|
|three|首测|full-characters-missing-adjacency|63|12|D01 · docx-preview · 638|
|three|首测|full-characters-order-changed|9|3|P02 · pptxjs · 1386|
|three|首测|same-value-different-spelling|15|5|FX01 · vue-office · 385|
|three|首测|same-value-different-spelling-window|3|1|FX06 · vue-office · 165|
|three|首测|text-not-on-same-line|87|12|FD01 · docx-preview · 737|
|three|首测|text-not-on-same-page|3|1|FD06 · office-lite · 1056|
|three|首测|unmeasured-display|66|9|FX04 · vue-office · 88|
|three|首测|unmeasured-displayWindow|60|7|X01 · office-lite · 715|
|three|首测|unmeasured-secondDisplay|9|1|X04 · vue-office · 341|
|three|复测|full-characters-missing-adjacency|63|12|D01 · docx-preview · 638|
|three|复测|full-characters-order-changed|9|3|P02 · pptxjs · 1386|
|three|复测|same-value-different-spelling|15|5|FX01 · vue-office · 385|
|three|复测|same-value-different-spelling-window|3|1|FX06 · vue-office · 165|
|three|复测|text-not-on-same-line|87|12|FD01 · docx-preview · 737|
|three|复测|text-not-on-same-page|3|1|FD06 · office-lite · 1056|
|three|复测|unmeasured-display|66|9|FX04 · vue-office · 88|
|three|复测|unmeasured-displayWindow|60|7|X01 · office-lite · 715|
|three|复测|unmeasured-secondDisplay|9|1|X04 · vue-office · 341|
|more|首测|full-characters-missing-adjacency|132|21|D032 · office-lite · 11|
|more|首测|full-characters-order-changed|18|6|P030 · pptxjs · 1661|
|more|首测|signal-without-viewport-contrast|3|1|D060 · office-lite · 1749|
|more|首测|unmeasured-display|225|26|X001 · sheetjs · 1067|
|more|首测|unmeasured-displayWindow|225|26|X001 · sheetjs · 1067|
|more|首测|unmeasured-literalWindow|8|4|X004 · vue-office · 4117|
|more|首测|unmeasured-secondDisplay|108|12|X010 · office-lite · 1100|
|more|复测|full-characters-missing-adjacency|132|21|D032 · office-lite · 11|
|more|复测|full-characters-order-changed|18|6|P030 · pptxjs · 1661|
|more|复测|signal-without-viewport-contrast|3|1|D060 · office-lite · 1749|
|more|复测|unmeasured-display|225|26|X001 · sheetjs · 1067|
|more|复测|unmeasured-displayWindow|225|26|X001 · sheetjs · 1067|
|more|复测|unmeasured-literalWindow|8|4|X004 · vue-office · 4117|
|more|复测|unmeasured-secondDisplay|108|12|X010 · office-lite · 1100|
|field|首测|complete-resource-incomplete-crop|205|28|ND0196 · docx-preview · 5918|
|field|首测|contrast-without-signal|9|3|NX0189 · office-lite · 2145|
|field|首测|full-characters-missing-adjacency|552|87|ND0066 · vue-office · 2783|
|field|首测|full-characters-order-changed|21|7|NP0925 · pptxjs · 5610|
|field|首测|overlap-exceeds-joint-picture|238|35|ND0336 · docx-preview · 5621|
|field|首测|same-value-different-spelling|11|3|NX0029 · vue-office · 2035|
|field|首测|signal-without-viewport-contrast|3|1|ND0196 · office-lite · 5929|
|field|首测|text-not-on-same-line|1056|121|ND0066 · vue-office · 2783|
|field|首测|text-not-on-same-page|504|62|ND0066 · vue-office · 2783|
|field|首测|unmeasured-display|157|53|NX0029 · vue-office · 2035|
|field|首测|unmeasured-displayWindow|71|22|NX0100 · vue-office · 121|
|field|首测|unmeasured-literalWindow|56|19|NX0100 · vue-office · 121|
|field|首测|unmeasured-secondDisplay|66|12|NX0525 · sheetjs · 242|
|field|复测|complete-resource-incomplete-crop|205|28|ND0196 · docx-preview · 5918|
|field|复测|contrast-without-signal|9|3|NX0189 · office-lite · 2145|
|field|复测|full-characters-missing-adjacency|552|87|ND0066 · vue-office · 2783|
|field|复测|full-characters-order-changed|21|7|NP0925 · pptxjs · 5610|
|field|复测|overlap-exceeds-joint-picture|238|35|ND0336 · docx-preview · 5621|
|field|复测|same-value-different-spelling|11|3|NX0029 · vue-office · 2035|
|field|复测|signal-without-viewport-contrast|3|1|ND0196 · office-lite · 5929|
|field|复测|text-not-on-same-line|1056|121|ND0066 · vue-office · 2783|
|field|复测|text-not-on-same-page|504|62|ND0066 · vue-office · 2783|
|field|复测|unmeasured-display|157|53|NX0029 · vue-office · 2035|
|field|复测|unmeasured-displayWindow|71|22|NX0100 · vue-office · 121|
|field|复测|unmeasured-literalWindow|56|19|NX0100 · vue-office · 121|
|field|复测|unmeasured-secondDisplay|66|12|NX0525 · sheetjs · 242|
|confirm|首测|complete-resource-incomplete-crop|143|20|ND0229 · docx-preview · 407|
|confirm|首测|contrast-without-signal|3|1|NX0132 · office-lite · 671|
|confirm|首测|full-characters-missing-adjacency|312|45|ND0048 · vue-office · 605|
|confirm|首测|full-characters-order-changed|9|3|NP1026 · pptxjs · 110|
|confirm|首测|overlap-exceeds-joint-picture|142|25|ND0229 · vue-office · 429|
|confirm|首测|same-value-different-spelling|8|2|NX1388 · vue-office · 1309|
|confirm|首测|text-not-on-same-line|528|60|ND0048 · vue-office · 605|
|confirm|首测|text-not-on-same-page|225|30|ND0048 · vue-office · 605|
|confirm|首测|unmeasured-display|81|29|NX0132 · vue-office · 693|
|confirm|首测|unmeasured-displayWindow|45|14|NX0132 · vue-office · 693|
|confirm|首测|unmeasured-literalWindow|33|12|NX0648 · vue-office · 3080|
|confirm|首测|unmeasured-secondDisplay|42|6|NX0166 · vue-office · 275|
|confirm|复测|complete-resource-incomplete-crop|143|20|ND0229 · docx-preview · 407|
|confirm|复测|contrast-without-signal|3|1|NX0132 · office-lite · 671|
|confirm|复测|full-characters-missing-adjacency|312|45|ND0048 · vue-office · 605|
|confirm|复测|full-characters-order-changed|9|3|NP1026 · pptxjs · 110|
|confirm|复测|overlap-exceeds-joint-picture|142|25|ND0229 · vue-office · 429|
|confirm|复测|same-value-different-spelling|8|2|NX1388 · vue-office · 1309|
|confirm|复测|text-not-on-same-line|528|60|ND0048 · vue-office · 605|
|confirm|复测|text-not-on-same-page|225|30|ND0048 · vue-office · 605|
|confirm|复测|unmeasured-display|81|29|NX0132 · vue-office · 693|
|confirm|复测|unmeasured-displayWindow|45|14|NX0132 · vue-office · 693|
|confirm|复测|unmeasured-literalWindow|33|12|NX0648 · vue-office · 3080|
|confirm|复测|unmeasured-secondDisplay|42|6|NX0166 · vue-office · 275|
|landing|首测|full-characters-missing-adjacency|342|53|D003 · office-lite · 2409|
|landing|首测|full-characters-order-changed|45|14|P004 · vue-office · 737|
|landing|首测|unmeasured-display|177|20|X003 · sheetjs · 1661|
|landing|首测|unmeasured-displayWindow|177|20|X003 · sheetjs · 1661|
|landing|首测|unmeasured-secondDisplay|150|17|X007 · vue-office · 2288|
|landing|复测|full-characters-missing-adjacency|342|53|D003 · office-lite · 2409|
|landing|复测|full-characters-order-changed|45|14|P004 · vue-office · 737|
|landing|复测|unmeasured-display|177|20|X003 · sheetjs · 1661|
|landing|复测|unmeasured-displayWindow|177|20|X003 · sheetjs · 1661|
|landing|复测|unmeasured-secondDisplay|150|17|X007 · vue-office · 2288|

工具冻结指纹为 65ec48bbd4c6e1eeb8f6d28200b6ab29cceb84045e8eb00f2b6df0d7fd47fb88。
