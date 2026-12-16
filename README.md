# Office Docs Benchmark

在同一个浏览器里比较 DOCX、PPTX、XLSX 预览。可以单测一家，也可以在相同文件上配对比较。每份报告同时列出完成情况、时间、还原度和缺口。没有跨格式总分。

**已撤回 1.1.1 的 Excel 单元格质量、相关取舍与整版验收声明。请勿据此选型。**

2026-12-16 UTC 发布后追查发现，工作表第一行 A1:H2 跨两行合并，第二行没有自己的数据格时，1.1.1 没有及时释放已经结束的跨行占位。实际文件 NX1444 的 A3:D3 在浏览器中有内容，采集程序却把它们读到了 I3:L3。首测与复测的 confirm/records.jsonl 第 1045 行都有这个问题。这是测量错误，不能算作被测库丢失内容。其他表格中处于行尾的纵向合并也须核对。

旧标签、报告和附件原样保留以复查错误。以下为撤回前记录。修订版将增加独立坐标检查，重新测量并复核。

## 1.1.1 复核结论与用法（历史记录）

**按 [LEVELS.md](LEVELS.md) 的定义，1.1.1 在列明范围内通过 Lv.150 技术复核。** 公开实验覆盖 498 份详细测量文件，连同稳定性与异常组，按原始字节去重后共 4,465 份。首测和复测各有 55,893 个计划位置，含 2,600 个未完成位置。所有失败、缺测和争议均留在证据包。

1,124 项组内配对比较中，**保留 72 项，撤回 115 项，937 项证据不足**。9 项反转全部归入证据不足。保留项包括 27 项质量与 45 项技术计时。合并在双库和三方配置中重复的同一组合后为 62 种。各项共享不少文件，不能把它们加成胜负总分。

独立复核者为没有参与实现的 AI。它在同一台 Windows 电脑的新工作目录通过公开标签重新安装依赖，另取样本，先运行双库与单库，再安装可选的 Office Lite。两边的浏览器任务分时运行。验收仅涉及这里固定的版本、样本、任务和客观读数。这份记录未经过独立机构或人类评测员认证。

|想做什么|从哪里开始|
|---|---|
|查一份文档出了什么问题|在[完整包](https://github.com/Chang-Yo/office-docs-benchmark/releases/download/v1.1.1/Office-Docs-Benchmark-1.1.1-complete.zip)中打开 TRACES.html。点“图片核对 · ND0336”，切换矩形覆盖、图片宽高和联合匹配。每项都有两次实测的原始行号|
|判断什么结论可以引用|点开包里的 RESULTS.html，或看[交叉复核结果](RESULTS.md)。先选格式和任务，再查共同文件与撤回原因。单次成绩不能代替最终结论|
|核查评测本身|[22 项验收](ACCEPTANCE.md)、[独立复核意见](REVIEW.md)、[反例和实际案例](VALIDATION.md)、[首测记录](RUN.md)、[修订与更正](CHANGES.md)|
|检查是否算错|按[复算步骤](VERIFY.md)下载原始记录并重建报告。无需 Office 或原始外部文档|
|亲自重测|先从 [runner-1.1.1](https://github.com/Chang-Yo/office-docs-benchmark/tree/runner-1.1.1) 的独立目录重新取样和测量，最后再下载首测记录。受测库加载方法和单库试跑命令见下文|

例如，在一批新登记的 32 份 Excel 上，Office Lite 与 SheetJS 有 30 份能跨轮共同核验第一张可见数据表的显示文字。第一轮 25 份相同、5 份 SheetJS 较高，两次实测都得到 Office Lite 低约 6.66 个百分点的文件平均差。若改看 Office Lite 与 Vue Office 的 A1 到 D8 小窗口，只剩 18 份共同可测，方向也不同。具体分母与误差范围见[逐项说明](VALIDATION.md#新批次能再看到哪些方向)。另一例 X019 虽然两次组内计时比较都稳定，但它超过事先允许的差值，相关两项已撤回。

在 TRACES.html 里展开“定位复测差异与缺测”即可追查 18 个固定观测变化、10 个辅助变化、208 个超差计时和 761 个计时缺口。点击 NP1751 可看到百分比都显示 11.59%，实际相差一个像素。

公开压缩包包含代码、受控样例与参照、匿名记录和核验材料。上游原件和相应导出由复核者按各自来源取得。包内没有第三方文档，也没有 Office Lite 源码或安装包。版本指纹与各包清单见[正式发布页](https://github.com/Chang-Yo/office-docs-benchmark/releases/tag/v1.1.1)。本次提供公开复核材料，仓库尚未附加通用的开源许可。

## 工具和实验方案

**工具版本 1.1.1**。请以 [评测契约](PROTOCOL.md)、[验收标准](LEVELS.md)、[本次实验方案](standard/PLAN.md)、[原抽样记录](standard/SELECTION.md) 和 [新增真实样本登记](validation/FIELD-SELECTION.md) 为准。复核者应先独立测量再查看作者报告。公开代码、跑通控制检查或复算他人报告都不能单独证明等级。

1.1.0 因表名采集缺陷暂停正式结论。1.1.1 核验表名首尾空白和图表标签占位，区分初始打开与按名称选表，同时核对左上取样区和整个视口的像素对比。修正后全部重新测量。参阅[方案和变更记录](standard/PLAN.md)。

## 选择范围

|格式|默认运行的两家|可选库|
|---|---|---|
|DOCX|docx-preview 0.4.1 和 @vue-office/docx 1.6.3|office-lite 0.1.7|
|PPTX|@meshesha/pptxjs 2.0.0 和 @vue-office/pptx 1.0.1|office-lite 0.1.7|
|XLSX|xlsx 0.20.3 和 @vue-office/excel 1.7.14|office-lite 0.1.7|

程序名依次用 `docx-preview`、`pptxjs`、`sheetjs`、`vue-office` 和 `office-lite`。SheetJS 的任务仅为把指定表转为 HTML。各库公开调用、选项与实际脚本指纹见 [方案](standard/PLAN.md) 和 [版本表](standard/engines.json)。评测发起方同时开发 Office Lite。默认安装不含该库，其表现不参与发布条件。

|使用目的|命令中的组名|输入和参照|
|---|---|---|
|只验证自制样例|fixtures|24 份，随包提供桌面 Office 的参照及 LibreOffice 校准|
|主要对照|core|fixtures 加 21 份真实文件，分 5 组报告|
|重测历史公开链接|online|按原指纹重取的 57 份，使用可从原文件验证的字段|
|补查旧清单发布页|landing|与 online 分开的 108 份，保留发布页、来源、语言及指纹|
|检查外部 Office 导出|field|192 份公开文件，Word 与 PPT 对独立 PDF，Excel 对逐表 CSV|
|检查未参与修正的真实文档|confirm|按[追加登记](validation/CONFIRM-SELECTION.md)从未试候补选入的另 96 份，参照办法与 field 相同，单独出表|
|稳定性和异常输入|robust|3,580 份项目测试文件、360 份文本组合、30 份温和异常，分别报告|
|本地研究|archive 或 corpus-open|历史 180 份清单含 online 和 landing，部分原件与参照仅本地可得。排除在公开复核之外|

公开详细测量有 498 份不同文件，其中 474 份来自外部。robust 里有 3 个任务故意给已用文件指定错误类型，按字节去重后，公开两类合计 4,465 份不同内容。相同模板、重复测量、不同库和多张工作表都不能当作独立用户。第三方原件、截图和参照由运行者按上游条件自行获取和保管。

## 安装与快速试用

在 Windows 11 x64、PowerShell 7.4 以上、Node 24.21.0、npm 11、Chrome for Testing 159.0.8154.59 无头模式正式复核。仅 field 与 confirm 的 PDF 转换和导出控制另需 Python，所有公开运行都无需安装桌面 Office。完整测量建议 32 GiB 内存，至少预留 8 GiB 空间。全量需数小时，同一设备串行运行。环境不同或试用其他版本请加 `--pilot`，按实际环境解释。

下文使用 PowerShell。在空目录取单个标签，确认父目录没有预装的评测依赖、Office Lite 或作者的历史结果。每条命令成功后再执行下一条。Node 可能提示 TypeScript 类型擦除功能仍在试验中。

```powershell
git clone --branch runner-1.1.1 --single-branch --depth 1 https://github.com/Chang-Yo/office-docs-benchmark.git odb
Set-Location odb
git rev-parse HEAD
node --version
npm --version
npm ci --ignore-scripts
node standard/cli.ts verify
```

依赖来自 npm 和 [SheetJS 发布地址](https://docs.sheetjs.com/docs/getting-started/installation/nodejs/)，锁文件给出完整性校验值。记录实际提交和 verify 打印的冻结指纹。只想检查能否在本地运行，可用已安装的 Chrome 执行以下试跑命令。预期生成 162 个计划位置，输出到全新目录 pilot。正式复核可直接跳到下一节。

```powershell
node standard/cli.ts run --suite fixtures --pilot --ids "FD03,FP03,FX03" --out pilot
node standard/cli.ts verify-report --out pilot
```

在浏览器打开 `pilot/report.html`。选择格式与指标，点具体文件可以查看原始行号、时间和差异。若只测 Word，把上面的 `--ids "FD03,FP03,FX03"` 改成 `--format docx --ids FD03`，并选用新的输出目录。多个库名在 PowerShell 里请用引号包住，例如 `--libs "docx-preview,vue-office"`。只测 Office Lite 则另装下面的可选包，使用 `--lite $lite --libs office-lite`。

### 单独测一个库

先按上文安装依赖。下面三条命令各用一份自制样例，测量三轮，预期每份报告有 27 个计划位置。Word 包名是 `docx-preview`。指定库只支持一种格式时，同时选择相应格式。用全新的输出目录保留每次试验。只测一家时，报告仍列出未完成的文件与指标缺口。

```powershell
node standard/cli.ts run --pilot --suite fixtures --format docx --ids FD03 --libs docx-preview --out try-word
node standard/cli.ts run --pilot --suite fixtures --format pptx --ids FP03 --libs pptxjs --out try-slides
node standard/cli.ts run --pilot --suite fixtures --format xlsx --ids FX03 --libs vue-office --out try-sheet
```

从项目目录外传入可选包时，路径指向含 package.json 和对应格式入口的目录。安装方法见第 3 步。若准备做独立复核，请先在未安装可选包的干净环境跑完第 2 步。试跑用于排查问题，正式比较须按完整方案获取数据。

## 从零独立复核

### 1. 先验证工具

正式测量使用 [Chrome for Testing 的官方固定版本](https://googlechromelabs.github.io/chrome-for-testing/159.0.8154.59.json)。下载压缩包至新目录，先核对字节和 SHA-256，再解压。这个独立测试程序没有 Windows 签名。只使用官方 HTTPS 来源，保留浏览器沙箱和系统防护。无需安装到系统或改动日常浏览器。

```powershell
New-Item -ItemType Directory -Path ../odb-chrome
$zip = "../odb-chrome/chrome-win64.zip"
Invoke-WebRequest -Uri "https://storage.googleapis.com/chrome-for-testing-public/159.0.8154.59/win64/chrome-win64.zip" -OutFile $zip
if ((Get-Item $zip).Length -ne 218201634) { throw "Chrome size mismatch" }
if ((Get-FileHash $zip -Algorithm SHA256).Hash -ne "111C3B64DDE36B711AF2B676D7A36ED224F7DE9CCE7F59690B272E5809B7716D") { throw "Chrome SHA-256 mismatch" }
Expand-Archive -LiteralPath $zip -DestinationPath ../odb-chrome
$env:ODB_CHROME = (Resolve-Path ../odb-chrome/chrome-win64/chrome.exe).Path
```

不同终端之间请重设 ODB_CHROME。每个新的测量进程在启动浏览器前都要核对解压后 305 个文件的合并指纹。正式测量结束后再次核对。不要把新文件写入该版本浏览器的目录。

```powershell
npm run check -- controls
node validation/observations.ts screen-controls
py -3.12 -m venv .venv
$env:ODB_PYTHON = (Resolve-Path .venv/Scripts/python.exe).Path
& $env:ODB_PYTHON -I -m pip install --only-binary=:all: --require-hashes -r standard/requirements.txt
node validation/exports.ts reference-controls
```

使用 CPython 3.12.10 x64 和 PyMuPDF 1.28.2 的 Windows 轮子。新开 PowerShell 时要重新设置 ODB_PYTHON。预期如下。

- `controls/results.json` 列出 24 组检查与捕获的 25 个反例。包含输入遗漏、错误分类、分母、明细、汇总和报告篡改。交叉复核页用手写的三种结论检查筛选、反转和错误的方向标记。统计反例包括改坏区间端点与隐去时间反转。更换比较基准、名称互换、全程完成率及每项读数均落后由模拟记录检验，无需安装 Office Lite。
- 在 `controls/capture/report.html` 选择“像素差 >40”，最差为 P03 的 80%，其后为 P02 的 20%、P01 的 1%。第二组包含零差异、缺测、未完成，共同可测数为零。paired 目录校验配对区间和第三轮方向反转。version-delta.json 展示改善、恶化、无明显变化、无法比较四种情况。
- `controls/decisions.json` 用已知答案模拟两次运行。预期保留 4 项、撤回 23 项、9 项证据不足。只更改起始时间来冒充新测应被拒绝。这些数字只用于检查程序。
- `controls/real-controls` 共有 18 个浏览器控制和 486 个位置。每轮的 45 个质量字段都要同时测到完全匹配与存在差异。额外空白页 P15 的原页像素差仍为 0，页数应为 0/1。P16 的页数相同，宽高比应为 0/1。X19 改动首表 A1 的文字，窗口源文本为 0/1，第二张表仍为 1/1。
- `controls/repeats.json` 检验相同源字段是否影响结论。去掉两份源字段相同的文件后，只剩三份时撤回稳定方向，剩五份且差异一致时保留。另一种格式的文件即使文字相同也不受影响。另有图表标签和表名空白两个情形。暂时去掉这两个工作簿后，十项比较均只有三份，不能宣布稳定。
- `screen-controls/observations.json` 含 11 个画布观测、5 个图像阈值案例、7 个表名与定位检查和 4 个视口区域边界。`reference-controls/results.json` 核对旋转 PDF、文字、图框、CSV 隐藏行列、换行、工作表和地址冲突。

### 2. 无 Office Lite 环境下，先多库后单库

```powershell
node --use-env-proxy standard/cli.ts prepare --suite core --cache cache
node standard/cli.ts run --suite core --cache cache --out multi
node standard/cli.ts verify-report --out multi
node validation/audit.ts multi audit-multi
node standard/cli.ts run --suite core --cache cache --libs vue-office --out single
node standard/cli.ts verify-report --out single
node validation/audit.ts single audit-single
```

完成 45 份核验。multi 为 2,430 个计划位置，single 为 1,215 个。每份每库的 27 个位置包括 3 轮的预热、首次打开、同页重开和质量任务。失败或阻断仍在记录里。只有准备样本需要访问上游 HTTPS 链接，测量使用本地字节。`--use-env-proxy` 允许 Node 使用本机已有的代理环境。

### 3. 在新目录单独安装可选包，再重测三方

```powershell
npm --prefix ../odb-optional install --save-exact --ignore-scripts office-lite@0.1.7
$lite = "../odb-optional/node_modules/office-lite"
node standard/cli.ts run --suite core --cache cache --lite $lite --out three
node standard/cli.ts verify-report --out three
node validation/audit.ts three audit-three
node standard/cli.ts explain --out three --id FP03 --metric picture
node standard/cli.ts relative --out three --baseline vue-office --format docx --metric ordered
```

three 应有 3,645 个位置。npm 安装包完整性预期为 `sha512-ZyWm0yD00VR6Rkn68cDt6Kx6m7NLvBDoDcA6X2fKWZsOrj4Y+Uly7lb+hWCymBa9Yh3eKVp9IsBgXHz2aDvVLg==`。运行器验证所有实际加载的库代码。explain 可用任意已测 ID 和对应格式的指标，返回样本指纹、参照、库版本及逐次差异。HTML 的“比较基准”和命令 relative 可把任一家参与者放在减号右侧。差值为另一家减基准，置信区间和优劣计数随方向更新。只改变展示，不改样本、绝对读数、原始记录或执行顺序。

### 4. 扩展与压力验证

```powershell
node --use-env-proxy standard/cli.ts prepare --suite online --cache cache
node standard/cli.ts run --suite online --cache cache --lite $lite --out more
node standard/cli.ts verify-report --out more
node validation/audit.ts more audit-more
node --use-env-proxy standard/cli.ts prepare --suite field --cache cache
node standard/cli.ts run --suite field --cache cache --lite $lite --out field
node standard/cli.ts verify-report --out field
node validation/audit.ts field audit-field
node --use-env-proxy standard/cli.ts prepare --suite confirm --cache cache
node standard/cli.ts run --suite confirm --cache cache --lite $lite --out confirm
node standard/cli.ts verify-report --out confirm
node validation/audit.ts confirm audit-confirm
node --use-env-proxy standard/cli.ts prepare --suite robust --cache cache
node standard/cli.ts run --suite robust --cache cache --lite $lite --out robust
node standard/cli.ts verify-report --out robust
node validation/audit.ts robust audit-robust
node --use-env-proxy standard/select-field.ts cache/csv-holdout validate-csv
```

more、field、confirm、robust 各为 4,617、15,552、7,776、11,910 个位置。前七份报告一轮复核合计 47,145 个位置。最后一条命令另取预留的 64 份 Excel 作为参照定位检查，不运行库。结果见 cache/csv-holdout/csv-audit.json。独立复核还需比较地址检查的结果。另可用 `node --use-env-proxy standard/select-field.ts cache/frame enumerate` 仅核对扩展组候选索引，在新目录将 enumerate 改为 screen 可以审查原组完整选样，改为 confirm 可以另行审查追加抽样。不得用后来可达的候选替换冻结清单。

`verify` 也会用 field 原候补清单检查 confirm 每一层的取得顺序、截止位置、留给 CSV 的 64 个编号、原件指纹及未试尾部。9,282 份中，新入选 96 份，64 份预留，另 23 份静态预检排除，仍有 9,099 份未试。`standard/sets/confirm.json` 中的 excluded 包含预留编号，合计 87 份。逐次取得和排除原因在首测包的 `logs/selection-confirm-screen-*.jsonl`，其中 119 次资格判定按顺序记录，64 个直接预留的编号未送检。

如遇网络错误，保留 `cache/acquisition-*.jsonl` 并按原命令再次 prepare。已有文件仍检查指纹。上游内容变化、来源失效、校验或工具出错须记录缺口，禁止用同名其他文件补位。CSV 检查失败后另开目录保留每次尝试。中断的测量保留现有记录，在原命令附加 `--resume` 并说明原因。报告目录不能重复使用，不覆盖较差结果。

### 5. 补查历史发布页

另有 108 份在[独立登记](validation/LANDING-SELECTION.md)后从 Zenodo 发布页取回。原始接口的失败仍保留。补充组只用先前文件的内容指纹，不涉及本地 Office 参照。按[站点规则](https://zenodo.org/robots.txt)顺序请求，间隔至少 10 秒。使用 PowerShell 7.4 及以上版本。若系统不允许运行脚本，请保留错误并报告这一组的缺口，不要关闭安全策略。按各发布方许可在本地使用，获取记录只包含状态、时间、编号与指纹。

```powershell
pwsh -NoProfile -File standard/landing.ps1 -Cache cache
node standard/cli.ts prepare --suite landing --cache cache
node standard/cli.ts run --suite landing --cache cache --lite $lite --out landing
node standard/cli.ts verify-report --out landing
node validation/audit.ts landing audit-landing
```

这一组有 8,748 个计划位置，八份报告完整复核共 55,893 个。若发布页不再提供完整补充组，保留 acquisition-landing-*.jsonl 和缺口编号。只在该组无法重测时给后面的 study 命令附加 --missing-landing。输出会显式撤回整组复现结论。已经完成八份报告时不接受这个选项。

如希望审查首次的 108 个候选，可另在空目录执行 `pwsh -NoProfile -File standard/landing.ps1 -Cache survey -Screen`，然后执行 `node standard/cli.ts screen-landing --cache survey --before (Get-Item survey/acquisition-landing-*.jsonl).FullName --out survey/check.json`。访问条件可能变化，调查只供另行诊断，不替换本轮清单。

### 6. 如何复查与处理差异

|材料|如何核验|
|---|---|
|plan.json、events.jsonl|方案指纹、输入与库、环境、启动、中断、异常|
|references.jsonl|两种源文件读取结果、参照条件、校准与冲突。快速打开任务没有质量参照|
|records.jsonl|一行一个计划位置，保留失败、时间、计数、缺口、差异地址及阶段|
|files.jsonl、summary.json|文件和轮次的数值、覆盖、失败、配对区间、速度与质量取舍、反转|
|report.html、report.md|可离线核对的交互页和完整表格。颜色与单次排名均不能代替交叉复核|
|strata.md、strata.jsonl|按来源、语言或长度重新分组。同一文件可能出现在多个表中|
|raw.sha256.json、sha256.json|原始和派生文件的完整性。verify-report 还会重新生成所有派生内容进行比对|
|audit-组名/audit.json|另行核算分母、中位数、成对数量、差值区间、速度与质量取舍、稳定条件，定位失败、漏报风险、参照冲突和无法测量的文件|

完成上述测量并记录所有缺口后，从[与标签对应的发布页](https://github.com/Chang-Yo/office-docs-benchmark/releases/tag/runner-1.1.1)取得首测结果。先核对 SHA-256 再解压。校验值能发现文件变化，需要同时信任其发布来源。执行以下命令时 author 目录应尚不存在。

```powershell
$source = "https://github.com/Chang-Yo/office-docs-benchmark/releases/download/runner-1.1.1/Office-Docs-Benchmark-1.1.1-author.zip"
Invoke-WebRequest -Uri $source -OutFile ../author.zip
Invoke-WebRequest -Uri "$source.sha256" -OutFile ../author.zip.sha256
if ((Get-FileHash ../author.zip).Hash -ne (Get-Content ../author.zip.sha256 -First 1).Split(" ")[0]) { throw "Author ZIP mismatch" }
Expand-Archive -LiteralPath ../author.zip -DestinationPath .
node validation/study.ts author . comparison
```

study 读取当前目录的各份独立报告、控制结果、audit 目录、cache/csv-holdout/csv-audit.json，以及首测包里对应的记录。它重新核对各组审计表、64 份候补编号和逐表计数，逐组运行下面两种比较，向新建的 comparison 目录写入 `findings.md`、`findings.html`、`conditions.json`、逐项记录和 `verification.json`。打开离线的 `findings.html`，可按格式、对手、读数及保留或撤回等结论筛选。展开具体条目查看共同样本、差值区间或撤回依据，底部标出 decision.json 中从零开始的数组位置。只有某一组时可单独执行以下命令。

```powershell
node validation/audit.ts three audit-three --verify
node standard/cli.ts reproduce --before author/three --after three --out reproduce-three
node validation/reconcile.ts author/three three decision-three
```

输入、参照、状态及质量记录逐项精确对照。每文件同库同轮的计时中位数允许相差 32 毫秒或较小读数的 20%，取较宽者。读 `decision-组名/decision.json` 的保留、撤回、证据不足三类，配合时间、观测和覆盖三份差异表查原始行。两次运行都通过稳定性规则，并排除相应争议后方可保留结论。超差项保留原始记录，无法解释时撤回对应声明。这里只检验技术信号、可核对的字段与画面，未评价主观阅读难度、跨设备性能或安全性。

记录复核者身份类别、时间、命令、版本、实际环境、所有尝试、观测与差异。核对 [五项发布条件](LEVELS.md)。若只想比较自己的版本，可在同一目录完成下方试跑，用当前版本工具分别加载两个独立版本的 Office Lite。此示例使用已安装的 0.1.7 路径 `$lite`。本地开发目录也可以作为 `--lite` 参数，其中须有 package.json、各格式入口及完整 JavaScript 文件。自制样本已经用于开发，只适合排查具体差异。

```powershell
npm --prefix ../odb-before install --save-exact --ignore-scripts office-lite@0.1.5
$before = "../odb-before/node_modules/office-lite"
node standard/cli.ts run --pilot --suite fixtures --libs office-lite --lite $before --out before
node standard/cli.ts run --pilot --suite fixtures --libs office-lite --lite $lite --out after
node standard/cli.ts version --before before --after after --out diff
```

核对 diff/comparison.md 与 diff/comparison.jsonl。每个版本有 648 个计划位置，逐文件、逐轮区分改善、恶化、无明显变化和无法比较。不同机器、文件、计分方式或不同浏览器版本的均值不能直接相减。

## 来源与使用边界

Contains public sector information licensed under the Open Government Licence v3.0.

扩展组来自 [Office Render Corpus 的固定版本](https://huggingface.co/datasets/happendev/office-render-corpus/tree/39314a8516bc5f49cafd6972ad603d21ccbf6b17) 中的 [NapierOne](https://github.com/simonrdavies/NapierOne)。详见 [Davies、Macfarlane 与 Buchanan 的论文](https://doi.org/10.1016/j.fsidi.2021.301330)、[抽样和署名说明](validation/FIELD-SELECTION.md) 及取得时写入 cache/office-export 的各格式 NOTICE。其余外部文档依照样本清单中的原始来源取得。第三方文档、导出物和依赖保留各自的使用条件。

原件按不可信输入处理。只在无私人材料的独立环境里运行。不要关闭浏览器沙箱或把外来文件交给桌面 Office。源文件、PDF、工作表、图片、浏览器日志和项目外的本地缓存都不属于可公开的测量记录。复核只需分享经审核的输入指纹、公开编号、无正文读数与诊断信息。
