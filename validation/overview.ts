// Show only the frozen decisions. The visual report does not score or rank a participant.
import { strict as assert } from "node:assert";
import { title } from "../standard/analysis.ts";
import { lower } from "../standard/scores.ts";
import { groupTitle } from "../standard/report.ts";

type Label = {
  fmt: string;
  group: string;
  a: string;
  b: string;
  key: string;
  n: number;
  repeatN: number;
  first: string;
  second: string;
  firstReversal: boolean;
  secondReversal: boolean;
};
export type Effect = { round: number; delta: number; ci: [number, number] };
export type Decisions = {
  accepted: (Label & { lead: string; ids: string[]; firstEffect: Effect[]; repeatEffect: Effect[] })[];
  withdrawn: (Label & {
    reasons: string[];
    extraIds: string[];
    outside: string[];
    failures: number[];
    refGaps: string[];
    tool: string[];
  })[];
  insufficient: Label[];
};
export type Observations = Decisions & {
  name: string;
  count: number;
  positions: number;
  incomplete: [number, number];
  tools: [number, number];
  fixed: number;
  timing: [number, number, number];
};
const reasons: Record<string, string> = {
  "not-stable-in-both": "仅一次达到组内稳定",
  "different-paired-populations": "两套可配对的文件不同",
  "direction-changed": "条件下的方向或接近程度改变",
  "different-host": "设备配置有变化",
  "repeated-fields": "去掉源字段重复的文件后，稳定方向或共同文件未通过复核",
  "tab-scope": "去掉数据表位置特殊或表名首尾带空白的文件后，稳定方向或共同文件未通过复核",
  "timing-outside-or-unavailable": "时间超差或无法配对",
  "tool-gap": "工具记录缺失",
  reference: "参照存在争议",
  "fixed-observation-changed": "组内固定观测发生变化",
  "auxiliary-coverage-changed": "视口或辅助覆盖发生变化",
};
const areas: Record<string, string> = {
  multi: "双库主组",
  single: "单库主组",
  three: "三方主组",
  more: "历史可取组",
  field: "外部导出组",
  confirm: "未参与修正的验证组",
  robust: "压力与异常",
  landing: "发布页补充",
};
function prepare(runs: Observations[]) {
  const statuses = ["accepted", "withdrawn", "insufficient"] as const;
  const rows = runs.flatMap((v) =>
    statuses.flatMap((status) =>
      v[status].map((item, i) => {
        if ("lead" in item) {
          assert(item.lead === "A" || item.lead === "B");
          assert.equal(item.ids.length, item.n);
          assert.equal(item.n, item.repeatN);
          for (const cells of [item.firstEffect, item.repeatEffect]) {
            assert.deepEqual(
              cells.map((c) => c.round),
              [1, 2, 3],
            );
            for (const e of cells) {
              assert(Number.isFinite(e.delta) && e.ci?.every(Number.isFinite) && e.ci.length === 2);
              assert(e.delta < 0 === (lower(item.key) === (item.lead === "A")));
            }
          }
        }
        if ("reasons" in item)
          assert(item.reasons.length && item.reasons.every((r) => Object.hasOwn(reasons, r)));
        return {
          name: v.name,
          status,
          i,
          item,
          group: groupTitle(item.group),
          metric: title(item.key),
          low: lower(item.key),
        };
      }),
    ),
  );
  const counts = runs.map(({ name, count, positions, incomplete, tools, fixed, timing }) => ({
    name,
    count,
    positions,
    incomplete,
    tools,
    fixed,
    timing,
  }));
  return { rows, counts, reasons, areas };
}
function browse() {
  const data = JSON.parse(document.getElementById("summary-data")!.textContent!) as ReturnType<
    typeof prepare
  >;
  const get = (id: string) => document.getElementById(id)!;
  const node = (tag: string, text = "", cls = "") => {
    const el = document.createElement(tag);
    el.textContent = text;
    el.className = cls;
    return el;
  };
  const format = (n: number) => n.toLocaleString("zh-CN");
  const forRun = (name: string) => data.areas[name] + " · " + name;
  const select = (id: string) => get(id) as HTMLSelectElement;
  const filter = (id: string, values: string[], label = (s: string) => s) => {
    const box = select(id);
    for (const key of new Set(values)) box.add(new Option(label(key), key));
    box.onchange = render;
    return box;
  };
  for (const c of data.counts) {
    const tr = node("tr");
    tr.append(node("th", forRun(c.name)));
    for (const cell of [
      format(c.count),
      format(c.positions),
      c.incomplete.join(" / "),
      c.tools.join(" / "),
      format(c.fixed),
      ...c.timing.map(format),
    ]) {
      tr.append(node("td", cell));
    }
    get("coverage").append(tr);
  }
  const run = filter(
    "run",
    data.rows.map((r) => r.name),
    forRun,
  );
  const fmt = filter(
    "format",
    data.rows.map((r) => r.item.fmt),
    (s) => s.toUpperCase(),
  );
  const participant = filter("participant", data.rows.flatMap((r) => [r.item.a, r.item.b]).sort());
  const metric = filter(
    "metric",
    data.rows.map((r) => r.item.key),
    (s) => data.rows.find((x) => x.item.key === s)!.metric,
  );
  const reversed = get("reversed") as HTMLInputElement;
  reversed.onchange = render;
  const labels = { all: "全部", accepted: "保留", withdrawn: "撤回", insufficient: "证据不足" };
  let status: keyof typeof labels = "all";
  const kinds = Object.keys(labels) as (keyof typeof labels)[];
  const buttonList = kinds.map((k) => {
    const b = node("button", "", k);
    b.onclick = () => {
      status = k;
      render();
    };
    get("states").append(b);
    return b;
  });
  const resets = () => {
    for (const box of [run, fmt, participant, metric]) box.value = "";
    reversed.checked = false;
    status = "all";
    render();
  };
  get("reset").onclick = resets;
  const direction: Record<string, string> = {
    stable: "组内稳定",
    conditional: "随条件变化",
    insufficient: "证据不足",
  };
  const scope = (s: string, reversal: boolean) => (direction[s] ?? s) + (reversal ? "，有方向反转" : "");
  function expand(row: (typeof data.rows)[number], target: HTMLElement) {
    const x = row.item;
    const add = (s: string, cls = "") => target.append(node("p", s, cls));
    add("首测 " + scope(x.first, x.firstReversal) + "　/　复测 " + scope(x.second, x.secondReversal));
    if ("lead" in x) {
      const text = (v: number) =>
        x.key.endsWith("-ms") ? v.toFixed(2) + " ms" : (100 * v).toFixed(2) + " 个百分点";
      const line = (e: Effect) => text(e.delta) + "　[" + text(e.ci[0]) + "，" + text(e.ci[1]) + "]";
      add("每轮均为 " + x.a + " 减 " + x.b + "，方括号内为同批文件配对差的 95% 区间。");
      for (const [i, e] of x.firstEffect.entries()) {
        const block = node("div", "", "effect");
        block.append(
          node("b", "第 " + e.round + " 轮"),
          node("span", "首测 " + line(e)),
          node("span", "复测 " + line(x.repeatEffect[i])),
        );
        target.append(block);
      }
      add("共同文件 " + x.ids.join("、"), "ids");
    } else if ("reasons" in x) {
      add("撤回依据　" + x.reasons.map((r) => data.reasons[r]).join("、"), "alert");
      if (x.failures.length) add("固定观测有差异的行号 " + x.failures.join("、"), "ids");
      if (x.extraIds.length) add("辅助观测变化 " + x.extraIds.join("、"), "ids");
      if (x.outside.length) add("计时超差或缺失 " + x.outside.join("、"), "ids");
      if (x.refGaps.length) add("参照争议 " + x.refGaps.join("、"), "ids");
      if (x.tool.length) add("工具异常 " + x.tool.join("、"), "ids");
    } else {
      add("两次均未达到组内稳定条件。应核对共同可测文件数、反转、误差带和配对区间，不能由此判断两家相同。");
    }
    add(
      "对照记录　decision-" + row.name + "/decision.json　" + row.status + "[" + row.i + "]　·　" + x.key,
      "source",
    );
  }
  function render() {
    const pool = data.rows.filter(
      ({ name, item: x }) =>
        (!run.value || run.value === name) &&
        (!fmt.value || fmt.value === x.fmt) &&
        (!participant.value || [x.a, x.b].includes(participant.value)) &&
        (!metric.value || metric.value === x.key) &&
        (!reversed.checked || x.firstReversal || x.secondReversal),
    );
    const choose = (k: typeof status) => (k === "all" ? pool : pool.filter((r) => r.status === k));
    kinds.forEach((k, i) => {
      buttonList[i].textContent = labels[k] + "  " + format(choose(k).length);
      buttonList[i].setAttribute("aria-pressed", String(k === status));
    });
    const items = choose(status);
    get("seen").textContent = "显示 " + format(items.length) + " / " + format(data.rows.length) + " 项";
    const frag = document.createDocumentFragment();
    for (const row of items) {
      const x = row.item;
      const entry = document.createElement("details");
      const head = node("summary");
      const text = (first: string, second: string, cls = "") => {
        const span = node("span", first, cls);
        span.append(node("small", second));
        head.append(span);
      };
      text(
        labels[row.status],
        x.firstReversal || x.secondReversal ? row.name + " · 有反转" : row.name,
        row.status,
      );
      text(x.fmt.toUpperCase() + " · " + row.group, row.metric + " " + (row.low ? "↓" : "↑"));
      text(x.a + " / " + x.b, "共同可测 " + x.n + " / " + x.repeatN);
      if ("lead" in x) text(x.lead === "A" ? x.a : x.b, "两次方向一致");
      else if ("reasons" in x)
        text(
          data.reasons[x.reasons[0]],
          x.reasons.length > 1 ? "共 " + x.reasons.length + " 项原因" : "不保留方向",
        );
      else text("不判优势", "均未达到稳定条件");
      const content = node("div", "", "more");
      entry.append(head, content);
      entry.ontoggle = () => {
        if (entry.open && !content.childElementCount) expand(row, content);
      };
      frag.append(entry);
    }
    if (!items.length) frag.append(node("p", "当前条件下没有对应项目，可以清除筛选。", "empty"));
    get("list").replaceChildren(frag);
  }
  render();
}
export function overview(
  runs: Observations[],
  totals: {
    positions: number;
    distinct: number;
    retained: number;
    withdrawn: number;
    insufficient: number;
    supplementary: string;
  },
) {
  const data = prepare(runs);
  for (const [status, n] of [
    ["accepted", totals.retained],
    ["withdrawn", totals.withdrawn],
    ["insufficient", totals.insufficient],
  ] as const) {
    assert.equal(data.rows.filter((r) => r.status === status).length, n);
  }
  assert.equal(
    runs.reduce((sum, r) => sum + r.positions, 0),
    totals.positions,
  );
  const number = (n: number) => {
    assert(Number.isSafeInteger(n) && n >= 0);
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  };
  const payload = JSON.stringify(data).replaceAll("<", "\\u003c");
  const missing = totals.supplementary === "unverified";
  return `<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Office Docs Benchmark · 两次测量的交叉复核</title>
<style>
:root{--ink:#162e36;--paper:#f7f8f5;--muted:#4b6169;--line:#c7d6d3;--light:#e2eee9;--accent:#006656;--danger:#9a4217;--white:#fff;font:15px/1.65 "Segoe UI","Microsoft YaHei",sans-serif;font-variant-numeric:tabular-nums;color:var(--ink);background:var(--paper)}
*{box-sizing:border-box}body,p,h1,h2,h3{margin:0}header{background:var(--ink);color:white}header>div,main{max-width:1220px;margin:auto;padding:32px}header>div,.line,.actions,#states,.tools{display:flex;gap:16px;flex-wrap:wrap;align-items:center;justify-content:space-between}
.brand{font-weight:600;letter-spacing:.13em;color:#b4dece;font-size:13px}h1{margin:12px 0 6px;font-size:clamp(25px,3vw,35px);font-weight:600;line-height:1.3}header p{max-width:42em;color:#d6e7df;text-wrap:pretty}header a{display:inline-block;margin-top:12px;color:#b4dece;text-underline-offset:4px;font-size:14px}#decisions{scroll-margin-top:16px}.figures{display:flex;gap:32px}.figures span{font-size:14px;color:#d6e7df}.figures b{display:block;font-size:28px;font-weight:550;color:white}h2{font-size:23px;font-weight:600}
.note{margin:14px 0;color:var(--muted)}.alert,.withdrawn,.withdrawn small{color:var(--danger)}.accepted,.accepted small{color:var(--accent)}.insufficient{color:var(--muted)}
.scroll-hint{display:none}@media(max-width:940px){.scroll-hint{display:block;margin-bottom:4px}}.table{overflow:auto;border-radius:7px;border:1px solid var(--line);background:white}table{width:100%;font-size:14px;border-collapse:collapse;white-space:nowrap}th,td{padding:8px 13px;text-align:right}th{font-weight:600}thead th{background:var(--light)}tbody tr+tr{border-top:1px solid #e3ebe7}tr :first-child{position:sticky;left:0;text-align:left}tbody th{background:white;box-shadow:1px 0 var(--line)}.sub{margin:9px 0 27px;color:var(--muted);font-size:13px}
nav{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px}label,small{display:block;font-size:13px;color:var(--muted)}select,button{background:#fff;border:1px solid var(--line);border-radius:6px;font:inherit;color:var(--ink);cursor:pointer;padding:7px 12px;min-height:42px}select{width:100%;font-size:15px;margin-top:4px}input{accent-color:var(--accent)}
.actions{margin:16px 0 10px}.tools{gap:8px}#states{gap:6px;justify-content:flex-start}#states button{font-weight:600;white-space:nowrap}#states button[aria-pressed=true]{color:white;background:var(--ink);border-color:var(--ink)}#reset{background:none;border:0;color:var(--accent)}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px}summary:hover,button:hover{background:var(--light)}
#list{overflow:hidden;border:1px solid var(--line);border-radius:7px;background:white}details+details{border-top:1px solid var(--line)}summary{display:grid;grid-template-columns:.63fr 1.58fr 1.55fr 1.5fr 12px;gap:14px;align-items:center;padding:14px 18px;list-style:none;cursor:pointer;font-weight:600;overflow-wrap:anywhere}
summary::-webkit-details-marker{display:none}summary small{font-weight:400}summary:after{content:"+";font:22px/1 Arial;color:var(--accent)}details[open] summary:after{content:"−"}details[open] summary{background:var(--light)}.more,.empty{padding:18px;overflow-wrap:anywhere}.more p+p,.ids,.effect{margin-top:7px}.effect{display:grid;grid-template-columns:6em 1fr 1fr;gap:8px}.source{font:13px/1.6 Consolas,monospace;color:var(--muted)}footer{margin:20px 0;font-size:13px;color:var(--muted)}
@media(max-width:840px){header>div,main{padding:22px}nav{grid-template-columns:1fr 1fr}.effect{grid-template-columns:1fr;gap:2px}summary{grid-template-columns:1fr 1.1fr 12px;font-size:14px}summary:after{grid-column:3;grid-row:1/3}summary span:nth-child(3){grid-column:1}summary span:nth-child(4){grid-column:2}}
@media(max-width:510px){header>div,main{padding:16px}.figures{gap:26px}.figures b{font-size:24px}nav{gap:8px}nav label{min-width:0}select{padding:6px 4px;font-size:14px}#states{display:grid;grid-template-columns:1fr 1fr;width:100%}summary{padding:12px;gap:11px}.tools{width:100%;justify-content:space-between}.line{gap:4px}.more{padding:12px}tbody th,thead th:first-child{white-space:normal;min-width:110px;max-width:112px}}
</style>
<header><div><div><div class="brand">OFFICE DOCS BENCHMARK　/　1.1.1</div><h1>两次测量的交叉复核</h1>
<p>每一项只比较相同条件下两家库的同一项读数。一份文档可以参与多项比较。<br>复核仅限本次环境，计时记录程序事件。</p>
<a href="#decisions">保留 ${number(totals.retained)} 项　撤回 ${number(totals.withdrawn)} 项　证据不足 ${number(totals.insufficient)} 项 ↓</a></div>
<div class="figures"><span><b>${number(totals.distinct)}</b>不同文件</span><span><b>${number(totals.positions)}</b>每次计划位置</span></div></div></header>
<main>
${missing ? '<p class="alert">发布页补充组没有完成独立重测，已撤回整组结论。</p>' : ""}
<h2>任务完成与分歧</h2>
<p class="note">斜线前后依次为首测和复测。未完成包括同页阻断与异常样本的普通拒绝。工具错误单列。</p>
<small class="scroll-hint">左右滑动表格查看计时与固定观测的分歧。</small>
<div class="table" tabindex="0"><table><thead><tr><th>配置</th><th>文件</th><th>每次计划</th><th>未完成</th><th>工具错误</th><th>固定观测变化</th><th>计时带内</th><th>计时超差</th><th>计时缺失</th></tr></thead><tbody id="coverage"></tbody></table></div>
<p class="sub">同一文件、库、轮次的时间中位数允许相差 32 毫秒或较小值的 20%，取较大者。压力与异常组只检查打开任务。主组的三种配置使用同一批文件。</p>
<div class="line"><h2 id="decisions">哪些方向可以保留</h2><small id="seen" aria-live="polite"></small></div>
<p class="note">方向仅在两次都稳定、共同样本和方向一致，并通过对应复核时保留。请展开各项查看依据。共同可测列为首测和复测的文件数，↑ 越大越好，↓ 越小越好。</p>
<nav><label>比较范围<select id="run"><option value="">全部多轮比较</option></select></label><label>格式<select id="format"><option value="">全部格式</option></select></label><label>参与库<select id="participant"><option value="">全部参与库</option></select></label><label>读数<select id="metric"><option value="">全部读数</option></select></label></nav>
<div class="actions"><div id="states"></div><div class="tools"><label><input type="checkbox" id="reversed"> 只看有反转的项</label><button id="reset">清除筛选</button></div></div>
<section id="list"></section>
<footer>单库及单轮任务没有配对稳定方向。反转表示某次测量在不同条件下出现相反方向。组内差异不能累加成总分。逐次记录、参照和覆盖范围见相同版本的证据包与 findings.md。</footer>
</main>
<script id="summary-data" type="application/json">${payload}</script><script>(${browse.toString()})()</script></html>\n`;
}
