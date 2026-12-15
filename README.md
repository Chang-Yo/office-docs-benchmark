# Office Docs Benchmark

在同一浏览器里比较 DOCX、PPTX、XLSX 预览。可以单测一家，也可以在同一份文件上比较多家。运行器和默认依赖不需要 Office Lite。结果同时给出任务完成情况、时间和还原度，允许任何一家落后。

本版工具为 1.0.0。公开结论按 [验收标准](LEVELS.md) 逐项记录。仅有代码或一次测量不能证明等级。请先读 [实验方案](standard/PLAN.md)、[选样记录](standard/SELECTION.md) 与 [评测契约](PROTOCOL.md)。复核者应从下文取得干净的代码版本，先测量再查看作者成绩。没有把第三方文档、渲染库安装包或外来文件的截图放入仓库。

## 先确定要测什么

|目标|运行参数|需要的材料|
|---|---|---|
|快速检查自己的改动|--suite fixtures --pilot --ids FD03,FP03,FX03|包内文件，3 个输入，不进入正式报告|
|完整自制样例|--suite fixtures|24 份样例及 2 套独立参照|
|主要公开验证|--suite core|上述 24 份加 21 份可公开取得的真实输入|
|更多真实文件|--suite online|重新下载 57 份历史样本，不用私人 Office 缓存|
|稳定性和异常输入|--suite robust|3,580 份上游文件、360 份文本组合、30 份温和异常输入|
|本地历史比较|--suite archive 或 --suite corpus-open|完整旧清单和授权的本地缓存。此项仅作补充，不在公开复核范围内|

格式分别为 docx、pptx、xlsx。Word 库名为 docx-preview、vue-office，PowerPoint 为 pptxjs、vue-office，Excel 为 sheetjs、vue-office。office-lite 为三种格式的可选库，实际版本及资源指纹在 [engines.json](standard/engines.json)。sheetjs 在此只转换指定工作表到 HTML。所有横向时间比较都要结合工作量和质量。

## 在干净目录复核

请从空目录下载冻结版本。`runner-1.0.0` 只含工具、说明、清单、自制样例和参照，不含首次测量的报告。先检查工作目录上级没有同名依赖。后续输出都使用新目录。

```powershell
git clone --branch runner-1.0.0 --single-branch https://github.com/Chang-Yo/office-docs-benchmark.git odb
Set-Location odb
```

使用 Windows 11 x64、Node 24.21.0、npm 11 和已安装的稳定版 Chrome 159.0.8154.58。取得依赖需要访问 npm、[SheetJS 官方发布地址](https://docs.sheetjs.com/docs/getting-started/installation/nodejs/) 和清单中的来源站点。运行前至少留出 5 GiB 空间，完整历史测量和大文件建议 32 GiB 内存。不要在同一设备同时跑两个任务。下面是 PowerShell 命令，在刚取得的仓库根目录执行。每次检查进程退出码为 0 再进入下一步。Node 可能会提示 stripTypeScriptTypes 仍为实验特性。

### 1. 安装、核对方案并验证工具

```powershell
node --version
npm --version
git rev-parse HEAD
npm ci --ignore-scripts
node standard/cli.ts verify
npm run check -- controls
```

第一轮不需要 Office Lite。检查以 11 组通过、15 个反例被捕获为预期，逐项见 controls/results.json。实际测试使用手写答案和浏览器观察。controls/capture/report.html 里选择“像素差 >40”，最差应为 P03 的 80%。第二组同一项只有一次实测零差异，另外两份分别缺测、未完成。双方共同可测为 0。all-loss 和 exchange 是公平性测试，所有名为 office-lite 的控制对象都是模拟标签，无需其包。

### 2. 取得样本，先比较两家再只运行一家

```powershell
node --use-env-proxy standard/cli.ts prepare --suite core --cache cache
node standard/cli.ts run --suite core --cache cache --out multi
node standard/cli.ts verify-report --out multi
node standard/cli.ts run --suite core --cache cache --libs vue-office --out single
node standard/cli.ts verify-report --out single
```

预期取得 45 份文件。multi 为 2,430 个计划位置，single 为 1,215 个。未完成的记录仍计入计划数。按指标名核对 controls 及报告里的最差样本和波动。只运行 Word 可加 --format docx，选择库可加 --libs docx-preview,vue-office。若某个来源不可用，保留 cache/acquisition-*.jsonl，重新执行 prepare 只补缺。若指纹改变，不要换成新内容。fixtures 子组可独立核验，但不能代替缺失的真实文件。

### 3. 另装 Office Lite 复测三方

这一步放在无 Office Lite 的多库及单库测量之后。可选包安装在项目外，版本为 0.1.7。安装包完整性预期为 sha512-ZyWm0yD00VR6Rkn68cDt6Kx6m7NLvBDoDcA6X2fKWZsOrj4Y+Uly7lb+hWCymBa9Yh3eKVp9IsBgXHz2aDvVLg==。程序自动验证实际脚本指纹。

```powershell
npm --prefix ../odb-optional install --save-exact --ignore-scripts office-lite@0.1.7
$lite = "../odb-optional/node_modules/office-lite"
node standard/cli.ts run --suite core --cache cache --lite $lite --out three
node standard/cli.ts verify-report --out three
node standard/cli.ts explain --out three --id FP03 --metric picture
```

三方 core 为 3,645 个计划位置。只想在本机检查某个库的新文件时，用 --pilot，给 --lite 指定含 package.json 的包目录，输出用不同目录名。保留相同的方案、库组合与输入，比较前后两个同为 pilot 的报告。以下命令示例用已有的 before、after 目录。

```powershell
node standard/cli.ts version --before before --after after --out diff
```

### 4. 扩展组

```powershell
node --use-env-proxy standard/cli.ts prepare --suite online --cache cache
node standard/cli.ts run --suite online --cache cache --lite $lite --out more
node standard/cli.ts verify-report --out more
node --use-env-proxy standard/cli.ts prepare --suite robust --cache cache
node standard/cli.ts run --suite robust --cache cache --lite $lite --out robust
node standard/cli.ts verify-report --out robust
```

分别为 4,617 和 11,910 个位置。可将 robust 拆为 stability、generated、bad 独立进行，须在相同分组间复核。仓库提供上游 HTTPS 地址、确切提交、长度和 SHA-256。源站和上游许可各自适用。批量访问需遵守其规则。取得失败即记为缺口，禁止跳过后声称全量。稳定性和温和异常组不涉及桌面 Office，不构成安全审计。

### 5. 复核读数与处理差异

报告目录是不可覆盖的。中断后原命令加 --resume，解释中断原因。已有完整原始指纹清单时可用 report --out 重建尚未生成的派生报告。使用新的完整目录保存重测，不删除或覆盖较差结果。

|文件|核验方式|
|---|---|
|plan.json、events.jsonl|输入、运行版本、设备、启动和断点|
|references.jsonl|每份源文件两套解析器的一致性、独立 Office 参照的对照结果|
|records.jsonl|一行一个计划位置。记录状态、原因、计时和质量任务的分子、分母和差异记录|
|files.jsonl、summary.json|每文件每轮的数值、范围、失败、覆盖、配对、不确定性及反转条件|
|report.html、report.md|离线查看，点击某个读数查看该文件及行号。不要只截取排名|
|raw.sha256.json、sha256.json|原始文件与完整报告的字节校验。verify-report 还从原始记录重新生成全部派生文件进行比对|

先独立测量，再下载相同版本和范围的首测报告。在下面的 author 位置放首测目录。multi、single、three、more、robust 必须各自与同名同配置的报告比较。结果保留逐文件差异、超差事件及其对应行号。

```powershell
node standard/cli.ts reproduce --before author/three --after three --out reproduce-three
```

确定性内容按方案精确对照。绝对计时差 32 ms 或相对较小读数的 20% 以内归入容差带。逐条检查超差，无法解释的结论应缩小或撤回。记录复核者身份类别、日期、提交、命令、环境、失败尝试和新报告。交付仅含经审核的汇总与脱敏观测，不附缓存和用户原件。

复跑条件不符时，记录 `plan.json` 的设备和字体差异。如不能取得相同 Chrome 版本，允许另做 `--pilot` 探索。正式计时只能在方案列明的同一环境比较。若只希望快速试跑，完成安装和验证后执行以下两条命令。

```powershell
node standard/cli.ts run --suite fixtures --pilot --ids FD03,FP03,FX03 --out pilot
node standard/cli.ts verify-report --out pilot
```

## 输入安全与隐私

采用有沙箱的无头 Chrome、独立上下文、离线拦截、内容安全策略和资源限制。受测库读取的是未受信任的文件，不要使用工作中的浏览器配置，不要关闭沙箱。大文件可能长时间占用 CPU 和内存。外来文件不自动交给桌面 Office。原件只放在 cache 区域，不要发布该目录、浏览器日志、页面截图或私人测试资料。需要外部帮助时先分享复核所需的编号、指纹和最小化差异。

评测发起方同时开发 Office Lite。没有按任何一家库的成绩指定验收门槛。复核结论仅覆盖有记录的代码版本、设备、数据与输出，详情见 [LEVELS.md](LEVELS.md) 和 [PROTOCOL.md](PROTOCOL.md)。
