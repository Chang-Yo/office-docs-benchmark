import { strict as assert } from "node:assert";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { loadRaw, planFiles } from "./run.ts";
import { analyze, compare, title, breakdown, type Findings, type Raw } from "./analysis.ts";
import { hashes, profiles, verifyFrozen, loadSet, requirePublishedLibraries, type Plan } from "./plan.ts";
import { digest, read, save, jsonHash } from "./input.ts";
import { lower } from "./scores.ts";
import { dashboard } from "./view.ts";
import { officialBrowser, kitHash } from "./browser.ts";

export const formatted = (key: string, v: number | null, asDelta = false) =>
  v === null
    ? "—"
    : key.endsWith("-ms")
      ? v.toFixed(2) + " ms"
      : (v * 100).toFixed(2) + (asDelta ? " pp" : "%");
export const emptyPair = "没有共同可测文件";
const groupNames: Record<string, string> = {
  fixture: "自制专项",
  challenge: "自制验证",
  stress: "长文件",
  revisit: "重访",
  holdout: "新留出",
  field: "独立 Office 导出验证",
  confirm: "未参与修正的独立验证",
  archive: "历史样本",
  landing: "发布页重取",
  projects: "原项目测试文件",
  extra: "补充项目测试文件",
  bad: "异常输入",
  generated: "组合压力",
};
export const groupTitle = (g: string) => groupNames[g] ?? g;
export function markdown(raw: Raw, data: Findings) {
  const { plan } = raw,
    { audit, sections } = data.summary;
  const list = [
    "# Office Docs Benchmark",
    "",
    "方案 " + plan.purpose + " · " + plan.suite + " · " + plan.started + "  ",
    "工具指纹 " + plan.freeze + "  ",
    "实测环境 " +
      [
        plan.host.platform,
        plan.host.release,
        plan.host.arch,
        plan.host.cpu,
        plan.host.memoryGiB + " GiB",
        "Chrome " + plan.host.browser,
        plan.host.node,
      ].join(" / "),
    "",
    audit.unique +
      " 份文件，共 " +
      audit.tasks +
      " 个计划位置，含 " +
      audit.failed +
      " 个未完成或异常处理位置，涉及 " +
      audit.failedIds.length +
      " 份不同输入。另有 " +
      audit.tool.length +
      " 个工具缺口。收到回调但最终无内容信号的有 " +
      audit.callbackWithoutContent +
      " 次。记录里的 warm 阻断项没有再次调用库。",
    "",
    "共 " +
      audit.verified +
      " 份通过源数据双重解析，冲突 " +
      audit.conflicts.length +
      " 份。独立读数见 references.jsonl。自制样例与真实文件分表，跨组不合计名次。",
    plan.privateReference
      ? "本地专用。含未对外分发的 Office 参照。"
      : plan.publicReference
        ? "独立下载的 Office 导出。Word 和 PowerPoint 以 PDF 为参照，Excel 的显示项只核对 CSV 导出的文字，样式与合并信息缺失。"
        : "此报告的来源和适用范围见 plan.json。",
    "单元格差异前 12 个地址逐项列出，后续按缺失或不同分组，以逗号分隔。来源与辅助参照的区别见 references.jsonl，not-labelled 表示辅助参照缺表名。",
    "",
    "每个文件等权。↓ 越小越好，↑ 越大越好。时间取文件内中位数，计时结束点不同，不能互换。波动为绝对离差的中位数，组内先按文件计算再取中位数。每项列出最多五个最差文件。单项排名只在有效读数中生成。",
    "",
    "标为「诊断」的行只列数值高低。初始标签同名率描述打开的位置。工作簿保存的活动标签可能另有指定。异常输入的拒绝也可能符合预期。这两项均按低值在前排列，A 优和 B 优只表示相应读数较高。",
    "",
    "对比中差值等于 A 减 B，pp 表示百分点。区间按文件配对重抽 2,000 次，只描述本组样本。速度行的联合数、近似数、取舍数分别表示还有主质量读数、主质量差在预设带内、速度与主质量方向冲突的文件数。只有完整的逐文件记录才能定位具体条件。",
    "",
    "在 report.html 切换分组和指标。语言、长度和来源的诊断分表见 strata.md 和 strata.jsonl。files.jsonl 的 start 与 end 对应 records.jsonl 中从 1 开始的行号。用 explain 命令打印任意文件的输入指纹、轮次、观察与差异。",
    "",
  ];
  for (const sec of sections) {
    list.push(
      "## " + sec.fmt.toUpperCase() + " · " + groupTitle(sec.group),
      "",
      "联合比较取 " + title(sec.main) + "。",
    );
    if (sec.group === "bad")
      list.push("该组普通拒绝可以合理。完成只指观察到输出，不用于判定异常处理优劣，无法据此作安全认证。");
    for (const { round, engines, pairs } of sec.measures) {
      const p = profiles[round - 1];
      list.push("", "### 第 " + round + " 轮 · " + p.width + " × " + p.height, "");
      for (const e of engines) {
        list.push(
          "#### " + e.name + " · 全程完成 " + e.success + " / " + e.files,
          "",
          "|阶段|计划|完成|空白|错误含阻断|阻断|超时|崩溃|工具缺口|有回调|拦截事件涉及次数|",
          "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
        );
        for (const [k, v] of Object.entries(e.times))
          list.push(
            "|" +
              [
                k,
                v.total,
                v.ok,
                v.blank,
                v.error,
                v.blocked,
                v.timeout,
                v.crash,
                v.tool,
                v.callbacks,
                v.denied,
              ].join("|") +
              "|",
          );
        if (e.abnormal) {
          const v = e.abnormal;
          list.push(
            "",
            "拒绝 " +
              v.rejected +
              "，有输出 " +
              v.rendered +
              "，无内容 " +
              v.noSignal +
              "，异常 " +
              v.risk +
              "，观察不足 " +
              v.unknown +
              "。",
          );
        }
        list.push(
          "",
          "|指标|均值|中位数|有效/总数|不适用|无法测量|未完成|同文件波动|文件间离差|最差在前|",
          "|---|---:|---:|---:|---:|---:|---:|---:|---:|---|",
        );
        for (const [k, v] of Object.entries(e.metrics)) {
          list.push(
            "|" +
              [
                title(k) + (k === "initialSheet" || sec.group === "bad" ? " 诊断" : lower(k) ? " ↓" : " ↑"),
                formatted(k, v.mean),
                formatted(k, v.median),
                v.n + "/" + v.planned,
                v.na,
                v.missing,
                v.incomplete,
                formatted(k, v.withinFileMAD),
                formatted(k, v.betweenFileMAD, true),
                v.worst.map((w) => w.id + " " + formatted(k, w.value)).join(" · ") || "—",
              ].join("|") +
              "|",
          );
        }
        list.push("");
      }
      for (const pair of pairs) {
        list.push(
          "#### A " + pair.a + " / B " + pair.b,
          "",
          "|指标|共同/计划|A−B|95% 区间|A 优 / 近似 / B 优|联合 / 近似 / 取舍|",
          "|---|---:|---:|---:|---:|---:|",
        );
        for (const v of pair.metrics) {
          const k = v.key;
          list.push(
            "|" +
              [
                title(k) + (k === "initialSheet" || sec.group === "bad" ? " 诊断" : lower(k) ? " ↓" : " ↑"),
                v.n + "/" + v.all,
                !v.n ? emptyPair : formatted(k, v.meanAminusB, true),
                v.ci ? v.ci.map((x) => formatted(k, x, true)).join(" … ") : "—",
                v.n ? [v.aWins, v.same, v.bWins].join(" / ") : "—",
                v.joint === undefined ? "—" : [v.joint, v.similarMain, v.tradeoff].join(" / "),
              ].join("|") +
              "|",
          );
        }
        list.push("");
      }
    }
    for (const sensitivity of sec.sensitivity) {
      list.push(
        "### 条件复核 · A " + sensitivity.a + " / B " + sensitivity.b,
        "",
        "同一文件需在所有轮次和所列容差下共同可测。A、B 表示方向，close 表示在约定误差带内，none 表示无共同文件。顺序、视口和阈值在 summary.json 中逐项记录。",
        "",
        "|指标|全轮共同|判定|反转|每轮基准方向|",
        "|---|---:|---|---|---|",
      );
      for (const v of sensitivity.tests) {
        list.push(
          "|" +
            [
              title(v.key),
              v.n,
              { stable: "组内稳定", conditional: "随条件改变", insufficient: "证据不足" }[v.result],
              v.reversal ? "是" : "—",
              v.cells
                .filter((c) => c.key === v.key && c.scale === 1)
                .map((c) => "R" + c.round + " " + c.lead)
                .join(" / "),
            ].join("|") +
            "|",
        );
      }
      list.push("");
    }
  }
  return list.join("\n") + "\n";
}
function detailsMarkdown(rows: ReturnType<typeof breakdown>) {
  const text = [
    "# 语言、长度与来源",
    "",
    "各行是原组在一个条件下的子集。同一份文件可以出现在不同分表。只作诊断，不增加文档总数，不据此另作稳定性声明。时间列为逐文件中位数的中位数，主质量按文件等权平均。每项的覆盖、失败、波动、各指标分母和主指标配对见 strata.jsonl。空格以破折号标记。",
    "",
  ];
  if (!rows.length) text.push("本次各组内没有可进一步划分的标签。");
  else {
    text.push(
      "|格式与组|条件|轮|库|完成 / 总数|主指标|有效 / 总数|主指标均值|首次就绪|再次就绪|",
      "|---|---|---:|---|---:|---|---:|---:|---:|---:|",
    );
    for (const x of rows)
      for (const e of x.engines) {
        const q = e.metrics[x.main];
        const time = (k: string) => formatted(k, e.metrics[k]?.median ?? null);
        text.push(
          "|" +
            [
              x.fmt + " · " + groupTitle(x.group),
              x.field + " = " + x.value,
              x.round,
              e.name,
              e.completed + " / " + x.ids.length,
              title(x.main),
              q.n + " / " + q.planned,
              formatted(x.main, q.mean),
              time("fresh-ready-ms"),
              time("warm-ready-ms"),
            ].join("|") +
            "|",
        );
      }
  }
  return text.join("\n") + "\n";
}
function products(raw: Raw) {
  const data = analyze(raw);
  const rows = breakdown(raw, data);
  return {
    "strata.md": detailsMarkdown(rows),
    "strata.jsonl": rows.map((row) => JSON.stringify(row) + "\n").join(""),
    "summary.json": JSON.stringify(data.summary, null, 2) + "\n",
    "files.jsonl": data.files.map((f) => JSON.stringify(f)).join("\n") + "\n",
    "report.md": markdown(raw, data),
    "report.html": dashboard(raw, data, groupTitle),
  };
}
function verifyPlan(p: Plan) {
  if (p.purpose !== "official") return;
  assert.equal(p.freeze, verifyFrozen(), "not the published tool");
  assert.equal(p.host.browserKit, kitHash);
  assert.equal(p.host.browser, officialBrowser);
  requirePublishedLibraries(p.libraries);
  const selection = loadSet(p.suite);
  assert.equal(p.selection, jsonHash(selection));
  assert.deepEqual(
    p.samples,
    selection.samples.filter((s) => !!p.libraries[s.fmt]),
  );
  if (p.suite === "field" || p.suite === "confirm") {
    assert.equal(
      p.publicReference,
      jsonHash(p.samples.map((s) => [s.id, s.officeExport!.sha256, s.officeExport!.products])),
    );
  } else assert(!p.publicReference);
  if (p.privateReference) assert.equal(p.suite, "archive");
}
export function publishReport(dir: string) {
  const raw = loadRaw(dir);
  verifyPlan(raw.plan);
  const files = products(raw);
  for (const [name, body] of Object.entries(files)) writeFileSync(join(dir, name), body, { flag: "wx" });
  save(join(dir, "sha256.json"), hashes(dir, [...planFiles, "raw.sha256.json", ...Object.keys(files)]));
  return raw;
}
export function verifyReport(dir: string) {
  const raw = loadRaw(dir);
  verifyPlan(raw.plan);
  const expected = products(raw);
  const receipts = read<Record<string, string>>(join(dir, "sha256.json"));
  assert.deepEqual(
    receipts,
    hashes(dir, [...planFiles, "raw.sha256.json", ...Object.keys(expected)]),
    "output changed",
  );
  for (const [name, content] of Object.entries(expected))
    assert.equal(
      digest(readFileSync(join(dir, name))),
      digest(content),
      name + " disagrees with the original trials",
    );
  return raw;
}
export function explain(raw: Raw, id: string, metric?: string) {
  const sample = raw.plan.samples.find((s) => s.id === id);
  assert(sample, "sample not in this run");
  const rows = raw.trials.filter((r) => r.id === id);
  const data = analyze(raw);
  const cases = data.files.filter((r) => r.id === id);
  if (metric) assert(Object.hasOwn(cases[0].points, metric), "metric outside format");
  return {
    sample,
    versions: raw.plan.libraries[sample.fmt]?.map((d) => ({
      name: d.name,
      version: d.version,
      mode: d.mode,
    })),
    reference: raw.refs.find((r) => r.id === id),
    results: cases.map((r) => ({ ...r, points: metric ? r.points[metric] : r.points })),
    attempts: rows.map((r) => (metric ? { ...r, q: r.q?.[metric] } : r)),
  };
}
export function comparison(before: string, after: string, mode: "reproduce" | "version", out: string) {
  const a = verifyReport(before),
    b = verifyReport(after);
  const delta = compare(a, b, mode);
  mkdirSync(out);
  save(join(out, "summary.json"), delta.summary);
  writeFileSync(join(out, "comparison.jsonl"), delta.deltas.map((r) => JSON.stringify(r)).join("\n") + "\n", {
    flag: "wx",
  });
  const parts = [
    "# " + mode,
    "",
    "文件以编号和轮次配对。改善与恶化仅表示该项读数变化方向。初始标签同名率与异常输入完成率的增减都不代表优劣。计时差仍受运行环境影响。不可比项保留，未按持平处理。",
    "",
    delta.summary.unique +
      " 份文件 / " +
      delta.summary.positions +
      " 个位置。确定性差异涉及 " +
      delta.summary.affectedIds.length +
      " 份文件，逐位置差异 " +
      delta.summary.changes.length +
      " 个，参照变化 " +
      delta.summary.readers.length +
      " 份。",
    "",
    "时间在容差内 " +
      delta.summary.timeWithin +
      "，超差 " +
      delta.summary.timeOver +
      "，无配对时间 " +
      delta.summary.timeUnavailable +
      "。排除时间缺测和超差前不可声称跨运行稳定。",
    "",
    "|指标|计划|相符或带内|超出|时间缺口|",
    "|---|---:|---:|---:|---:|",
    ...delta.summary.byMeasure.map(
      (m) => "|" + [title(m.key), m.planned, m.within, m.over, m.missing].join("|") + "|",
    ),
    "",
    "|文件|库|轮|指标|原值|新值|方向|容差内|",
    "|---|---|---:|---|---:|---:|---|---|",
  ];
  for (const r of delta.deltas)
    parts.push(
      "|" +
        [
          r.id,
          r.engine,
          r.round,
          title(r.key),
          formatted(r.key, r.before),
          formatted(r.key, r.after),
          r.result,
          r.within === null ? "—" : r.within ? "是" : "否",
        ].join("|") +
        "|",
    );
  writeFileSync(join(out, "comparison.md"), parts.join("\n") + "\n", { flag: "wx" });
  save(join(out, "sha256.json"), hashes(out, ["summary.json", "comparison.jsonl", "comparison.md"]));
  return delta.summary;
}
