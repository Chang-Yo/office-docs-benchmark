# 先验证证据，再决定是否重测

如果只想判断报告中的数字有没有算错，下载两套测量记录并重新计算即可。使用 Node 24.21.0、npm 11、Git 和 PowerShell 7.4 或以上版本。无需浏览器、Python、Office 或原始外部文档。请在新的工作目录执行，每个命令成功后再继续。

计划独立测量的复核者请先按 [runner-1.1.1 原始说明](https://github.com/Chang-Yo/office-docs-benchmark/tree/runner-1.1.1) 重新获取样本并运行，保存环境、命令和遇到的每次失败。测量结束后再下载首测记录。下面只复算已发布的报告。

## 1. 固定工具版本

```powershell
git clone --branch runner-1.1.1 --single-branch --depth 1 https://github.com/Chang-Yo/office-docs-benchmark.git odb
Set-Location odb
if ((git rev-parse HEAD) -ne "15609149e85b791bce3aefc75fd806381c48b77a") { throw "Unexpected revision" }
npm ci --ignore-scripts
if ($LASTEXITCODE) { throw "Dependency install failed" }
node standard/cli.ts verify
if ($LASTEXITCODE) { throw "Unexpected code or dependencies" }
```

预期第一条 verified 记录包含 1.1.1 和 `65ec48bbd4c6e1eeb8f6d28200b6ab29cceb84045e8eb00f2b6df0d7fd47fb88`。上面的核对依据本页和固定版本的 GitHub 内容。校验值可以发现下载变化，不替代对发布者和源文件的判断。

## 2. 取得报告并核验

下载[公开结果页](https://github.com/Chang-Yo/office-docs-benchmark/releases/tag/v1.1.1)上的校验清单和五个数据包。解压前检查整包，解压后逐个核对清单内文件。需要保持当前目录为上一步的 odb。

```powershell
$ErrorActionPreference = "Stop"
$tag = "v1.1.1"
$base = "https://github.com/Chang-Yo/office-docs-benchmark/releases/download/$tag"
$checks = "../odb-SHA256SUMS.txt"
if (Test-Path $checks) { throw "Use a new directory" }
Invoke-WebRequest -Uri "$base/SHA256SUMS.txt" -OutFile $checks
if ((Get-FileHash $checks).Hash -ne "630A6B7906B7F489190B92B38FF7C2FF21A9B6AEEE7587C47DC0C37BBB251DAD") { throw "Checksum list mismatch" }
$items = @(
  "Office-Docs-Benchmark-1.1.1-author.zip",
  "Office-Docs-Benchmark-1.1.1-review.zip",
  "Office-Docs-Benchmark-1.1.1-comparison.zip",
  "Office-Docs-Benchmark-1.0.0-earlier.zip",
  "Office-Docs-Benchmark-1.1.0-withdrawn.zip"
)
foreach ($file in $items) {
  $looking = "^([a-fA-F0-9]{64})  " + [regex]::Escape($file) + "$"
  $lines = @(Get-Content $checks | Where-Object { $_ -match $looking })
  if ($lines.Count -ne 1) { throw "Missing or duplicate file entry" }
  $expected = $lines[0].Substring(0,64)
  $roleName = [IO.Path]::GetFileNameWithoutExtension($file).Split("-")[-1]
  if ((Test-Path "../$file") -or (Test-Path $roleName)) { throw "Use a new directory" }
  Invoke-WebRequest -Uri "$base/$file" -OutFile "../$file" -TimeoutSec 900
  if ((Get-FileHash "../$file").Hash -ne $expected) { throw "Download mismatch" }
  Expand-Archive -LiteralPath "../$file" -DestinationPath .
  $index = Get-Content "$roleName/manifest.json" -Raw | ConvertFrom-Json -AsHashtable
  if ($index.role -ne $roleName -or $index.entries -ne $index.contents.Count) { throw "Incorrect manifest" }
  foreach ($key in $index.contents.Keys) {
    if ($key -cnotmatch '^[a-zA-Z0-9][a-zA-Z0-9_.-]*(/[a-zA-Z0-9][a-zA-Z0-9_.-]*)*$') { throw "Unexpected name" }
    if ((Get-FileHash -LiteralPath "$roleName/$key").Hash -ne $index.contents[$key]) { throw "File changed" }
  }
  Write-Output "$roleName $($index.entries) checked"
}
```

- `author` 记录首测。各组 report.html 可离线打开，报告中的速度只描述当次运行。
- `review` 来自单独取得文件并重新测量的复核角色。REVIEW.md 记录复核意见及限制。
- `comparison` 保存两套测量之间的逐次分歧与最终保留范围。先读 findings.md 的撤回和缺口，再解释单次表格。
- `earlier` 是 1.0.0 的记录，保留原始误判。使用 [runner-1.0.0](https://github.com/Chang-Yo/office-docs-benchmark/tree/runner-1.0.0) 复算当时的表，不能用新版覆盖。
- `withdrawn` 是因表名采集问题撤回的 [1.1.0](https://github.com/Chang-Yo/office-docs-benchmark/tree/runner-1.1.0) 原始记录。请先看 WITHDRAWAL.md，所有结果只用于诊断。

### 复核方提前写下了什么

在初次运行期间、复核方开始浏览器检查和渲染之前，复核方先根据公开说明推导预期结果。只将文件的 SHA-256 写入公开的 [Git 标签](https://github.com/Chang-Yo/office-docs-benchmark/tree/review-expectations-1.1.1)。该标签指向同一个测量版本，没有改动代码。已核对的标签对象是 `c5ec809112dfc8bc303e381217a75b2f23c95124`，预期文件指纹是 `2faae90d4b66fa44539ef82f023733c8bf2ee9994ecad2a7cd8f13326f2a8053`。标签中的注释可直接读取。下面命令在本地下载一个标签并核对解压后的复核文件。

```powershell
git fetch --no-tags origin "refs/tags/review-expectations-1.1.1:refs/tags/review-expectations-1.1.1"
if ($LASTEXITCODE) { throw "Tag unavailable" }
if ((git rev-parse refs/tags/review-expectations-1.1.1) -ne "c5ec809112dfc8bc303e381217a75b2f23c95124") { throw "Different tag" }
git cat-file tag review-expectations-1.1.1
if ((Get-FileHash review/logs/validation-expectations.json).Hash -ne "2faae90d4b66fa44539ef82f023733c8bf2ee9994ecad2a7cd8f13326f2a8053") { throw "Reviewer expectation differs" }
```

复核包根目录里的 review-manifest.sha256.txt 记录了复核者交付的 58 份文件，清单中的 56 份日志还包含准备、命令及脱敏输出。复算脚本逐件检查这些指纹。文件一致只核实这份预期的内容，仍须按命令和日志检查真实复测和偏差。

复核者在静态检查时更正了一个事前估计。原先按缺少导出物推算至少有 608 项无法支持方向结论。PPTX 的源文件本身可以提供部分图片位置，更新后下界为 596。原文件与更正均保留。首测当时正在进行，复核者尚未查看首测或开始浏览器实验。该估计不参与计分。可单独核对 [补充登记](https://github.com/Chang-Yo/office-docs-benchmark/tree/review-scope-1.1.1)。

```powershell
git fetch --no-tags origin "refs/tags/review-scope-1.1.1:refs/tags/review-scope-1.1.1"
if ($LASTEXITCODE) { throw "Tag unavailable" }
if ((git rev-parse refs/tags/review-scope-1.1.1) -ne "38a3a13867d1f8adf4de58d613001672e29d9de3") { throw "Different tag" }
git cat-file tag review-scope-1.1.1
if ((Get-FileHash review/logs/validation-scope-correction.json).Hash -ne "18343fb2bff37200328bb50cec29c52c14bff0989315bd919a4c4be49fbdc0a3") { throw "Reviewer clarification differs" }
```

## 3. 重算主报告和历史差异

```powershell
if ((Get-FileHash review/logs/validation-expectations.json).Hash -ne "2faae90d4b66fa44539ef82f023733c8bf2ee9994ecad2a7cd8f13326f2a8053") { throw "Reviewer expectation differs" }
if ((Get-FileHash review/logs/validation-scope-correction.json).Hash -ne "18343fb2bff37200328bb50cec29c52c14bff0989315bd919a4c4be49fbdc0a3") { throw "Reviewer clarification differs" }
if ((Get-FileHash review/review-manifest.sha256.txt).Hash -ne "a737184e1365ad670801f7c4777867cd74a52cc2fa3296d93c9323c31800269c") { throw "Review list differs" }
$files = @(Get-Content review/review-manifest.sha256.txt)
if ($files.Count -ne 58) { throw "Unexpected review list" }
foreach ($entry in $files) {
  if ($entry -cnotmatch '^([a-f0-9]{64})  (REVIEW\.md|csv-audit\.json|logs/[a-z0-9.-]+)$') { throw "Unexpected review path" }
  $fileName = $Matches[2]
  $expected = $Matches[1]
  if ((Get-FileHash -LiteralPath "review/$fileName").Hash -ne $expected) { throw "Review evidence differs" }
}
if (Test-Path ./recount) { throw "Use a new output directory" }
node validation/study.ts author review recount
if ($LASTEXITCODE) { throw "Recount failed" }
$ledger = Get-Content comparison/manifest.json -Raw | ConvertFrom-Json -AsHashtable
if ($ledger.role -ne "comparison" -or $ledger.contents.Count -ne 76) { throw "Incomplete comparison" }
if (@(Get-ChildItem -LiteralPath recount -Recurse -File).Count -ne 76) { throw "Unexpected results" }
foreach ($file in $ledger.contents.Keys) {
  if ($file -cnotmatch '^[a-z0-9][a-z0-9_.-]*(/[a-z0-9][a-z0-9_.-]*)*$') { throw "Unexpected file" }
  foreach ($folder in "comparison","recount") {
    if ((Get-FileHash -LiteralPath "$folder/$file").Hash -ne $ledger.contents[$file]) { throw "Different result in $file" }
  }
}
Write-Output "76 comparison files match."
node validation/history.ts earlier author review
if ($LASTEXITCODE) { throw "History mismatch" }
Write-Output "Recount matches the published evidence."
```

应看到 `76 comparison files match.` 和 `Recount matches the published evidence.`。执行后对照 `recount/findings.md` 和 [公开结果](RESULTS.md)。程序重新生成各组统计和报告，核对控制答案及 Excel 候补地址记录，分别计算固定观测差异、时间偏离和覆盖变化，再核对整份决议的文件指纹。history 会按 earlier、author、review 输出三行 JSON，检查原始记录、汇总、同样本同库与旧版的差异地址和并发事件。

如果核验失败，保留目录和命令输出，用未使用过的目录重新取得对应版本，记录受影响的文件名与期望指纹。不要把复算当作新测量，也不要将正文、原件、浏览器日志或本人的系统路径附到公开问题中。

## 复查 1.1.0 的测量更正

在同一目录继续。1.1.0 在完成 field 后撤回，只有五份配置可对照。用下面的独立脚本核对这五份配置。脚本检查原有指纹、环境中浏览器的版本文件、参赛库、输入、参照清单和调度，再将原位置分别对照两套 1.1.1 记录。它不修改冻结程序或原成绩。已解压完整包时可直接使用自带的脚本。

```powershell
if (-not (Test-Path corrections.ts)) {
  Invoke-WebRequest -Uri "https://raw.githubusercontent.com/Chang-Yo/office-docs-benchmark/v1.1.1/corrections.ts" -OutFile corrections.ts
}
if ((Get-FileHash corrections.ts).Hash -ne "c71813ac26e958c6a3f3f2e3bec97c162f55bda63828325f39eeac5681f4e3f9") { throw "Unexpected correction check" }
if (Test-Path corrections.json) { throw "Use a new name" }
node corrections.ts withdrawn author review corrections.json
if ($LASTEXITCODE) { throw "Correction check failed" }
if ((Get-FileHash corrections.json).Hash -ne "9ed3b8de9a107bc6e00e20bf139bdac0b3c092791f4d5fe397a13326be9402fb") { throw "Comparison differs" }
```

应有 27,459 个共同调度位置。statuses 列出状态或原因不同的行，traces 另计可见信号、内容单元、断图、拦截和未捕获异常。different 列出质量状态、原因、分子或分母变化，gained 和 lost 分别计算从缺少实测到可测及其反向的条数。它们不能代替原始差异地址，也没有比较时间。focus 包含四个已知诊断样本。regions 在同一张截图内核对左上区域与整个视口。两次运行之间还可能存在环境波动，不能把全部差异直接归因于方法修正。该脚本与逐文件阅读页都属于事后分析，不决定正式排名。

## 按文件复查

完整交付包和 v1.1.1 结果标签另附可选的 traces.ts。它使用已验证的成对记录，单独生成一份静态网页。下载完整包可直接打开 TRACES.html。先试 FD06，切换“PDF 词块覆盖”和“同页词块”，再看“页框数相同”旁边的分子、分母与所在行。网页中的“首测”和“复测”始终是同一版本的同一个库。切换到其他库时保留文件与轮次。选择“图片核对 · ND0336”，先看联合匹配，再点“矩形覆盖”和“图片宽高”。同一页只看重叠时可能命中，尺寸仍有偏差。每个读数旁边有计入条件与解释。全体文件上的配对方向需看 RESULTS.md。

脚本并未加入事前冻结的测量代码。若使用最初的 runner-1.1.1 标签，先从结果标签单独取得此文件。可在完成上面复算的目录中重建这份附加页面，保持 Node 版本与换行一致。这里使用 Node 24.21.0 和 LF 换行。

```powershell
if (-not (Test-Path traces.ts)) {
  Invoke-WebRequest -Uri "https://raw.githubusercontent.com/Chang-Yo/office-docs-benchmark/v1.1.1/traces.ts" -OutFile traces.ts
}
if ((Get-FileHash traces.ts).Hash -ne "9320c661205c2cf1f5c4a6995c53fd88043b4ca5fb8cfc5d36b91b15eaec9adc") { throw "Unexpected reader" }
if (Test-Path rebuilt.html) { throw "Use a new name" }
node traces.ts author review recount rebuilt.html
if ($LASTEXITCODE) { throw "Reader build failed" }
if ((Get-FileHash rebuilt.html).Hash -ne "e510ec79855104d436482701b4fa38eeff606fa59fc465616afcc90ac96ea659") { throw "Page differs" }
```

展开“定位复测差异与缺测”，选择“固定读数变化”中的 NP1751。两边是同一个版本的 Office Lite。百分比都显示 11.59%，但不同像素从 961,567 个变为 961,568 个。再选择“单侧计时缺失”，可看到 NX3887 在首测第 435 行的重开信号与稳定时刻都缺失。星号表示有差异或缺测可查。点击指标后会显示记录名和行号。清单的 997 条包含按位置和按计时项目记录的不同情况，不能用来估计受影响的文件数。

逐文件页只展示技术读数、编号、原因代码与地址。它在本地运行，无需连接远程服务。取一条分数时请同时查阅每次尝试的状态、有效分母及实际参照。
