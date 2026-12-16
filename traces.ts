// Optional offline reader for the published evidence. It never changes a score or decision.
// Build after running validation/study.ts. Its presence is not required to reproduce any experiment.
import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { lines } from "./standard/run.ts";
import type { reconcile } from "./validation/reconcile.ts";
import { read, digest } from "./standard/input.ts";
import { verifyReport, groupTitle } from "./standard/report.ts";
import { verifyFrozen, requirePublishedLibraries, rounds, profiles } from "./standard/plan.ts";
import { byFile, groupName, timing, type Raw } from "./standard/analysis.ts";
import { lower, labels, type Detail } from "./standard/scores.ts";

const groups: Record<string, string> = {
  three: "三方主组",
  multi: "双库主组",
  single: "单库主组",
  more: "历史可取",
  field: "外部导出",
  confirm: "追加验证",
  landing: "发布页补充",
  robust: "压力及异常",
};
type RecordInfo = {
  name: string;
  positions: number;
  count: number;
  author: { receipt: string };
  review: { receipt: string };
};

function byDocument(run: Raw) {
  const rows = byFile(run);
  const sections = new Map<string, typeof rows>();
  for (const row of rows) {
    const v = sections.get(row.id) ?? [];
    v.push(row);
    sections.set(row.id, v);
  }
  const refs = new Map(run.refs.map((r) => [r.id, r]));
  return run.plan.samples.map((s) => {
    const ref = refs.get(s.id);
    const shows = sections.get(s.id)!;
    const material = !ref
      ? "只测打开"
      : !ref.expected.office
        ? "源字段"
        : ref.expected.exportType === "csv"
          ? "源字段和 Excel CSV"
          : "源字段和 Office 导出";
    const findings = shows.map((f) => {
      const attempts = run.trials.slice(f.start - 1, f.end);
      const quality = attempts.at(-1)!;
      const times = Object.fromEntries(timing.filter((key) => f.points[key]).map((k) => [k, f.points[k]]));
      return {
        engine: f.engine,
        round: f.round,
        slot: f.slot,
        success: f.success,
        complete: f.points.complete,
        times,
        attempts: attempts.map(({ index, stage, trial, trace }) => ({ index, stage, trial, trace })),
        q: quality.q,
        coverage: quality.coverage,
      };
    });
    return {
      id: s.id,
      scope: material,
      cross: ref?.cross.status,
      anchors: ref?.expected.anchors,
      origins: ref?.expected.csvOrigins,
      tabs: ref?.expected.gridTabs,
      findings,
    };
  });
}

export function pairTrace(name: string, first: Raw, repeat: Raw) {
  const a = byDocument(first),
    b = byDocument(repeat);
  assert.deepEqual(first.plan.samples, repeat.plan.samples);
  assert.deepEqual(first.plan.libraries, repeat.plan.libraries);
  assert.equal(first.plan.suite, repeat.plan.suite);
  const docs = first.plan.samples
    .map(({ id, fmt, sha256 }, i) => {
      assert.equal(a[i].id, id);
      assert.equal(b[i].id, id);
      assert.equal(a[i].findings.length, b[i].findings.length);
      for (const [j, f] of a[i].findings.entries()) {
        const g = b[i].findings[j];
        assert.deepEqual([f.engine, f.round, f.slot], [g.engine, g.round, g.slot]);
        assert.deepEqual(
          f.attempts.map((t) => [t.index, t.stage, t.trial]),
          g.attempts.map((t) => [t.index, t.stage, t.trial]),
        );
      }
      const sample = first.plan.samples[i];
      const participants = first.plan.libraries[fmt]!.map(({ name, version }) => ({ name, version }));
      return {
        id,
        fmt,
        sha256,
        group: groupTitle(groupName(sample)),
        participants,
        observations: [a[i], b[i]],
      };
    })
    .sort((v, w) => (v.id < w.id ? -1 : v.id > w.id ? 1 : 0));
  return { name, label: groups[name], runs: rounds(first.plan.suite), docs };
}
type Block = ReturnType<typeof pairTrace>;
type Recheck = ReturnType<typeof reconcile>;
function exceptions(comparison: string, contents: Record<string, string>, name: string, raw: Raw) {
  const base = "decision-" + name;
  const path = join(comparison, base, "sha256.json");
  assert.equal(digest(readFileSync(path)), contents[base + "/sha256.json"]);
  const receipt = read<Record<string, string>>(path);
  const load = <T>(ledger: string) => {
    const target = join(comparison, base, ledger);
    assert.equal(digest(readFileSync(target)), receipt[ledger]);
    return lines<T>(target);
  };
  const locate = (
    ledger: string,
    i: number,
    row: { id: string; engine: string; round: number },
    index: number,
  ) => {
    const t = raw.trials[index - 1];
    const { id, engine, round } = row;
    assert.deepEqual([id, engine, round, index], [t.id, t.engine, t.round, t.index]);
    return { name, id, engine, round, index, source: base + "/" + ledger, line: i + 1 };
  };
  return [
    ...load<Recheck["changes"][number]>("observations.jsonl").map((v, i) => ({
      ...locate("observations.jsonl", i, v, v.index),
      category: "fixed" as const,
      keys: [...v.measures.map((m) => m.key), ...(v.events.length ? ["complete"] : [])],
      events: v.events.map((e) => e.key),
    })),
    ...load<Recheck["extra"][number]>("coverage.jsonl").map((v, i) => ({
      ...locate("coverage.jsonl", i, v, v.index),
      category: "extra" as const,
      keys: ["complete"],
    })),
    ...load<Recheck["timings"][number]>("timing.jsonl").map((v, i) => ({
      ...locate("timing.jsonl", i, v, v.before.start),
      category:
        v.kind !== "missing"
          ? ("over" as const)
          : (v.before.median === null) !== (v.after.median === null)
            ? ("one" as const)
            : ("both" as const),
      keys: [v.metric],
      kind: v.kind,
      difference: v.difference,
      tolerance: v.tolerance,
    })),
  ];
}
function assemble(author: string, review: string, comparison: string) {
  const hash = (name: string) => digest(readFileSync(name));
  const frozen = verifyFrozen();
  const check = read<{ contents: Record<string, string>; freeze: string }>(
    join(comparison, "verification.json"),
  );
  assert.equal(check.freeze, frozen);
  const path = join(comparison, "conditions.json");
  assert.equal(hash(path), check.contents["conditions.json"]);
  const { totals, records, freeze } = read<{
    totals: { positions: number; distinct: number; supplementary: string };
    records: RecordInfo[];
    freeze: string;
  }>(path);
  assert.equal(freeze, frozen);
  const expected = ["multi", "single", "three", "more", "field", "confirm", "robust"];
  if (totals.supplementary === "measured") expected.push("landing");
  else assert.equal(totals.supplementary, "unverified");
  assert.deepEqual(
    records.map((v) => v.name),
    expected,
  );
  const configs: Block[] = [];
  const flagged: ReturnType<typeof exceptions> = [];
  let positions = 0;
  for (const v of records) {
    const load = (where: string, receipt: string) => {
      const dir = join(where, v.name);
      assert.equal(hash(join(dir, "sha256.json")), receipt);
      const raw = verifyReport(dir);
      assert.equal(raw.plan.purpose, "official");
      assert(!raw.plan.privateReference);
      assert.equal(raw.plan.freeze, frozen);
      requirePublishedLibraries(raw.plan.libraries);
      assert.equal(raw.trials.length, v.positions);
      assert.equal(raw.plan.samples.length, v.count);
      return raw;
    };
    assert.notEqual(v.author.receipt, v.review.receipt);
    const first = load(author, v.author.receipt);
    const pair = pairTrace(v.name, first, load(review, v.review.receipt));
    flagged.push(...exceptions(comparison, check.contents, v.name, first));
    positions += v.positions;
    configs.push(pair);
  }
  assert.equal(positions, totals.positions);
  assert.equal(new Set(configs.flatMap((b) => b.docs.map((d) => d.sha256))).size, totals.distinct);
  configs.sort((a, b) => Object.keys(groups).indexOf(a.name) - Object.keys(groups).indexOf(b.name));
  return {
    configs,
    exceptions: flagged,
    freeze,
    positions,
    unique: totals.distinct,
    labels,
    profiles,
    smaller: Object.keys(labels).filter(lower),
  };
}

function browse() {
  const get = (id: string) => document.getElementById(id)!;
  const data = JSON.parse(get("evidence").textContent!) as ReturnType<typeof assemble>;
  const first = (id: string) => get(id) as HTMLSelectElement;
  const list = first("group"),
    engine = first("engine"),
    round = first("round");
  const search = get("search") as HTMLInputElement;
  const select = first("file");
  const fmt = (v: number) => v.toLocaleString("en-US");
  const pct = (value: number) => (100 * value).toFixed(2) + "%";
  const ms = (value?: number | null) => (value == null ? "—" : value.toFixed(2));
  const states: Record<string, string> = {
    ok: "有内容信号",
    blank: "未见内容信号",
    error: "调用出错",
    crash: "崩溃",
    timeout: "超时",
    tool: "工具缺口",
    unmeasurable: "无法测量",
    incomplete: "未完成",
    "not-applicable": "不适用",
  };
  const stages: Record<string, string> = {
    open: "单次打开",
    prime: "预热",
    fresh: "首次",
    warm: "重开",
    quality: "质量",
  };
  const roles = ["首测", "复测"];
  const reasons: Record<string, string> = {
    "no-position-reference": "缺少图片位置参照",
    "no-office-raster": "缺少 Office 导出的页面图像",
    "no-merged-cells": "没有纳入核对的合并单元格",
    "no-content-signal": "没有探测到内容信号",
    "api-rejected": "渲染接口返回错误",
    "image-resource-limit": "图片超出采集资源限制",
    "partly-inaccessible-images": "有图片无法读取，不能完整核验",
    "image-decode-failed": "图片解码未完成",
    deadline: "调用超过规定时间",
    "blocked-timeout": "先前的超时阻止了本次调用",
    "blocked-crash": "先前的崩溃阻止了本次调用",
    uncaught: "出现未捕获异常",
    "ambiguous-word-picture-source": "无法确认 Word 图片来源和参照对应关系",
    "empty-ref": "参照中没有纳入核对的文字",
    "empty-out": "输出中没有纳入核对的文字",
    "empty-adj": "没有可核对的相邻字符对",
    "numeric-face": "范围内没有可比较的数值",
    "numeric-characters": "范围内没有可比较的数字显示文字",
    "negative-face": "范围内没有可比较的负数",
    "percent-face": "范围内没有可比较的百分数",
    "formula-face": "范围内没有可比较的公式显示文字",
    "date-face": "范围内没有可比较的日期形式",
    literal: "范围内没有可比较的源文字",
    "csv-no-text-anchor": "没有可用于验证 CSV 位置的源文字",
    "csv-text-anchor-conflict": "CSV 与源文字在对应地址存在冲突，此表的显示项暂停计分",
    "no-style-in-csv": "CSV 不保留样式",
    "no-merge-reference-in-csv": "CSV 不保留合并区域",
    "outside-drawn-grid": "待核验的单元格超出了从画布读到的范围",
    "no-dom-cell-style": "没有可核对样式的网页单元格",
    "ambiguous-draw": "画布文字的单元格归属不明确",
    "grid-unreadable": "无法读取这张表的网格",
    "tab-not-found": "未读取到初始表名",
    "one-sheet": "没有第二张可见表",
    "no-display-reference": "没有独立的显示文字参照",
    "no-second-display-reference": "没有第二张表的显示文字参照",
    "no-office-layout": "没有 Office 版面参照",
    "no-office-size": "没有 Office 页面尺寸参照",
    "no-pagination-reference": "没有独立分页参照",
    "no-raster": "没有参照页图像",
    "no-pdf-text": "没有可核对的 PDF 文字",
    "no-eligible-picture": "没有符合观察条件的图片",
    "no-direct-png-jpeg": "没有可直接比较的 PNG 或 JPEG 资源",
    "no-reliable-crop": "无法可靠取得图块",
    "no-outer-table": "没有可比较的外层表格",
    "no-header-footer": "没有纳入的页眉页脚文字",
    "header-lines-not-identifiable": "无法识别输出中的页眉页脚行",
    "failed-trial": "本阶段至少一次未完成",
    "no-signal": "至少一次缺少这个信号",
    "character-matrix-limit": "字符顺序比较超过预定的计算上限",
    "word-matrix-limit": "同词的版面匹配超过预定的计算上限",
    "row-matrix-limit": "表格行比较超过预定的计算上限",
  };
  const reason = (code: string) => {
    const note = reasons[code] ?? states[code];
    return note ? note + " · " + code : code;
  };
  const b = () => data.configs[list.selectedIndex];
  const doc = () => b().docs[select.selectedIndex];
  const reads = () =>
    doc().observations.map((v) =>
      v.findings.find((t) => t.engine === engine.value && t.round === Number(round.value))!,
    );
  const node = (tag: string, value: string, cls = "") => {
    const e = document.createElement(tag);
    e.textContent = value;
    e.className = cls;
    return e;
  };
  const opts = (field: HTMLSelectElement, values: string[][], selected?: string) => {
    field.replaceChildren(...values.map(([value, label]) => new Option(label, value)));
    if (selected && values.some(([v]) => v === selected)) field.value = selected;
  };
  const value = (id: string, text: string) => {
    get(id).textContent = text;
  };
  const pages = [
    ["FD06", "分页", "three", "office-lite", "pages"],
    ["P02", "文字顺序", "multi", "pptxjs", "ordered"],
    ["FX06", "数字显示", "multi", "vue-office", "numberTextWindow"],
    ["FP03", "回调", "multi", "vue-office", "picture"],
    ["NX4513", "参照冲突", "field", "vue-office", "displayWindow"],
    ["BP005", "异常输入", "robust", "vue-office", "complete"],
    ["D060", "视口", "more", "office-lite", "fresh-first-ms"],
    ["X052", "重开", "more", "sheetjs", "complete"],
    ["NX0189", "标签位置", "field", "sheetjs", "initialSheet"],
    ["NX4456", "表名空格", "field", "vue-office", "initialSheet"],
    ["ND4482", "追加验证", "confirm", "docx-preview", "pixels40"],
    ["ND0336", "图片核对", "field", "docx-preview", "picture"],
  ];
  let selected = "";
  const describe = (d: Detail) => {
    const named: Record<string, string> = {
      "first-visible-worksheet": "首张可见数据表",
      same: "一致",
      different: "有差异",
      absent: "未找到",
      horizontal: "水平对齐",
      vertical: "垂直对齐",
      wrap: "换行设置",
      alignment: "对齐和换行",
      display: "显示文字",
      "numeric-characters": "数字显示文字",
      "formula-face": "公式显示文字",
      "numeric-face": "数值",
      "percent-face": "百分数显示文字",
      "negative-face": "负数显示文字",
      literal: "源文字",
      "date-face": "日期显示文字",
    };
    const n = (v: number | string) => (typeof v === "number" ? String(v) : (named[v] ?? v));
    const at = d.at === "file" ? "文件" : d.at === "tab" ? "表标签" : d.at.replaceAll(",", "、");
    const extra = d.pass === undefined ? "" : "　计入 " + d.pass + " / " + d.total;
    return at + "　参照 " + n(d.expected) + "　观测 " + n(d.got) + extra;
  };
  const summary = (x: ReturnType<typeof reads>[number], key: string) => {
    if (key === "complete") return x.complete.value === null ? "工具缺口" : x.success ? "全程完成" : "未完成";
    if (key.endsWith("-ms")) {
      const t = x.times[key];
      return t.value == null ? states[t.state] : ms(t.value) + " ms";
    }
    const q = x.q![key];
    return q.state === "measured" ? pct(q.value) : states[q.state];
  };
  const tips: Record<string, string> = {
    complete: "一轮的所有位置都正常结束才算全程完成。工具缺口另列。异常样本被拒绝有时符合预期。",
    "fresh-first-ms":
      "首次打开时，在视口内连续两帧检测到候选内容的时间。下方的像素检查来自另一次质量测量，不能用来推算正文实际出现的时间。",
    "warm-first-ms": "同页重开时，在视口内连续两帧检测到候选内容的时间。标题或网格线也可能触发信号。",
    pages: "参照与输出的页框数量相同时得 100%。Word 的页框数可能和打印分页不同。额外页面不进入参照页像素差。",
    characters: "按字符出现次数配对，不检查顺序。PPT 按同一幻灯片序号比较。",
    ordered: "保持相对顺序时，最多能找到多少源字符。源文字与网页提取顺序都未必等于视觉阅读顺序。",
    picture:
      "同一对图片要同时符合中心位置、尺寸和图块要求。可对照矩形覆盖、图片宽高和图块差 20% 三项。小字变化仍可能漏掉。",
    "fresh-callback-ms": "从首次调用到接口返回的时间。即使屏幕上始终没有正文信号，也可能收到回调。",
    "fresh-ready-ms":
      "首次打开后，等待回调、字体与图片，再核对相邻两帧的位置与内容信号。短暂稳定后画面仍可能变化。",
    "warm-callback-ms": "同一网页重开时从调用到接口返回的时间。预热单列，后续失败与受阻位置见下方。",
    "warm-ready-ms": "同一网页重开后，在回调、字体和图片处理后核对连续两帧的短暂稳定。不能推断已可阅读。",
    precision: "输出的非空白字符中，能按出现次数与源文字配对的比例。页眉和母版可能带来额外字符。",
    adjacent: "按出现次数核对源文件中连续的两个字符。整段互换可能只影响相邻部分的边界。",
    layout1:
      "同一页的相同词块，中心横向偏差至多为页宽的 1%，纵向至多为页高的 1%。再看 3% 可检查对容差的依赖。",
    layout3: "同一页的相同词块，中心横纵偏差分别不超过页宽、页高的 3%。与 1% 分别做一对一匹配。",
    header: "在同页上下边缘寻找可辨识的页眉和页脚词块。页码、重复表头和错位可能影响判断。",
    perceptual:
      "Pixelmatch 以 0.1 为阈值，计入抗锯齿像素。分母是所有参照页的像素数，缺页按白页计。未测人的主观感受。",
    center: "同一页内，中心横向偏差不超过页宽的 2%，纵向不超过页高的 2%。匹配中心时不检查图像内容。",
    size: "同一页内，宽和高相对参照图片自身的误差都不超过 5%。尺寸相同的两张图仍可能内容不同。",
    literal: "在第一张可见数据表 A1 到 AX200 核对非公式的源文字。参照格超出画布已绘制的范围时会整项缺测。",
    secondLiteral: "在第二张可见数据表 A1 到 D8 核对非公式的源文字。只有一张表时不适用。",
    secondDisplay: "按地址核对第二张可见数据表 A1 到 D8 的参照文字。无法选表或缺少可靠参照时保留缺口。",
    display: "在 A1 到 AX200 对照非空参照文字，保留内部空格、大小写和小数位。可见文字相同仍可能有排版差异。",
    number:
      "在 A1 到 AX200 对照可解析的十进制数值。末尾零和正负零不改变数值，货币符号等不可解析形式另查显示文字。",
    numberText: "在 A1 到 AX200 逐字核对与数值比较完全相同的一批格子。检查尾零、千分位或符号等显示差异。",
    formula: "按有公式标记的格子核对参照显示文字。缓存值吻合不能证明浏览器正确重算了公式。",
    negative: "只检查可解析负数的显示文字，丢失负号或少一个末尾零都可能失配。要区分两者，请另看数值。",
    date: "检查呈三段数字日期形式的参照格显示原文。这一项只识别外观，不能证明日期含义正确。",
    percent: "对可解析且以百分号结尾的参照格核对显示原文。相同数值显示为小数也会失配。",
    merge: "按参照合并区域逐个核对可见行列集合。只有读取到可靠的合并关系时才计入。",
    horizontal: "逐格检查网页表格的水平对齐样式。文字被截断或覆盖时，属性吻合仍可能看不清。",
    vertical: "逐格检查网页表格的垂直对齐样式。无法看到单元格属性的画布不会据此得零分。",
    wrap: "核对文字换行属性。实际是否换行还取决于内容、字号和列宽。",
    alignment: "同一显示格的水平对齐、垂直对齐和换行属性必须同时符合参照。三项都吻合仍可能有其他版面差异。",
    pixels20: "按参照页统计颜色任一通道相差大于 20 的像素占比。缺页按白页计，多出的页面另看页框数量。",
    pixels40: "按参照页统计颜色任一通道相差大于 40 的像素占比。缺页按白页计，多出的页面另看页框数量。",
    pixels60: "按参照页统计颜色任一通道相差大于 60 的像素占比。缺页按白页计，多出的页面另看页框数量。",
    crop10: "将页面上成对的图片区域缩至 48 × 48，统计颜色通道差大于 40 的像素。占比至多 10% 才算命中。",
    crop20: "将页面上成对的图片区域缩至 48 × 48，统计颜色通道差大于 40 的像素。占比至多 20% 才算命中。",
    crop30: "将页面上成对的图片区域缩至 48 × 48，统计颜色通道差大于 40 的像素。占比至多 30% 才算命中。",
    overlap: "交集达到较小矩形的一半即可，按参照顺序逐个匹配。内容、中心、尺寸是否同时相符，请另看联合匹配。",
    numberTextWindow: "在 A1 到 D8 内对照同一批数字格的显示文字。数值相同，末尾零位数仍可能不同。",
    displayWindow: "在 A1 到 D8 按单元格地址核验可见文字。没有可靠显示参照时保留缺口。",
    initialSheet:
      "记录默认打开时的唯一标签和第一张可见数据表是否逐字同名。保存时活动标签可能不同，质量测量会按完整名称另行定位。",
    samePage: "比较在同一页命中的 PDF 词块。全文命中也可能伴随分页变化。",
    pdfTokens: "按文字内容计数。分母是 PDF 中的词块数，不要求在同一页。",
    line: "统计完整文字行匹配时命中的词块，不限定同页。换行、分词和拆行都可能改变结果。",
    aspect: "在相同幻灯片序号，宽高比相对偏差不超过 2% 算一次匹配。",
    table: "按最外层表格的格子数、跨行跨列结构依序匹配行。表内文字另计。",
    literalWindow: "只在 A1 到 D8 按地址核验源文字。数字、日期和公式的最终显示应查独立参照。",
    numberWindow: "核对 A1 到 D8 可解析数字的十进制数值。末尾零位数另见同批数字格文字。",
    bitmap: "按源文件内不同 PNG 和 JPEG 资源的缩略图匹配。相同图片重复显示也只计一次。",
  };
  const buckets = {
    fixed: "固定读数变化",
    extra: "辅助观测变化",
    over: "计时超限",
    one: "单侧计时缺失",
    both: "两侧计时缺失",
  };
  const events = {
    units: "内容单元",
    denied: "拦截",
    broken: "断图",
    uncaught: "未捕获异常",
    status: "状态",
    reason: "原因",
  };
  const category = first("category"),
    exception = first("exception");
  const relevant = () =>
    data.exceptions.filter(
      (v) =>
        v.name === b().name &&
        v.id === doc().id &&
        v.engine === engine.value &&
        v.round === Number(round.value),
    );
  function explainDifference(key: string, active: ReturnType<typeof reads>) {
    const notes = get("differences");
    notes.replaceChildren();
    exception.value = "";
    if (category.value) {
      const match = data.exceptions.findIndex(
        (v) =>
          v.category === category.value &&
          v.name === b().name &&
          v.id === doc().id &&
          v.engine === engine.value &&
          v.round === Number(round.value) &&
          v.keys.includes(key),
      );
      if (match >= 0) exception.value = String(match);
    }
    for (const v of relevant().filter((v) => v.keys.includes(key))) {
      const text = [buckets[v.category]];
      if (v.category === "fixed") {
        if (key === "complete") {
          const [a, b] = active.map((t) => t.attempts.find((p) => p.index === v.index)!.trace);
          for (const k of v.events)
            text.push(events[k] + " " + (a[k] === "" ? "无" : a[k]) + " → " + (b[k] === "" ? "无" : b[k]));
        } else {
          const [a, b] = active.map((x) => x.q![key]);
          if (a.state === "measured" && b.state === "measured" && a.total === b.total && a.pass !== b.pass) {
            text.push(
              (key.startsWith("pixels") || key === "perceptual" ? "不同像素数" : "计入数") +
                "从 " +
                fmt(a.pass) +
                " 变为 " +
                fmt(b.pass) +
                "，相差 " +
                fmt(Math.abs(b.pass - a.pass)),
            );
            if (pct(a.value) === pct(b.value)) text.push("百分比取两位小数后相同");
          } else text.push("本项的状态、计数或明细发生变化");
        }
      } else if (v.category === "extra") text.push("同一位置的辅助记录不同，请核对下方取样和覆盖情况");
      else if (v.category === "over") {
        text.push("中位数相差 " + ms(v.difference) + " ms，容差 " + ms(v.tolerance) + " ms");
        text.push(
          v.kind === "different-host"
            ? "运行硬件不同"
            : v.kind === "trial-ranges-overlap"
              ? "两次的逐次计时范围有交集"
              : "两次的逐次计时范围没有交集",
        );
      } else text.push("缺失读数无法判定为容差内");
      const p = node("p", text.join("。") + "。", "issue");
      p.append(node("small", "comparison/" + v.source + " · 第 " + v.line + " 行"));
      notes.append(p);
    }
  }
  function detail(key: string) {
    selected = key;
    const active = reads();
    const clock = key.endsWith("-ms"),
      pixels = key.startsWith("pixels") || key === "perceptual";
    const label = key === "complete" ? "本轮任务" : data.labels[key];
    value("focus", label);
    value(
      "kind",
      key +
        (key === "complete" || key === "initialSheet"
          ? ""
          : data.smaller.includes(key)
            ? "　越低越好"
            : "　越高越好"),
    );
    const note = tips[key] ?? "缺少可靠观测的项目不作为零分。";
    value("hint", clock ? "取同阶段完整读数的中位数。" + note : note);
    explainDifference(key, active);
    const dest = get("pair");
    dest.replaceChildren();
    for (const [i, x] of active.entries()) {
      const block = node("article", "", "result");
      const last = x.attempts.at(-1)!;
      const used = clock
        ? x.attempts.filter((a) => key.startsWith(a.stage + "-"))
        : key === "complete"
          ? x.attempts
          : [last];
      const label = "第 " + used[0].index + (used.length > 1 ? "–" + used.at(-1)!.index : "") + " 行";
      block.append(node("span", roles[i] + " · " + label, "minor"), node("strong", summary(x, key)));
      if (key === "complete") {
        block.append(
          node(
            "p",
            x.attempts.filter((a) => a.trace.status === "ok").length +
              " / " +
              x.attempts.length +
              " 个位置完成",
          ),
        );
      } else if (clock) {
        const t = x.times[key];
        block.append(
          node(
            "p",
            t.value == null
              ? reason(t.reason ?? "未测得")
              : t.spread == null
                ? "单次读数"
                : "中位绝对偏差 " + ms(t.spread) + " ms",
          ),
        );
      } else {
        const m = x.q![key];
        if (m.state !== "measured") {
          block.append(node("p", reason(m.reason), "issue"));
        } else {
          block.append(node("p", (pixels ? "不同像素 " : "计入 ") + fmt(m.pass) + " / " + fmt(m.total)));
          const lines = node("div", "", "fragments");
          for (const part of m.detail) lines.append(node("div", describe(part)));
          if (m.detail.length) {
            lines.tabIndex = 0;
            block.append(lines);
          }
        }
      }
      dest.append(block);
    }
    for (const btn of get("metrics").querySelectorAll("button"))
      btn.setAttribute("aria-pressed", String(btn.dataset.key === key));
    value(
      "command",
      ["author", "review"]
        .map(
          (side) =>
            "node standard/cli.ts explain --out " +
            side +
            "/" +
            b().name +
            " --id " +
            doc().id +
            " --metric " +
            key,
        )
        .join("\n"),
    );
  }

  function show() {
    value("error", "");
    const entry = doc(),
      side = reads(),
      row = side[0];
    const ref = entry.observations.map((v) => {
      const csv = v.anchors?.map(
        (a, i) =>
          "表 " +
          (i + 1) +
          " 从 " +
          v.origins![i] +
          " 起，文字按地址吻合 " +
          fmt(a.equal) +
          " / " +
          fmt(a.eligible) +
          (!a.eligible ? "（无可用文字）" : a.equal !== a.eligible ? "（有冲突）" : ""),
      );
      const tabs = v.tabs?.map(
        (t, i) =>
          "数据表 " +
          (i + 1) +
          " 在第 " +
          t.position +
          " 个可见标签" +
          (t.edgeSpace ? "（表名首尾有空白）" : ""),
      );
      return (
        v.scope +
        (tabs ? "　" + tabs.join("　") : "") +
        (!v.cross ? "" : v.cross === "agree" ? " · 两种读取方式的源字段一致" : " · 源字段冲突") +
        (csv ? "　" + csv.join("　") : "")
      );
    });
    value("sample", entry.id + " · " + entry.fmt.toUpperCase());
    value(
      "scope",
      b().name +
        " / " +
        entry.group +
        "　" +
        (ref[0] === ref[1] ? ref[0] : "首测 " + ref[0] + "。复测 " + ref[1]),
    );
    value("identity", entry.sha256);
    value("route", "author/" + b().name + "/records.jsonl　与　review/" + b().name + "/records.jsonl");
    const size = data.profiles[row.round - 1];
    value("position", "本轮第 " + row.slot + " 个运行　·　" + size.width + " × " + size.height);
    const metrics = get("metrics");
    metrics.replaceChildren();
    const keys = ["complete", ...Object.keys(row.q ?? {}), ...Object.keys(row.times)];
    if (!keys.includes(selected)) selected = "complete";
    const flagged = new Set(relevant().flatMap((v) => v.keys));
    let picked: HTMLElement | undefined;
    for (const k of keys) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "measure";
      btn.dataset.key = k;
      const name = k === "complete" ? "全程完成" : data.labels[k];
      const title = node("span", name);
      if (flagged.has(k)) {
        const marker = node("b", " *", "issue");
        marker.title = "复测有差异或缺测，点开查看记录";
        title.append(marker);
      }
      btn.append(title);
      for (const s of side) btn.append(node("span", summary(s, k)));
      btn.setAttribute(
        "aria-label",
        name +
          (flagged.has(k) ? "，有差异或缺测" : "") +
          "，首测 " +
          summary(side[0], k) +
          "，复测 " +
          summary(side[1], k),
      );
      btn.onclick = () => {
        detail(k);
        if (matchMedia("(max-width: 860px)").matches) get("inspect").scrollIntoView({ block: "nearest" });
      };
      metrics.append(btn);
      if (k === selected) picked = btn;
    }
    metrics.scrollTop = picked ? Math.max(0, picked.offsetTop - metrics.clientHeight / 3) : 0;
    detail(selected);
    const table = get("attempts");
    table.replaceChildren();
    for (const [i, a] of row.attempts.entries()) {
      const tr = node("tr", "");
      const header = document.createElement("th");
      header.scope = "row";
      header.append(node("b", "第 " + a.index + " 行"), node("small", stages[a.stage] + " " + a.trial));
      tr.append(header);
      for (const s of side) {
        const v = s.attempts[i].trace;
        const cell = node("td", "");
        cell.append(
          node(
            "b",
            v.reason.startsWith("blocked-") ? "受阻" : states[v.status],
            v.status === "ok" ? "" : "issue",
          ),
        );
        if (v.reason) cell.append(node("small", reason(v.reason)));
        tr.append(
          cell,
          node("td", ms(v.callback)),
          node("td", ms(v.first)),
          node("td", ms(v.ready)),
          node("td", v.units + " / " + v.denied + " / " + v.uncaught + " / " + v.broken),
        );
      }
      table.append(tr);
    }
    const cover = side.map((x, i) => {
      const grids = x.coverage?.grid?.map(
        (g, n) =>
          "表 " +
          (n + 1) +
          " " +
          (g.method === "dom" ? "网页" : g.method === "canvas" ? "画布" : "未观测") +
          "，读取 " +
          fmt(g.cells) +
          " 格" +
          (g.ambiguous ? "，无法定位 " + fmt(g.ambiguous) + " 项" : ""),
      );
      const ink =
        x.coverage?.ink === undefined || x.coverage.viewportInk === undefined
          ? "未取样"
          : "左上 " +
            fmt(x.coverage.ink) +
            " / 480,000，整个视口 " +
            fmt(x.coverage.viewportInk) +
            " / " +
            fmt(size.width * size.height);
      return roles[i] + " · " + ink + (grids?.length ? "　" + grids.join("　") : "");
    });
    value(
      "ink",
      row.q
        ? "质量轮同一张截图中，与左上首像素任一通道相差超过 20 的像素数。左上取样区为 800 × 600。边框也能产生对比。\n" +
            cover.join("\n")
        : "快速任务仅记录打开结果，不计算内容质量。",
    );
    get("prior").toggleAttribute("disabled", select.selectedIndex === 0);
    get("next").toggleAttribute("disabled", select.selectedIndex === b().docs.length - 1);
  }
  function switchDoc(preferred = engine.value, level = round.value) {
    opts(
      engine,
      doc().participants.map((x) => [x.name, x.name + " " + x.version]),
      preferred,
    );
    opts(
      round,
      b().runs.map((n) => [String(n), "第 " + n + " 轮"]),
      level,
    );
    search.value = "";
    show();
  }
  function fill(id: string, preferred?: string, level?: string) {
    opts(
      select,
      b().docs.map((d) => [d.id, d.id + "  ·  " + d.fmt.toUpperCase()]),
      id,
    );
    switchDoc(preferred, level);
  }
  const step = (offset: number) => {
    select.selectedIndex += offset;
    switchDoc();
  };
  function find() {
    const key = search.value.trim().toUpperCase();
    if (!key) {
      value("error", "请输入样本编号。");
      return;
    }
    const match = [b(), ...data.configs].find((v) => v.docs.some((d) => d.id === key));
    if (!match) {
      value("error", "未找到 " + key.slice(0, 20) + "，仍显示 " + doc().id + "。");
      return;
    }
    list.value = match.name;
    fill(key);
  }
  const totals = Object.entries(buckets).map(([k, title]) => [
    k,
    title + " " + fmt(data.exceptions.filter((v) => v.category === k).length),
  ]);
  value("exceptions-title", "定位复测差异与缺测");
  value("exception-counts", totals.map((v) => v[1]).join("　·　"));
  opts(category, [["", "按类型查找"], ...totals]);
  const describeException = (v: (typeof data.exceptions)[number]) => {
    const what =
      v.category === "extra"
        ? "辅助观测"
        : v.category === "fixed" && v.events.length
          ? v.events.map((k) => events[k]).join("、")
          : data.labels[v.keys[0]];
    return v.id + " · " + v.engine + " · 第 " + v.round + " 轮 · " + what + " · " + v.name;
  };
  category.onchange = () => {
    opts(exception, [
      ["", "选择记录并定位"],
      ...data.exceptions.flatMap((v, i) =>
        v.category === category.value ? [[String(i), describeException(v)]] : [],
      ),
    ]);
    exception.disabled = exception.options.length < 2;
    explainDifference(selected, reads());
  };
  exception.onchange = () => {
    if (exception.value === "") return;
    const v = data.exceptions[Number(exception.value)];
    list.value = v.name;
    selected = v.keys[0];
    fill(v.id, v.engine, String(v.round));
  };
  value("total", fmt(data.unique) + " 份不同输入　·　每次 " + fmt(data.positions) + " 个位置");
  value("freeze", data.freeze);
  opts(
    list,
    data.configs.map((c) => [c.name, c.label + " · " + fmt(c.docs.length)]),
  );
  const unique = [...new Set(data.configs.flatMap((c) => c.docs.map((d) => d.id)))].sort();
  search.oninput = () => {
    const term = search.value.trim().toUpperCase();
    get("hints").replaceChildren(
      ...unique
        .filter((id) => id.startsWith(term))
        .slice(0, 20)
        .map((id) => new Option(id, id)),
    );
    value("error", "");
  };
  search.onkeydown = (e) => {
    if (e.key === "Enter") find();
  };
  get("go").onclick = find;
  list.onchange = () => fill(select.value);
  select.onchange = () => switchDoc();
  engine.onchange = round.onchange = show;
  get("prior").onclick = () => step(-1);
  get("next").onclick = () => step(1);
  for (const [id, topic, group, name, key] of pages) {
    if (!data.configs.some((c) => c.name === group && c.docs.some((d) => d.id === id))) continue;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = topic + " · " + id;
    btn.onclick = () => {
      list.value = group;
      selected = key;
      fill(id, name, "1");
    };
    get("examples").append(btn);
  }
  if (get("examples").querySelector("button"))
    (get("examples").querySelector("button") as HTMLButtonElement).click();
  else fill("");
}

export function tracePage(data: ReturnType<typeof assemble>) {
  const json = JSON.stringify(data).replaceAll("<", "\\u003c");
  const js = "(" + browse.toString().replaceAll("\r\n", "\n") + ")()";
  const css = String.raw`
:root{
 --ink:#162e36;--dark:#10363a;--paper:#f6f8f5;--muted:#49626a;--line:#ccd9d7;--light:#e1efea;--accent:#006656;--danger:#933c14;--white:#fff;
 --tiny:12px;--s:13px;--m:15px;--l:18px;--xl:26px;--pad:22px;--g:16px;--soft:7px;
 font:var(--m)/1.55 "Segoe UI","Microsoft YaHei",sans-serif;font-variant-numeric:tabular-nums;color:var(--ink);background:var(--paper)
}
*{box-sizing:border-box}body,h1,h2,p{margin:0}header{color:white;background:var(--dark)}
main,.mast{max-width:1360px;padding:24px 40px;margin:auto}
.mast,.tools,.row,.bar,.nav,.examples{display:flex;align-items:center;gap:var(--g);flex-wrap:wrap}
.mast,.row,.bar{justify-content:space-between}
.brand{font-size:var(--tiny);letter-spacing:.16em;font-weight:650;color:#acdfce}
h1,.id{font-size:var(--xl);font-weight:650;letter-spacing:-.025em}
h2{font-size:var(--l);font-weight:650}.mast p{font-size:var(--s);color:#d7ece7}
.mast .meta{text-align:right;display:grid;gap:4px;font-weight:500}
main{display:grid;gap:var(--g);min-width:0}
main>*,.split>*,.readings,.pair>*,label,.field{min-width:0}
p,.minor,small,label{color:var(--muted);font-size:var(--s)}small,label{display:block}
label{font-weight:600}h2,.ink,.title{color:var(--ink)}
button,input,select{font:inherit;font-weight:500;color:var(--ink);background:white;border:1px solid var(--line);border-radius:5px;padding:7px 10px;min-height:37px}
button,select,summary{cursor:pointer}
button:hover:not(:disabled),button[aria-pressed="true"]{background:var(--light);color:var(--accent);border-color:#6eaca0}
button:disabled{color:#96a9a7;cursor:default}
:focus-visible{outline:3px solid #248d72;outline-offset:1px}
.tools{align-items:flex-end;gap:12px;display:grid;grid-template-columns:1.08fr 1fr 1.4fr 1.15fr .53fr}
input,select{width:100%;margin-top:5px;font-size:var(--m);max-width:100%;min-width:0}
.nav,.examples{gap:6px}.nav{flex-wrap:nowrap;margin-top:5px}
.nav input,.nav select{margin:0}.nav button{padding:6px 12px}
#go{background:var(--accent);color:white;border-color:var(--accent);flex:none}
.examples{margin-top:16px;font-size:var(--s)}.examples button{padding:4px 10px;min-height:31px}
.examples p{margin-right:4px}.issue{color:var(--danger)}
#exception-menu{margin-top:14px;padding:12px 0 0;border:0;border-top:1px solid var(--line);border-radius:0}
#exception-counts{color:var(--muted);font-weight:400;margin-left:14px}
#exception-menu .nav{flex-wrap:wrap}#category{flex:1 1 180px}#exception{flex:3 1 420px}
#differences p{margin-bottom:14px;padding:8px 10px;background:#fff5e9;border-left:3px solid currentColor;overflow-wrap:anywhere}
#differences small{margin-top:4px;font-size:var(--tiny)}
#error:empty{display:none}#error{margin-top:10px}
.panel,details{border:1px solid var(--line);border-radius:var(--soft);background:var(--white)}
.panel{padding:var(--pad)}
.split{display:grid;grid-template-columns:minmax(332px,.87fr) minmax(0,1.13fr);gap:var(--g);align-items:start}
.measure{display:grid;grid-template-columns:minmax(0,1fr) 5.8em 5.8em;gap:6px;width:100%;padding:10px 15px;background:transparent;text-align:right;font-size:var(--s);font-weight:500;align-items:center;border:0;border-radius:0;border-bottom:1px solid #e3ebe8}
.measure span:first-child{text-align:left}.measure.head{background:var(--ink);color:white;font-weight:600;border-radius:6px 6px 0 0}
.measure[aria-pressed="true"]{box-shadow:inset 4px 0 var(--accent);font-weight:650}
.measure:focus-visible{outline-offset:-3px}
#metrics{max-height:398px;overflow:auto;position:relative}
#metrics button:last-child{border:0}
#inspect{border-top:3px solid var(--accent)}#focus{margin-top:2px}
#hint{margin:8px 0 16px;max-width:44em}
.pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));border-block:1px solid var(--line)}
.result{padding:14px 16px 16px 0;overflow-wrap:anywhere}.result+.result{padding-inline:16px 0;border-left:1px solid var(--line)}
.result strong{display:block;font-size:var(--xl);line-height:1.4;color:var(--ink);margin:4px 0}
.fragments{font-size:var(--s);overflow:auto;max-height:155px;margin-top:10px;color:var(--muted)}
.fragments div+div{border-top:1px dotted var(--line);padding-top:5px;margin-top:5px}
#ink{margin-top:14px;white-space:pre-line}
.row{gap:10px}.bar{gap:6px;margin-bottom:14px}
.scroll{overflow:auto;border:1px solid var(--line);border-radius:5px}
table{width:100%;white-space:nowrap;border-collapse:collapse;background:var(--white);font-size:var(--s)}
td,th{padding:7px 11px;text-align:right;border-bottom:1px solid var(--line)}
tr:last-child td,tr:last-child th{border-bottom:0}
thead th{background:var(--light);color:var(--dark);font-weight:600}
thead tr:first-child th[colspan]{text-align:center}
thead tr:first-child th+th,thead tr+tr th:nth-child(5n+1),tbody td:nth-child(5n+2){text-align:left;border-left:1px solid var(--line)}
thead tr:first-child th+th{text-align:center}
th[scope="row"],th[rowspan]{text-align:left;position:sticky;left:0;background:var(--paper)}
tbody b{font-weight:550}tbody small{font-size:var(--tiny)}
.caption{margin-top:10px}
details{padding:14px var(--pad);font-size:var(--s);overflow-wrap:anywhere}
summary{font-weight:600}details p,pre{margin-top:12px}
pre,code{font:var(--s)/1.6 Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere}
pre{background:var(--paper);padding:12px;border-radius:5px}
footer{font-size:var(--s);color:var(--muted);padding:4px 0 14px}
@media(max-width:1040px){
 :root{--pad:17px;--g:13px}.mast,main{padding:20px 24px}.tools{grid-template-columns:repeat(6,minmax(0,1fr))}
 .tools>*{grid-column:span 2}.tools>*:first-child,.tools>*:nth-child(2){grid-column:span 3}
 .measure{padding-inline:11px}.split{grid-template-columns: .95fr 1fr}
 .result strong{font-size:22px}
}
@media(max-width:860px){
 .split{display:flex;flex-direction:column}.split>*{width:100%}#metrics{max-height:206px}
 .mast .meta{text-align:left}.measure{grid-template-columns:1fr 7em 7em}
}
@media(max-width:600px){
 :root{--pad:14px;--xl:22px;--g:12px}.mast,main{padding:16px 12px}
 .tools{display:flex;align-items:stretch;gap:10px}.tools>*{flex:1 1 100%;min-width:0}
 .tools>label:nth-child(4){flex:1 1 60%}.tools>label:last-child{flex:1 1 30%}
 .examples{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
 #exception-counts{display:block;margin:5px 0 0}
 .examples p{grid-column:1/-1}.examples button{padding-inline:4px;min-height:36px}
 .measure{grid-template-columns:minmax(0,1fr) 5.5em 5.5em;font-size:var(--s);padding:9px 10px}
 .result{padding-right:9px}.result+.result{padding-left:10px}.result strong{font-size:20px}
 .row{display:block}.fragments{font-size:var(--tiny)} td,th{padding:6px 9px}
}
`.replaceAll("\r\n", "\n");
  const signature = (s: string) => "'sha256-" + createHash("sha256").update(s).digest("base64") + "'";
  return `<!doctype html>
<html lang="zh-CN">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${signature(css)}; script-src ${signature(js)}; base-uri 'none'; form-action 'none'">
<title>逐文件核对 · Office Docs Benchmark 1.1.1</title><style>${css}</style></head>
<body>
<header><div class="mast"><div><div class="brand">OFFICE DOCS BENCHMARK　 /　1.1.1</div><h1>逐文件核对</h1></div>
<div class="meta"><div id="total"></div><p>对照同一库的两次测量。单份文件不能决定排名。</p></div></div></header>
<noscript>此页使用本地脚本筛选。也可以查看同一版本的 RESULTS.md 和各组 report.md。</noscript>
<main>
<section class="panel">
<div class="tools">
<div class="field"><label for="search">查找编号</label><div class="nav"><input id="search" type="search" list="hints" autocomplete="off" placeholder="例如 FD06" maxlength="20"><datalist id="hints"></datalist><button id="go" type="button">定位</button></div></div>
<label>运行配置<select id="group"></select></label>
<div class="field"><label for="file">样本</label><div class="nav"><button id="prior" type="button" aria-label="上一个样本">‹</button><select id="file"></select><button id="next" type="button" aria-label="下一个样本">›</button></div></div>
<label>渲染库<select id="engine"></select></label><label>轮次<select id="round"></select></label>
</div>
<p role="status" id="error" class="issue"></p>
<div id="examples" class="examples"><p>典型案例</p></div>
<details id="exception-menu"><summary><span id="exceptions-title"></span><span id="exception-counts"></span></summary>
<p>星号表示该指标有记录需要核查。固定读数和辅助观测按位置计，计时按文件、库、轮次和指标计。同一位置可同时出现多类记录。</p>
<div class="nav"><select aria-label="复核记录类型" id="category"></select><select id="exception" aria-label="定位复核记录" disabled><option value="">选择记录并定位</option></select></div></details>
</section>
<div class="row" aria-live="polite"><div><h2 id="sample" class="id"></h2><p id="scope"></p></div><p id="position"></p></div>
<div class="split">
<section class="panel readings" aria-label="选择一项读数">
<div class="measure head"><span>指标</span><span>首测</span><span>复测</span></div>
<div id="metrics"></div></section>
<section class="panel" id="inspect" aria-live="polite"><span id="kind" class="minor"></span>
<h2 id="focus"></h2><p id="hint"></p><div id="differences"></div><div class="pair" id="pair"></div><p id="ink"></p>
</section>
</div>
<section class="panel">
<div class="bar"><h2>每次尝试</h2><p>时间单位为毫秒。横向滚动可查看两次测量。</p></div>
<div class="scroll" tabindex="0" role="region" aria-label="首测和复测的逐次记录">
<table><thead><tr><th rowspan="2" scope="col">位置</th><th colspan="5" scope="colgroup">首测</th><th colspan="5" scope="colgroup">复测</th></tr>
<tr>${'<th scope="col">状态</th><th scope="col">回调</th><th scope="col">信号</th><th scope="col">稳定</th><th scope="col">单元 / 拦截 / 异常 / 断图</th>'.repeat(2)}</tr>
</thead><tbody id="attempts"></tbody></table></div>
<p class="caption">信号指视口内首次探测到内容，稳定指布局短暂稳定。横线为没有读数，单元为程序检测的内容单元。拦截、异常和断图分别记录被阻止的行为、未捕获错误和加载失败的图片。预热和质量轮的时间仅供追查。</p>
</section>
<details><summary>证据位置、输入指纹和复查命令</summary><p>当前文件所在的两份记录</p><code id="route"></code>
<p>文件 SHA-256</p><code id="identity"></code><p>工具冻结指纹</p><code id="freeze"></code>
<p>在解压首测与复测证据的工具目录执行。命令列出这份文件的所有库与轮次。</p><pre id="command"></pre>
</details>
<footer>本页离线展示已验证的逐次观测。查看最终保留与撤回的方向，请打开 RESULTS.html。分母、阈值和已知限制见 standard/PLAN.md。</footer>
</main>
<script type="application/json" id="evidence">${json}</script><script>${js}</script></body></html>
`;
}
if (import.meta.main) {
  const [a, b, comparison, out, ...rest] = process.argv.slice(2);
  assert(
    a && b && comparison && out?.endsWith(".html") && !rest.length,
    "node traces.ts author review comparison TRACES.html",
  );
  const data = assemble(a, b, comparison);
  const html = tracePage(data);
  writeFileSync(out, html, { flag: "wx" });
  console.log(
    data.configs.length,
    "configurations,",
    data.positions,
    "positions on each side,",
    data.unique,
    "distinct inputs,",
    digest(html),
  );
}
