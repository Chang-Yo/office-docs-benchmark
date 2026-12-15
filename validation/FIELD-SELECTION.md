# 预先登记的公开真实文档扩展组

2026-12-16（上海）。这次扩展独立于 runner-1.0.0 的预定各组。登记前已看到旧版、rc.1 的结果、1.0.0 首次多库运行的一部分、下列数据索引和分层候选数。还没有读取下列新来源的任何文档或输出，也没有用渲染成绩筛选。动机是旧清单中 123 份原始链接无法取得既定字节。旧清单的去向和原始测量保留，不用新样本回填。

## 抽样框和目标

以 [Office Render Corpus 的固定提交](https://huggingface.co/datasets/happendev/office-render-corpus/tree/39314a8516bc5f49cafd6972ad603d21ccbf6b17) 中 NapierOne 来源为外部验证。使用数据集提供者已导出的 Office 参照。每种格式目标 64 份，每层 16。它们来自英国公共机构，多为英文本，同源文件可能相关。按长度覆盖常见及较长的公开材料，不能推断中文、内部业务、所有复杂排版或整个市场。

三个 CSV 索引均从该提交的 index 目录匿名取得。按 document 列联接。原件和参照的路径、大小和 SHA-256 须与索引一致。输入和导出物留在复跑者的缓存，仓库只给出上游定位信息、指纹、许可提示和无正文的观测。

|索引|SHA-256|
|---|---|
|documents.csv|faa70536405eecf09e6e1d1e417939d0d1c27cd0849bf4439c993021af51c2cb|
|renders.csv|f5684a114673bd114388672e72572b6092a1e1610237ea63c7c9e6b4b0b68e72|
|text.csv|29f3889e47becd360939cc2700febe4434237be3532734e188188675804e84f7|

1. 每格式的 0001 至 0010 预留给验证上游文件结构和转换流程，不进入评测。每个输入最大 4,000,000 字节，有正常 PDF 记录且大小 1 至 6,000,000 字节，pdf_note 为空。图像索引 Word 用 xps、PPT 用 native、Excel 用 xps，状态 rendered，排除标明隐藏幻灯片的输入。仅用 napierone。暂不转存其他来源、页面压缩包或正文。
2. Word、PowerPoint 按上游页数或可见幻灯片数分四层。1–2、3–4、5–8、9–16 页。Excel 用标记为 exported 的 Excel UTF-8 CSV by worksheet，文本哈希对应同一输入，按 CSV 总字节数分层。1–2,048、2,049–10,000、10,001–50,000、50,001–2,500,000。Excel 不用打印 PDF 判断单元格。
3. 各层按 SHA-256 十六进制升序，平手按文档路径字节升序。依次取每层前 16 个合格者。先按 DOCX、PPTX、XLSX 依次分配，再由短到长，同一层的检查可以并发，但按上述顺序入选。按原件 SHA-256 排除 1.0.0 的 core、archive、robust 已有输入和本组重复。不得因库支持差、先前排名或测量结果更换样本。
4. 只走 HTTPS。每个文件按 1.0.0 获取规则核对上游长度和 SHA-256。临时错误最多 3 次，遇限流暂停，按上游要求重试。使用同一静态安全检查和大小限制。异常包、外部依赖、活动内容、无效结构、损坏输入、无法取得或无法静态核验的参照记录为排除。文档不交给桌面 Office 打开。PDF 须为正常、未加密且页面数量符合页面索引的静态导出，单页不得超过 1200 万像素，按每英寸 96 像素计。CSV 需有可识别的工作表边界与对应表名。格式例外或参照不清楚时记录原因。可测质量为空、渲染失败或成绩差均不能用于退样。抽样完成后不再补位。
5. 固定每个候选的去向并保留未试候补的原顺序。目标未满则记缺额。开发时只验证上游格式、静态风险与可得性。正式运行前另行冻结代码、命令、参照构造、环境和分析方案。公开复测仍要求全量重取、验证指纹及受测库重新渲染。结果与自制、重访、留出、稳定性和本地历史各组分列。组间不合并名次，不将一次技术事件当成用户体验。

## 来源与署名

Contains public sector information licensed under the Open Government Licence v3.0.

感谢 Edinburgh Napier University 的 [NapierOne](https://github.com/simonrdavies/NapierOne) 与 Office Render Corpus 维护者。输入及其导出物适用原许可。见固定版本的 [许可与来源说明](https://huggingface.co/datasets/happendev/office-render-corpus/blob/39314a8516bc5f49cafd6972ad603d21ccbf6b17/LICENSES.md) 以及 [DOCX](https://huggingface.co/datasets/happendev/office-render-corpus/blob/39314a8516bc5f49cafd6972ad603d21ccbf6b17/documents/docx/napierone/NOTICE.md)、[PPTX](https://huggingface.co/datasets/happendev/office-render-corpus/blob/39314a8516bc5f49cafd6972ad603d21ccbf6b17/documents/pptx/napierone/NOTICE.md)、[XLSX](https://huggingface.co/datasets/happendev/office-render-corpus/blob/39314a8516bc5f49cafd6972ad603d21ccbf6b17/documents/xlsx/napierone/NOTICE.md) 署名和引用要求。取得文件时一并取得对应的 NOTICE。
