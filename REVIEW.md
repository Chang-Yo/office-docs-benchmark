# Office Docs Benchmark 1.1.1 独立复核

**按仓库的 Lv.150 条件，缩小到下文所列范围的发布材料通过复核。** 八种配置均从公开输入重新测量。1,124 项按组配对的判断中，**保留 72 项，撤回 115 项，937 项证据不足**。九项在不同条件下方向相反，都在证据不足之列。首测和复测仍有 18 处按方案应当完全相同的观测发生变化，208 项计时中位数超差。仅凭两次组内比较指向同一方就宣布复现，会把 X019 这样的反例算成成功。

这项判定限于冻结版本、列明的环境、具体文档、配置、指标和共同可测的文件。可发布的方向逐项见 `comparison/decision-配置名/decision.json` 的 `accepted`。同一文件和同一对库会反复出现。整套结果不支持综合排名、跨版提速、人类阅读体验、行业占比或跨机器稳定性。此意见须与撤回清单、证据不足清单和差异明细一同使用。我未向外发布文件，也未验收发稿后复核附件的下载链路。

## 复核人、材料和隔离

我是未参与工具实现的 AI 复核者。复核日期为 2026 年 12 月 16 日，以下时刻均为 UTC。首测和复测共用一台物理机器，复测在另建的空目录中使用新的应用依赖、包缓存、浏览器和样本副本。主任务方告知公开版本并协调浏览器使用时段。测量所用命令、库、样本、参照和判据均来自公开材料。这里的独立性仅指复核角色和从公开材料重新执行的过程，不能延伸到外部机构、另一台设备、干净重装的操作系统或独立人类评审。

我此前审读过旧方案、旧标签及取样登记，接触过旧版控制，曾为 1.1.0 独立准备原料，也获悉该版出现过工作表识别问题。这轮阅读了公开说明和样例，知道部分预期。复核没有实行双盲。未读取作者工作区、沿用旧版包或数据，也未参加修复。等待首测完成时，我做了下载、静态核对和安装，未并行做浏览器评测。两套结果在我自己的测量和验收完成后才合并核查。

报告中的路径以复核包根目录为基准。`author/` 指另外取得的[公开首测包](https://github.com/Chang-Yo/office-docs-benchmark/releases/tag/runner-1.1.1)，程序和规则路径相对于[公开提交](https://github.com/Chang-Yo/office-docs-benchmark/tree/15609149e85b791bce3aefc75fd806381c48b77a)。原始行号从 1 开始，JSON 数组下标从 0 开始。按公开 README 重做时，运行目录包含八份报告、审计、控制和交叉复核，额外的 `logs/` 和本文记录独立检查。

- 00:03:54 创建空目录。00:04:17 禁用 Git 凭据与交互，从 GitHub 匿名浅克隆 `runner-1.1.1`，只取单标签。提交为 `15609149e85b791bce3aefc75fd806381c48b77a`。对照 273 个冻结文件，方案序列化指纹为 `65ec48bbd4c6e1eeb8f6d28200b6ab29cceb84045e8eb00f2b6df0d7fd47fb88`。原始 JSON 文件按字节计算的指纹另见 `logs/preparation.md`。
- Windows 11 x64 24H2，26100.10251，Ryzen 7 7840H，16 个逻辑处理器，31.29 GiB 内存。Node 24.21.0，npm 11.19.0，PowerShell 7.7.0，CPython 3.12.10，PyMuPDF 1.28.2。重新安装并核对默认锁定的 59 个包和 11 份库资源。核对 Chrome for Testing 159.0.8154.59 的官方压缩包和 305 个文件，语言 en-US，时区 UTC，缩放比 1。见 `logs/environment.json`、`logs/validation-platform.json` 和 `logs/browser-archive.log`。首测记录的子进程 PowerShell 为 7.7.1。两次均在支持范围内，不能据此排除系统负载、温度或缓存影响。
- 06:21 起核验浏览器与依赖，运行自动控制。`logs/isolation.jsonl` 在多库前、单库前和单库后分别记录隔离状况。复核根目录、克隆及依赖解析路径未发现 Office Lite 源码、安装包或既有成绩，Node 搜索 11 个位置均无该库，解析返回 `MODULE_NOT_FOUND`。此证明限于本次使用的目录与解析路径。
- 06:23 起，DOCX 先比 docx-preview 与 vue-office，PPTX 比 pptxjs 与 vue-office，XLSX 比 SheetJS 与 vue-office。06:36 起只跑 vue-office。两份报告、审计和 `logs/validation-without-lite.json` 完成后，06:46:44 才将公开 `office-lite@0.1.7` 安装到独立的相邻目录。完整性标记和 18 份资源核查见 `logs/setup.json`。克隆本身仍解析不到该包。随后依序跑 three、more、field、confirm、robust、额外 CSV 核验和 landing。各组仅正式运行一次，未选跑或用替代文件补位。
- 12:53 最后一组完成，12:54:36 锁定 `logs/validation-own-runs.json`。12:54:52 才匿名获取首测压缩包，SHA-256 为 `97bbba26d9058fef28befcddece5be6764b134a8acc5ab8d0d4920a712fe21ff`。使用本轮公开源码运行 `node validation/study.ts author . comparison`，于 12:57:04 完成。`comparison/verification.json` 的 SHA-256 为 `360ffdf89097f0344d0ca4f8097c925568a04b8578232645cefccb0a35462199`。后续用独立 Python 计算复算，复算与从公开输入重新运行分别留档。

## 样本从哪里来

`logs/validation-preregistration.json` 逐字节核对了 `field-selection-1`、`confirm-selection-1`、`landing-selection-1` 对应的取样登记与正式标签。`logs/validation-selection.json` 复查候选顺序、分层和公开筛选日志。field 在 236 项中选 192，另 44 项有排除原因。confirm 在原 9,282 个候补中先划开 64 个 CSV 留样，再审 119 项，录取 96 项，排除 23 项。这证明公开记录内部可核对，无法据此证明从未有人看过候补，或为所有筛除件作独立安全判定。

详细测量的 498 份文件包括 24 份自制样例和 474 份公开来源文件。后者 DOCX 162 份、PPTX 163 份、XLSX 149 份。其中来自同一公开语料的 field 与 confirm 各格式合计 96 份有上游 Office 导出。field 已用于发现问题，confirm 单列验证。两者来源相同，适用人群仍有限。核心组的 24 份功能样例参与正式测量，另行运行的已知答案控制和 64 份 CSV 核验材料不计入参赛成绩。

- 旧清单的 180 份里，online 取到 57 份，landing 在发布页另取 108 份，按原字节指纹互不重叠。原标签为中文的 70 份均在其中。另 15 份缺口为 1 份 Word 和 14 份 Excel，沿用选样日的失败或指纹不符记录，本次没有重新判定这些链接今天是否可用。`comparison/findings.md` 逐组列出来源缺口。历史语言标签不支持中英文优劣推断。
- 这次 Zenodo 串行取得 104 个发布页和 108 个文件。X008 的页和文件均一次成功，见 `logs/acquisition-landing-1797379525530.jsonl` 第 268 至 270 行。1.1.0 时 X008 曾两次返回 HTTP 500。完成本次交叉复核后，才把本人旧日志第 272 至 275 行原样提取为 `logs/acquisition-history-110.jsonl`，来源和指纹见 `logs/validation-history-110.json`。仅作历史附件。
- 快速稳定性和异常组另有 3,970 个输入。共 4,468 个编号，按原始字节去重为 4,465 份。差额来自刻意错配格式的 FD01/BX008、FP01/BD008、FX01/BP008。multi、single、three 共享 45 份。核对了 1,604 份派生参照文件。字节指纹不同仍可能套用同一模板，field 的 NP0016、NP0782、NP0287 具有重复的可核字段，须另看剔除重复字段后的判定。

## 两次测量有多接近

一个位置指一个预先安排的调用或质量任务。详测每份文件每家库每次实验 27 个位置，包含预热和独立质量任务。robust 每个文件每家库只开一次。下表列出复测程序记录的实际起止，首测与复测逐位置的任务状态相同。未完成包括拒绝、无内容信号、超时和被阻断项。单库及单轮检查只记录测量事实。

| 配置 | 起止时间 | 文件数 | 每次位置数 | 每次未完成 | 固定观测变化 | 辅助变化 | 保留 | 撤回 | 证据不足 | 其中反转 |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| multi | 06:23:02–06:35:59 | 45 | 2,430 | 216 | 0 | 0 | 10 | 0 | 166 | 1 |
| single | 06:36:17–06:45:55 | 45 | 1,215 | 216 | 0 | 0 | 0 | 0 | 0 | 0 |
| three | 06:47:03–07:02:48 | 45 | 3,645 | 216 | 0 | 0 | 21 | 0 | 507 | 2 |
| more | 07:03:28–08:15:04 | 57 | 4,617 | 92 | 0 | 3 | 18 | 19 | 65 | 0 |
| field | 08:21:25–09:42:10 | 192 | 15,552 | 162 | 5 | 3 | 14 | 30 | 64 | 1 |
| confirm | 09:44:52–10:28:07 | 96 | 7,776 | 54 | 4 | 3 | 5 | 27 | 76 | 5 |
| robust | 10:29:05–11:26:39 | 3,970 | 11,910 | 1,536 | 9 | 0 | 0 | 0 | 0 | 0 |
| landing | 11:32:20–12:53:33 | 108 | 8,748 | 108 | 0 | 1 | 4 | 39 | 59 | 0 |
| 合计 | | 按字节去重 4,465 | 55,893 | 2,600 | 18 | 10 | 72 | 115 | 937 | 9 |

固定观测包括状态、原因、内容单元数、断图、拦截、质量计数和差异明细。辅助变化涉及视口和覆盖信号。两类在 confirm 第 4312 行重叠一次，实际涉及 27 个位置。各组两次参照指纹一致，未见程序归为工具故障的位置。详见 `comparison/findings.md`、`logs/validation-cross-check.json` 及各组 `audit.json`。

首测或复测单独标成组内稳定，仍须在两边都有相同配对文件、方向一致、无相关冲突且满足冻结条件才可保留。撤回理由有计时超差或无读数 78 项、辅助变化 55 项、固定差异 17 项、未在两边同时稳定 6 项、方向变化 5 项、配对集合变化 2 项、特殊工作表范围 2 项。理由可以重叠。方向变化也可能是一边从稳定变为无法判断，不能将这 5 项与条件反转的 9 项相加。

- 保留的 72 项含计时 45、质量 27。按 DOCX、PPTX、XLSX 分为 22、8、42。忽略 multi 与 three 的配置差异，按格式、原样本组、库对、指标计 62 种组合。这个计数仍含相同文件、相同库和相关指标，不能作为 62 次独立发现。
- 29,322 项同文件、同库、同轮、同阶段计时中位数中，28,353 项在容差内，208 项超差，761 项缺读数。超差中 140 项两次尝试范围分离，68 项相交。缺读数中，711 项两边都有未完成的尝试，48 项两边均缺事件信号，另 2 项只有首测缺信号。均按缺测保留。robust 不做计时比较。
- 2,600 个未完成位置中含 36 个被前序失败阻断的位置。`more/records.jsonl` 第 116 行 X048 的 vue-office 重开超时，第 117 至 120 行沿用上下文的任务无法继续，第 121 行独立质量任务成功。不能把这五个未完成记成五次独立超时。robust 中 30 个异常样本共 90 个位置，62 个拒绝、18 个有内容信号、6 个无信号、4 个触发风险分类。普通拒绝可能合理。仅凭风险分类或拦截计数也不能做安全性裁定。

## 可以复查的异常

### X019 的两项计时主张为什么撤回

1. 打开 `comparison/decision-landing/decision.json` 的 `withdrawn[31]` 和 `withdrawn[35]`。office-lite 与 vue-office、SheetJS 与 vue-office 的首次打开至短暂稳定时间 `fresh-ready-ms`，两次各有同一批 19 份 XLSX，各自在单次报告中稳定。两项均只有 X019 触发超差。
2. `comparison/decision-landing/timing.jsonl` 第 64 行指向两包的 `landing/records.jsonl` 第 4969 至 4971 行。第 2 轮 vue-office 三次新上下文调用都成功。取到的毫秒数如下，表中显示一位小数。

| 运行 | 第一次 | 第二次 | 第三次 | 中位数 | 与中位数相差的绝对值的中位数 |
|---|---:|---:|---:|---:|---:|
| 首测 | 5,731.8 | 6,025.1 | 5,721.9 | 5,731.8 | 9.9 |
| 复测 | 8,199.5 | 9,697.2 | 10,128.8 | 9,697.2 | 431.6 |

3. 两次中位数相差 3,965.4 毫秒。允许差值取 32 毫秒和较小中位数 20% 中较大者，为 1,146.36 毫秒。最慢的首测仍快于最快的复测。输入、库配置、任务状态和参照均无变化，现有记录无法把差异归因于具体的系统负载、缓存或渲染路径。
4. 保留全部尝试，撤回上述两项。剔除 X019 后再发布其余 18 份的结果会改变原先的配对条件，本次未这样处理。

### 缺测、质量计数和拦截

- NX3887 的 SheetJS 第 1 轮重开在首测 `confirm/records.jsonl` 第 435 行调用成功，首个视口信号和短暂稳定事件的时刻都缺失。复测同一位置得到 2,612.9 和 2,616.3 毫秒。协议要求该阶段每次都能测到，不能用余下五次首测求中位数。见 `comparison/decision-confirm/timing.jsonl` 第 7、8 行及同目录 `decision.json` 的 `withdrawn[25]`、`withdrawn[26]`。两边共同配对数分别是 29 和 30，且特殊表排除复查也影响判断。成功回调不等于画面已经可读。
- field 和 confirm 共 9 处固定差异涉及幻灯片画面。以 `field/records.jsonl` 第 4433 行 NP0286 为例，pptxjs 在 11,606,205 个参照像素中，任一通道差大于 40 的像素从 1,352,180 变为 1,352,194。变化虽小，确定性检查要求完全一致。`comparison/decision-field/decision.json` 的 `withdrawn[16]` 同时列出第 4433、9999、13302、14467 行，64 份共同文件上的相应比较被撤回。
- robust 的 9 处固定差异中有 7 处断图数变化、1 处内容单元数变化、1 处拦截数变化。T2011 的 vue-office 在 `robust/records.jsonl` 第 11525 行由 0 次拦截变为 3 次。只能分别报告两次值。没有独立证据解释差异机制，不能把快速检查升级为对库稳定性或安全性的保证。

## 已知答案和真实文档

我在 00:09:09.956 根据公开题目、规则和示例写下 `logs/validation-expectations.json`，早于本轮安装和控制。原始 SHA-256 为 `2faae90d4b66fa44539ef82f023733c8bf2ee9994ecad2a7cd8f13326f2a8053`。原算式在 `logs/validation-arithmetic.txt`。自动控制的预期与实测逐行对照见 `logs/validation-controls.jsonl`，872 行均吻合，其中包含重复轮次和多个字段。`controls/results.json` 记录 24 组检查和 25 个能被拦下的错误案例。`screen-controls/observations.json`、`reference-controls/results.json` 另有画布、工作表、视口、PDF 和 CSV 验证。

我原估至少 608 项证据不足。事前复查发现，PPTX 的直接图片位置可以从源文件取得。01:09 已在 `logs/validation-scope-correction.json` 单列更正，保留原文件。因样本不足确定受限 560 项，另有确定缺参照的 36 项，合计下界 596。实测的 937 项还包括其他缺测和稳定性不足。这解释了为什么即便完整执行方案，也不能从 1,124 项中任意挑选结论。

**控制中的误判实例。** 以下行为可在 `controls/real-controls/records.jsonl` 按行核对。控制使用专门构造的输入和输出，均在正式成绩之外。

| 行 | 改变的因素 | 实测和边界 |
|---:|---|---|
| 165 | D12 调换阅读顺序 | 字符 3/3，邻接 0/2，顺序 2/3。字符全部出现也会漏掉顺序错误。 |
| 176 | P12 原位换图 | 位置、尺寸和重叠各 1/1，图片联合匹配与位图资源各 0/1。单看框会把错图判好。 |
| 11、33 | P15 加额外空页，P16 改比例 | P15 像素差为 0/10,000，页数 0/1。P16 像素差为 120/10,000，纵横比 0/1。要保留页框检查。 |
| 110 | X19 分开检查工作表和地址 | 首表小窗口源文字 0/1，第二表 1/1，数字 3/3。一个窗口无法代表另一张表或另一类字段。 |

**X01 的独立分母。** 01:13 在核心组真实 XLSX 中按编号选择 X01。它属于公开试跑例，因此只用作计算核对。01:17 前已用 Python 标准库的两种 XML 读取方法检查自己取得的源文件，未用评测器解析或计分。第一次用第二种方法时假设工作簿必有共享字符串表，出现 KeyError。改按实际文件中的直接字符串类型逐格核对，三次尝试都在 `logs/validation-real-denominator.json`，选择记录为 `logs/validation-real-selection.json`。

- A1 至 D8 的 32 个位置中，25 个为文本类型，去掉 7 个空文本后有 18 个计分地址。A1 至 AX200 范围内定义了 2,200 格，807 个文本类型中 183 个空白，故应计 624 个地址。去重只有 620 种文字，若按不同文字数作分母，会漏计四个地址。范围外另有 66 个已声明单元格。
- `multi/references.jsonl` 第 39 行提供来源计数。`multi/records.jsonl` 第 473 行的 SheetJS 分别为 18/18 和 624/624。第 484 行 vue-office 接口拒绝，属于任务未完成。`three/records.jsonl` 第 715、726 行 office-lite 和 SheetJS 在相同两项均吻合。`logs/validation-real-observed.json` 保留完整三组核对。X01 没有 Office 导出，不能把文字地址吻合解释成数字格式、整表或可读性正确。

**特殊工作表和真实误判。** 看到结果后另查 field、confirm 中所有标记为特殊工作表的文件及 NX0132，用源格式独立核对顺序和可核文字分母。`logs/validation-special.json` 的五份都吻合。NX0189 的首个可见标签是图表，NX0679 和 NX4456 的工作表名边缘有空格。confirm 只验证到 NX4887 的图表夹在数据表之间，未再次验证边缘空格类文件。

- NX4887 可见的前两张数据表位于第 1 和第 3 个标签。在 `confirm/records.jsonl` 第 2189 行，vue-office 虽调用成功，但绘制归属不清，不能计作零分。第 2200、2211 行另两库在首表小窗口均为 7/7，第二表均为 5/5，首表大窗口却分别为 22/24 和 24/24。
- confirm 的 54 个未完成位置都来自 NX0132。首表没有单元格，含一个有文字的图形，第二表含 653 个已声明单元格。第 671、682 行两家库被判无内容信号，第 693 行另一家有信号。见 `logs/validation-empty-first.json`、`logs/validation-first-drawing.json` 和 `logs/validation-first-drawing-text.json`。这里只能确认采集条件和文件结构。将技术性空白理解为文档没有内容，会造成误判。
- `audit-field/audit.json` 中 91 张表有 6 张无文字锚点、2 张地址冲突，后者均为 NX4513，分别为 0/15 和 0/12。`audit-confirm/audit.json` 中 44 张表有 5 张无文字锚点、1 张冲突。锚点是原件中可与导出文字按地址核对的文本格。无锚点或冲突时暂停该表的 CSV 项。额外 64 份留样中 12 份未通过结构预检，52 份进入核对。两次 `csv-audit.json` 内容一致，71 张表中能完整核对的由 54 增至 64，新增 10、失去 0，另有 6 张无文字、1 张冲突。只支持这一批表的核对覆盖提升，不能由此断定数字、公式、日期或实际排版均正确。

## 方向、幅度和条件

在详细测量中，每份文件每家库每轮为各质量指标单独形成一个结果。计时分首次打开与同页重开，分别观察接口回调、首个视口信号和短暂稳定。前两轮 1280 × 900，第二轮交换库的运行顺序并先测重开。第三轮 900 × 720，改变起始库并减少重复次数。因此轮次、时间和窗口同时变化，发现反转时不能只归因于窗口。

我另外用 Python 标准库从逐次记录重建状态、计时中位数及文件内波动，按文件重算成对差异、跨轮共同文件、区间和各项决议。重抽样时每次取整个文件上两家的差值，重复 2,000 次，按升序取第 50 和第 1950 项。对照了 14,466 个区间计算单元和剔除重复字段、特殊表后的判定。独立复算未发现决议不一致。端点计算允许 10 的负 12 次方舍入误差，原始确定性观测仍按精确值比较。见 `logs/validation-cross-check.json` 和 `logs/commands.jsonl` 中 `cross-check`。这些区间仅描述当前样本的变化，未做市场抽样或多指标显著性检验。

- **保留实例。** `comparison/decision-confirm/decision.json` 的 `accepted[0]` 在 32 份 DOCX 上，docx-preview 减 office-lite 的同页同词位置命中率首轮为 −28.20 个百分点，重抽样区间为 −39.92 至 −18.17。参照为上游 Office PDF 词块，中心横纵坐标分别容许页宽高的 1%。三轮该结果一致。`accepted[1]` 则在 30 份 XLSX 上，office-lite 减 SheetJS 的大窗口 CSV 显示文字匹配率首轮为 −6.66 个百分点，区间为 −14.19 至 −0.64。第三轮为 −7.45。两个指标各回答各自的问题。
- **反转实例。** 复测 field 第 1 轮 62 份 PPTX 上，pptxjs 减 vue-office 的同页同词位置命中率，容差 1% 时为 −4.79 个百分点，3% 时为 +8.10 个百分点。confirm 的 32 份对应为 −5.65 和 +2.33。两批都随容差反转。见两组 `decision.json` 的 `insufficient[49]` 和 `insufficient[53]`。全部 9 项的轮次、指标、误差带倍数、方向和差值在 `logs/validation-impact.json` 的 `reversals`，其中 A 和 B 为指标条目标出的第一方和第二方。
- **速度与画面的取舍。** 事后按冻结规则重算第 3 轮 DOCX 上 office-lite 和 vue-office 的 `fresh-ready-ms` 与 `pixels40`。耗时与画面差都越小越好。只在两项都有读数、时间差超出约定容差、画面差超过 2 个百分点时计明确取舍。field 有 63 份共同可测，其中 31 份较快一方的画面差更大。confirm 为 32 份中的 16 份。`logs/validation-impact.json` 的 `tradeoff` 可逐文件回查。质量和时间来自同一文件上的不同任务。这项核对用于解释边界，未另增排名。

## 逐项验收

各行日期与复核人相同，均为 2026-12-16 同机独立目录的 AI 复核者。工具和方案均为 1.1.1，依据契约 v3.0 与 `LEVELS.md` 第 1 版。三格式指 DOCX、PPTX 和 XLSX。每行判定只覆盖本行写明的场景和限制。前 17 项与最后 5 项均需成立，不按数量折算等级。

| 等级与要求 | 格式、场景和主张 | 证据位置 | 判定 | 缺口、影响范围与复核办法 |
|---|---|---|---|---|
| Lv.10.1 事前方案 | 三格式正式测量 | `standard/PLAN.md`、`standard/freeze.json`、`logs/validation-preregistration.json` | 通过 | 核对冻结指纹。试跑例 X01 单列说明，不能用来证明泛化。 |
| Lv.10.2 样本去向 | 三格式清单、排除和候补 | `standard/SELECTION.md`、`logs/validation-selection.json`、`logs/validation-own-runs.json` | 通过 | 旧清单仍缺 15 份，不补位。错配类型须按字节去重。 |
| Lv.10.3 逐次记录 | 八份配置的输入、环境与失败 | 各组 `plan.json`、`records.jsonl`、`events.jsonl`，`logs/environment.json` | 通过 | 重开受阻与单次失败分开查。见 X048。 |
| Lv.10.4 汇总追溯 | 三格式的分母与缺测 | 各组 `files.jsonl`、`summary.json`、`report.md`、对应 `audit.json` | 通过 | 实测零、无对象、测不到、未完成分开。X01 和 X019 可从原始行重建。 |
| Lv.20.1 已知答案 | 三格式全部正式质量和计时指标 | `controls/results.json` 第 5、7、20、22、23 组，`logs/validation-controls.jsonl` | 通过 | 45 个质量字段有相符和不符例。1%、20%、80% 差异按 P03、P02、P01 排列。无共同文件不能判优。 |
| Lv.20.2 错误检测 | 缺失、重计、改动结果 | `controls/negative.json`、`controls/results.json` 第 24 组 | 通过 | 25 个反例包括删失败、改状态和重复记录。即便重写外层校验值，改坏的报告也能被检出。 |
| Lv.20.3 库名公平 | 换名、换基准、全部落后 | `controls/exchange/`、`controls/all-loss-complete/`、`controls/results.json` 第 6、12、14、20 组 | 通过 | 换名同时交换声明，逐文件数值及范围保持。改减法基准只调整方向。全负仍出报告。 |
| Lv.20.4 版本诊断 | 控制输入的同规则前后比较 | `controls/version-delta.json`、`controls/version/`、`controls/known.json` | 通过 | P03 从 0.80 到 0.15 改善，P01 恶化，P02 不变，Z02 无法比较。该验证不能证明真实库升级。 |
| Lv.40.1 指标含义 | 文字、图像、单元格、技术事件 | `standard/PLAN.md`、`controls/real-controls/records.jsonl`、`logs/validation-impact.json` | 通过 | 保留位置、像素、图块阈值的条件变化。32 毫秒来自约两帧的技术量级，未做人类校准。 |
| Lv.40.2 受控及真实反例 | 三格式的单因素控制及新样本 | `controls/real-controls/`、`audit-confirm/audit.json`、`logs/validation-special.json` | 通过 | 对照 D12、P12、X19 与确认组。NX0132 说明无信号的解释风险。额外表名空格类仍缺新的实证。 |
| Lv.40.3 独立参照 | 仅客观字段、坐标和事件 | `reference-controls/results.json`、`screen-controls/observations.json`、`logs/validation-real-denominator.json` | 通过 | 独立核对源文件、上游导出和已知画面。无盲评者或阅读任务，排除体验主张。 |
| Lv.40.4 限定用途 | 依据预定规则停止误导性读数 | `audit-field/audit.json`、`audit-confirm/audit.json`、`csv-audit.json` | 通过 | NX4513 地址冲突不计 CSV。仅再验证额外 71 张表的核验覆盖。 |
| Lv.80.1 样本范围 | 浏览器预览的真实组和专门任务 | `logs/validation-selection.json`、`comparison/findings.md`、各组 `strata.md` | 通过 | confirm 新增 96 份且与 field 原始指纹无交集。来源相同。自制、压力和异常任务分列。 |
| Lv.80.2 成对比较 | 共同可测文件和全部任务 | 各组 `summary.json`、`logs/validation-impact.json` 的 `tradeoff` | 通过 | 列出全体完成情况。计时与质量分别按文件对应，见 31/63、16/32 的取舍例。 |
| Lv.80.3 波动与幅度 | 文件内计时和文件间差异 | 各组 `files.jsonl`、`logs/validation-cross-check.json`、各组 `decision.json` | 通过 | 文件内取中位绝对偏差，文件间整体重抽成对差值。不能把轮次充当样本数。 |
| Lv.80.4 更换条件 | 三轮、顺序、窗口和阈值 | 各组 `plan.json`、`comparison/findings.md`、`logs/validation-platform.json` | 通过 | 仅在同一设备、同一浏览器。robust 单轮无稳定结论。变更同时发生，不能单独归因。 |
| Lv.80.5 稳定性边界 | 反转条件及不足 | `logs/validation-impact.json` 的 `reversals`、各组 `decision.json` | 通过 | 至少五份共同文件且方向、区间满足规则才判组内稳定。九个反转均不保留。 |
| Lv.150.1 独立与公平 | 先双库再单库，之后才加入可选库 | `logs/isolation.jsonl`、`logs/validation-without-lite.json`、`logs/setup.json`、Lv.20.3 | 通过 | 无 Lite 时先核验 2,430 和 1,215 个位置。单库配对数 0。隔离范围见前文。 |
| Lv.150.2 指标与诊断 | 已知答案、实证和逐行追查 | Lv.20 至 Lv.80 各项、`comparison/decision-landing/timing.jsonl` 第 64 行 | 通过 | X019 从两个组内方向追至六次读数。超差原因仍未能归因，两项均撤回。 |
| Lv.150.3 公开材料 | 从公开标签到匹配的首测包 | `README.md`、`logs/acquisition.log`、`logs/preparation.md`、`logs/validation-console.jsonl` | 通过 | 样本和参照按指纹重取。只证实这次可取得，不担保上游长期在线。 |
| Lv.150.4 独立运行 | 八份正式报告的全新测量与交叉复核 | `logs/commands.jsonl`、`logs/validation-own-runs.json`、`comparison/verification.json` | 通过 | 冻结期望在先，八份测量与审计均早于首测包获取。同机 AI 独立复跑，不推及其他机构。 |
| Lv.150.5 处理不一致 | 各组最终保留范围 | `comparison/findings.md`、各组 `decision.json` 与 `timing.jsonl`、`logs/validation-impact.json` | 通过 | 限随本记录完整列明差异的交付。撤回 115 项，证据不足 937 项。若省略差异或扩大范围，本判定不适用。 |

## 怎样核对复核记录

1. 先核对 `logs/preparation.sha256.txt`。其中 26 份准备文件以 `logs/` 为基准，后续使用单独的新日志。该清单的 SHA-256 为 `8282b00e8f895192d65d19bb4c87433d8fdec03b5a8dbcaea0febfb0f87ae557`。静态准备文件按当时进度原样保留，其中的待办结果见本文。
2. `logs/commands.jsonl` 从浏览器解压起，按 `id` 配对 69 个开始与结束事件。`logs/validation-console.jsonl` 中同一 `id` 的 `redactedOutput` 按 JSON 解码后直接编码成 UTF-8，可核对 `outputHash`。保留原换行。命令和输出均经路径脱敏，准备阶段命令在相应的 `.log` 内。浏览器评测逐个运行。multi 期间另有约 0.19 秒的本地已知答案比对，额外 CSV 核验期间另有工作表结构检查，均未启动第二个渲染任务。
3. 69 个命令中仅 `preinstall-recheck` 返回 1。我最初把计划位置数当作文件、库、轮次汇总行数。在控制流程之外复查后，按 `files.jsonl` 核对实际 270 和 135 行，`preinstall-recheck-2` 返回 0，随后才安装可选包。原断言和输出均保留。没有改动评测器、重跑测量或放宽公开标准。
4. 以 `logs/validation-own-runs.json` 核对八组运行时间、指纹和取得记录。`csv-audit.json` 与我的 `cache/csv-holdout/csv-audit.json` 逐字节相同。交叉检查还核对了首测清单 266 项与 `comparison/verification.json` 所列 19 项。复算 `study` 时，应保留公开 README 的目录布局，尤其是 CSV 原缓存位置。
5. `review-manifest.sha256.txt` 使用复核包根目录的相对路径，列出本文、`csv-audit.json` 和 `logs/` 下 56 份文件。测量与交叉报告另有各自的校验清单。公开复核记录仅提供编号、计数、方法、公开来源标识和指纹。判断是否保持原始范围，先查 `accepted`，再核对对应的原始明细和撤回记录。
