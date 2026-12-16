# 1.1.1 验收记录

**按本仓库第 1 版标准，本次列明的公开范围通过 Lv.150 技术验收。** 验收对象为 DOCX、PPTX、XLSX 在单一 Windows 与 Chrome 环境里的客观观测和两套结果共同支持的方向。复核角色为未参与实现的 AI。全部 22 项按下表逐条核对，等级不代表某家库获胜。没有其他机构或人类专家的独立认证。

每次实验均覆盖 8 个配置、4,465 份不同的输入，留下 55,893 个计划位置。1,124 项比较保留 72 项、撤回 115 项，其余 937 项证据不足，含全部 9 项方向反转。**没有跨格式总分。** 可引用的配对方向仅限 comparison 各组 decision.json 的 accepted，并附上组别、版本、共同文件、轮次、指标、差值和取值范围。72 项中有 10 项跨配置重复，按格式、样本组、库对和指标合并后为 62 种组合。

## 判定依据

执行 [契约 v3.0](PROTOCOL.md) 与 [等级标准第 1 版](LEVELS.md)。本记录按同一范围逐项验收，数字表示发展阶段。保留结论详见 [两次测量的交叉复核](RESULTS.md)，撤回理由和未解决问题见 [差异追查](VALIDATION.md)，复核者的独立意见见 [复核记录](REVIEW.md)。

- 日期、复核角色与环境。2026-12-16 UTC。首测由参与实现的 Codex 执行，复测由未参与实现的复核代理执行。两次均为 Windows 11 24H2 26100.10251、Chrome for Testing 159.0.8154.59、Node 24.21.0，具体安装和脱敏日志分别见 [RUN.md](RUN.md) 与 [REVIEW.md](REVIEW.md)。复核者接触过旧版，记录了已知信息和事前预期，未声称双盲。
- 初次运行与重测使用 [同一提交](https://github.com/Chang-Yo/office-docs-benchmark/tree/15609149e85b791bce3aefc75fd806381c48b77a)、[实验方案](standard/PLAN.md) 和 [文件指纹](standard/freeze.json)。程序核对的冻结指纹为 `65ec48bbd4c6e1eeb8f6d28200b6ab29cceb84045e8eb00f2b6df0d7fd47fb88`。
- 证据目录名对应 [公开附件](https://github.com/Chang-Yo/office-docs-benchmark/releases/tag/v1.1.1) 解压后的 author、review、comparison、earlier、withdrawn。复算命令见 [VERIFY.md](VERIFY.md)。下表未特别指定角色时，证据路径在 author 和 review 中各有一份。保留记录包含不一致的尝试。
- 参与者见 [固定配置](standard/engines.json)。脚本以技术事件判断任务完成。时间只对应程序事件，字符、单元格和图像读数只反映所检查的局部特征。关于人的理解、主观阅读体验和偏好的主张均未提出。此类主张需要匿名随机盲评和独立人类判断。
- 参与实现的团队同时维护 Office Lite。首次与复核共享同一台机器，独立性限于实现角色、安装与输入来源、运行及判断。人类复现、异机构复现、跨浏览器和跨设备的结论超出这套证据的范围。

## Lv.10 · 记录

|要求|证据与核查方法|判定|
|---|---|---|
|先定方案与重测条件|[初始选样](standard/SELECTION.md)、[扩展登记](https://github.com/Chang-Yo/office-docs-benchmark/tree/field-selection-1)、[发布页登记](https://github.com/Chang-Yo/office-docs-benchmark/tree/landing-selection-1)、[追加验证登记](https://github.com/Chang-Yo/office-docs-benchmark/tree/confirm-selection-1) 和工具标签先于对应正式测量。plan.json 区分正式、试跑、控制|通过 · 事前锁定|
|可追踪的样本、排除与候补|[明细清单](standard/sets) 中逐项保留编号、来源、长度或内容指纹，含首次 123 份缺口。外部扩展选入 192 份，4,739 份排除，9,282 份候补。新组从中选入 96、预留 64、排除 23、剩余 9,099 份。取得日志见 logs|通过 · 缺额保留|
|每次尝试与错误归属|各组 plan.json、events.jsonl、records.jsonl 与 raw.sha256.json。按位置保留成功、空白、报错、超时、阻断和工具缺口。每条记录须在本次开始与结束之间|通过 · 阻断计入计划数|
|从汇总还原分母|各组 files.jsonl 的 start、end 对应原始行号。summary.json、report.md 和 report.html 从同一组记录重新核验。audit-组名/audit.json 另行计算分母、每轮中位数和可配对数量|通过 · 缺测与零分分列|

## Lv.20 · 已知答案

|要求|证据与核查方法|判定|
|---|---|---|
|正常、错误、边界、排序|[手写预期](standard/checks.ts)、[画布与图像](validation/observations.ts)、[导出校验](validation/exports.ts)。复核方预期见 review/logs/validation-expectations.json 及 [事前指纹](VERIFY.md#复核方提前写下了什么)。controls/capture 的 P03、P02、P01 在像素差上依次为 80%、20%、1%。另一组分开记录实测零、缺测与未完成，双方无交集时不判胜负|通过 · 可观测指标|
|能发现错误|24 组已知答案、25 个反例见 controls/negative.json、controls/results.json 和 controls/events。反例包含伪造外层校验后的报告、漏记、重复、分母改动、缺测误判。审计核对并发异常并保留原始事件|通过 · 已知错误会被拦截|
|换名、换基准、全部落后|controls/exchange、controls/all-loss、controls/all-loss-complete 和 controls/paired。名称和声明一同交换，数据归属随名称改变。单项及全程完成率落后也能出报告。基准反转时交换优势计数和区间方向|通过 · 单库不排名|
|从异常追查版本差异|controls/version、controls/version-delta.json 核对改善、恶化、无明显变化、无法比较。真实追查见 [差异追查](VALIDATION.md)。用同方案 version 对比，历史不同方案只追查方法变化|通过 · 控制输入验证|

## Lv.40 · 解释边界

|要求|证据与核查方法|判定|
|---|---|---|
|定义、参照、阈值与敏感性|[实验方案](standard/PLAN.md) 说明可见信号、已绘网格、字符、图片、画面的适用范围和盲点。用像素 20、40、60 等多种界限核查方向，单次记录在 summary.json 的 sensitivity|通过 · 解释限于技术事件和字段|
|单变量控制与未用成绩调参的实文档|controls/real-controls、screen-controls/observations.json、reference-controls/results.json 对应控制变化。先前 field 的 192 份已见到阶段结果。confirm 的 96 份在修正后才按固定规则渲染。静态地址修正曾用 field 的 64 份 Excel，另以 csv-audit.json 的 64 份候补检查，这批候补没有参赛成绩|通过 · 另测 96 份|
|主张和验证方式一致|仅保留可核对的客观主张。自制文件使用独立桌面 Office 输出和 LibreOffice 校准。外部文件按可取得的发布方 PDF、CSV 或源字段分别验证。references.jsonl 记录参照差异。主观体验盲评条件在本范围不适用|通过 · 限客观主张|
|误报、漏报与收窄解释|audit-组名/audit.json 的 warnings 与 [差异追查](VALIDATION.md) 包含代理指标可能误导的具体案例。仅按事先定义的可测项解释。地址冲突、无锚点、观察不到的画布或屏外范围均保留缺口|通过 · 误判边界保留|

## Lv.80 · 适用范围与稳定性

|要求|证据与核查方法|判定|
|---|---|---|
|样本覆盖与独立验证|专项、长文件、重访、留出、扩展、历史可得性与压力样本分表，来源、语言、长度见 strata.md。既有留出已用于旧轮，不再算首次见到。扩展和追加验证分别按上游信息划分四层，防止用参赛成绩选样|通过 · 限固定来源|
|配对、完成与取舍|report.md 每项按文件编号给出共同可测范围、两侧完成情况和主质量取舍。无交集不发布优势。分组的绝对均值使用各自分母，禁止直接相减|通过 · 共同样本分开列|
|文件内波动与文件间差异|files.jsonl 按阶段保留重复测量的中位数及绝对偏差的中位数。summary.json 按整份文件的配对差重抽 2,000 次，保留差值和区间。同源模板可能使区间过窄|通过 · 仅描述本批文件|
|独立轮次和条件变化|详细测量使用三个轮次，前两轮改变顺序，第三轮改用窄视口，另查阈值变化。稳定性与异常组只是一次打开任务，不能据此推断速度。参见 plan.json、events.jsonl 和 comparison/decision-组名|通过 · 限同机三轮详测|
|事先分级和反转|[复核算法](validation/reconcile.ts) 只考虑两次均组内稳定且方向相同的结果。comparison 各组 decision.json 按 accepted、withdrawn、insufficient 分列，记录首测与复测反转和撤回理由|通过 · 反转不保留|

## Lv.150 · 正式发布条件

|要求|证据与核查方法|判定|
|---|---|---|
|独立与公平|两套 logs、multi 和 single 证明先运行两家再单家，在可选安装前检查依赖与源码隔离。换名与落后实验证据见 Lv.20|通过 · 无可选包独立运行|
|指标与诊断|两套控制和审计记录、[异常定位](VALIDATION.md) 与 [复核报告](REVIEW.md)。从文件、版本、阶段到原始差异和支持范围|通过 · 诊断可追查|
|公开材料齐备|[固定版本说明](https://github.com/Chang-Yo/office-docs-benchmark/tree/runner-1.1.1)、浏览器和依赖完整性、上游链接、24 份受控材料及独立参照、测量命令、各包 manifest.json。第三方原件在上游按原有条件取得|通过 · 固定版本可重取|
|独立运行|review/logs/commands.jsonl、validation-console.jsonl 与 validation-own-runs.json。复核者先从公开来源重取，06:23–12:53 UTC 在隔离目录新测 55,893 个位置，12:54 锁定记录后才取得首测包。未用首测输出代替复测。发布者使用这两套记录重建了交叉报告，76 个文件与复核者原始交叉报告逐字节相同。另查 review/logs/validation-cross-check.json 中的独立复算|通过 · 同机独立目录 AI|
|处理不一致|comparison/decision-组名 下的三种差异明细和 decision.json。18 个固定读数变化位置、10 个辅助变化位置，计时 208 项超差、761 项缺测。X019、NP0286、NX3887 等保留原始证据和撤回解释。两次的参照、状态与原因一致。旧版停用记录及更正效果见 [更正说明](CHANGES.md) 和 [口径核对](VALIDATION.md)|通过 · 保留争议并撤回|

## 不随本次验收发布的主张

- 115 项撤回和 937 项证据不足均不作方向主张，含文件数不足、参照不足、随条件改变和没有稳定优势等情况。稳定性与异常组只有单轮打开观测。未经验证的速度、内容完整性、实际阅读时刻、使用者偏好、跨设备、跨浏览器、长期稳定和安全性均不在验收范围内。
- 旧版 180 份本地 Office 参照、私有测试文件、历史速度排名、未列入的严重异常情况均在公开主张之外。
- 公开报告只能描述固定版本、指定任务、输入和环境中的观察。版本进一步变化、发现新证据或上游无法取得时，应按 [契约](PROTOCOL.md) 保留原始证据，暂停受影响的结论，复核后另发更正。
