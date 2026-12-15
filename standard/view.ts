import { title, type Findings, type Raw } from "./analysis.ts";
import { lower } from "./scores.ts";

function browse() {
  const data = JSON.parse(document.getElementById("data")!.textContent!) as ReturnType<typeof exportView>;
  const get = (id: string) => document.getElementById(id)!;
  const el = (name: string, txt = "", cls = "") => {
    const node = document.createElement(name);
    node.textContent = txt;
    node.className = cls;
    return node;
  };
  const select = (name: string) => get(name) as HTMLSelectElement;
  const pick = select("section"),
    metric = select("metric"),
    round = select("round"),
    filter = get("filter") as HTMLInputElement;
  const display = (k: string, v: number | null | undefined) =>
    v == null ? "—" : k.endsWith("-ms") ? v.toFixed(2) + " ms" : (v * 100).toFixed(2) + "%";
  const words = {
    measured: "已测量",
    unmeasurable: "无法测量",
    "not-applicable": "不适用",
    incomplete: "未完成",
  };
  const chosen = () => data.summary.sections[+pick.value];
  const when = () => chosen().measures[+round.value];
  function details(id: string, engine: string) {
    const r = data.files.find((v) => v.id === id && v.engine === engine && v.round === when().round)!;
    const traces = data.log.slice(r.start - 1, r.end);
    const code = metric.value;
    const modal = get("detail") as HTMLDialogElement;
    get("label").textContent = id + "  /  " + engine;
    get("source").textContent = "SHA-256  " + data.sha[id];
    get("range").textContent = "records.jsonl  第 " + r.start + "–" + r.end + " 行";
    get("explain").textContent = JSON.stringify(
      {
        metric: code,
        summary: r.points[code],
        quality: traces.at(-1)?.q?.[code],
        attempts: traces.map((t) => ({ index: t.index, stage: t.stage, trial: t.trial, trace: t.trace })),
      },
      null,
      2,
    );
    modal.showModal();
  }
  function render() {
    const k = metric.value,
      m = when(),
      group = chosen(),
      info = data.keys[k],
      summary = get("summary"),
      body = get("rows"),
      head = get("head");
    summary.replaceChildren();
    body.replaceChildren();
    head.replaceChildren();
    get("direction").textContent = (info.low ? "↓ 越小越好" : "↑ 越大越好") + " · 各文件等权";
    get("basis").textContent = "本组主读数为 " + data.keys[group.main].text + "。";
    for (const e of m.engines) {
      const v = e.metrics[k];
      const panel = el("article");
      panel.append(
        el("h3", e.name),
        el("strong", display(k, v.mean)),
        el("span", "文件均值 · 有效 " + v.n + " / " + v.planned),
      );
      const rail = el("div", "", "rail");
      const fill = el("div", "", "fill");
      fill.style.width = (100 * v.n) / v.planned + "%";
      rail.append(fill);
      panel.append(rail);
      panel.append(el("small", "全程完成 " + e.success + "/" + e.files + "　未完成 " + v.incomplete));
      panel.append(el("small", "无法测量 " + v.missing + "　不适用 " + v.na));
      if (v.withinFileMAD !== null)
        panel.append(el("small", "文件内典型波动 " + display(k, v.withinFileMAD)));
      const first = v.worst[0];
      if (first) {
        const btn = el("button", "最差 " + first.id + " · " + display(k, first.value) + "  ↗", "link");
        btn.onclick = () => details(first.id, e.name);
        panel.append(btn);
      }
      summary.append(panel);
    }
    const pair = get("pair");
    pair.replaceChildren();
    for (const p of m.pairs) {
      const q = p.metrics.find((x) => x.key === k)!;
      const v = el("div", "", "pairRow");
      v.append(el("b", p.a + " − " + p.b));
      const delta =
        q.meanAminusB === null
          ? ""
          : k.endsWith("-ms")
            ? q.meanAminusB.toFixed(2) + " ms"
            : (q.meanAminusB * 100).toFixed(2) + " 个百分点";
      v.append(el("span", q.n ? delta + "　同文件 " + q.n + " / " + q.all : "没有共同可测文件"));
      const note = group.sensitivity.find((x) => x.a === p.a && x.b === p.b)?.tests.find((x) => x.key === k);
      if (note)
        v.append(
          el(
            "span",
            note.reversal
              ? "条件反转"
              : note.result === "stable"
                ? "组内稳定"
                : note.result === "conditional"
                  ? "随条件变化"
                  : "证据不足",
            note.result === "stable" ? "" : "warn",
          ),
        );
      if (q.joint !== undefined) v.append(el("small", "质量配对 " + q.joint + "　取舍 " + q.tradeoff));
      pair.append(v);
    }
    if (!m.pairs.length) pair.append(el("p", "本组仅运行一家库。"));
    head.append(el("th", "文件"));
    for (const e of m.engines) head.append(el("th", e.name));
    const groupRows = data.files.filter(
      (r) => r.group === group.group && r.fmt === group.fmt && r.round === m.round,
    );
    const ids = [...new Set(groupRows.map((e) => e.id))].sort();
    const index = new Map(groupRows.map((r) => [r.id + "/" + r.engine, r]));
    const search = filter.value.trim().toLowerCase();
    let count = 0;
    for (const id of ids) {
      const entry = el("tr");
      entry.append(el("th", id));
      const names = [id];
      for (const e of m.engines) {
        const file = index.get(id + "/" + e.name)!,
          v = file.points[k];
        const b = el(
          "button",
          v.value === null ? words[v.state] : display(k, v.value),
          file.success ? "value" : "value issue",
        );
        b.title = v.reason ?? "查看第 " + file.start + "–" + file.end + " 行";
        b.onclick = () => details(id, e.name);
        names.push(v.state, words[v.state], v.reason ?? "", file.quality, file.success ? "" : "异常");
        const field = el("td");
        field.append(b);
        entry.append(field);
      }
      if (search && !names.join(" ").toLowerCase().includes(search)) continue;
      body.append(entry);
      count++;
    }
    get("total").textContent = count + " / " + ids.length;
  }
  function setup() {
    const section = chosen();
    metric.replaceChildren();
    round.replaceChildren();
    for (const i of section.measures.keys())
      round.add(new Option(["第 1 轮 · 1280 px", "第 2 轮 · 1280 px", "第 3 轮 · 900 px"][i], String(i)));
    for (const k of Object.keys(when().engines[0].metrics)) metric.add(new Option(data.keys[k].text, k));
    metric.value = section.main;
    filter.value = "";
    render();
  }
  for (const [i, g] of data.summary.sections.entries())
    pick.add(new Option(g.fmt.toUpperCase() + " / " + data.groups[g.group], String(i)));
  pick.onchange = setup;
  round.onchange = metric.onchange = render;
  filter.oninput = render;
  get("close").onclick = () => (get("detail") as HTMLDialogElement).close();
  setup();
}
function exportView(raw: Raw, data: Findings, group: (s: string) => string) {
  const groups = Object.fromEntries(data.summary.sections.map((s) => [s.group, group(s.group)]));
  const keys = Object.fromEntries(
    [...new Set(data.files.flatMap((r) => Object.keys(r.points)))].map((k) => [
      k,
      { text: title(k), low: lower(k) },
    ]),
  );
  return {
    ...data,
    groups,
    keys,
    sha: Object.fromEntries(raw.plan.samples.map((s) => [s.id, s.sha256])),
    log: raw.trials.map((t) => ({ index: t.index, stage: t.stage, trial: t.trial, trace: t.trace, q: t.q })),
  };
}
export function dashboard(raw: Raw, data: Findings, group: (s: string) => string) {
  const payload = JSON.stringify(exportView(raw, data, group)).replaceAll("<", "\\u003c");
  const { audit } = data.summary;
  const head = String.raw`<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Office Docs Benchmark · 逐文件复核</title>
<style>
:root{--paper:#f6f7f4;--ink:#192d35;--muted:#4d6168;--teal:#006656;--light:#e2eee9;--line:#cdd9d7;--risk:#9a4217;--white:#fff;--r:8px;--g:16px;--sm:13px;--md:15px;--lg:24px;--xl:36px;font:var(--md)/1.6 "Segoe UI","Microsoft YaHei",sans-serif;font-variant-numeric:tabular-nums;color:var(--ink);background:var(--paper)}
*{box-sizing:border-box}body,h1,h2,h3,p{margin:0}header{background:var(--ink);color:var(--white)}main,.mast{max-width:1220px;margin:auto;padding:32px}.mast{display:flex;gap:24px;align-items:flex-end;justify-content:space-between}
.kicker{letter-spacing:.12em;font-size:var(--sm);color:#a9dbc9;font-weight:600}.intro{max-width:44em;color:#d7e5e0;margin-top:8px}h1{font-size:var(--xl);font-weight:600;line-height:1.3;margin-top:12px}h2{font-size:var(--lg);font-weight:600}h3{font-size:var(--md)}
.mast aside{min-width:14em;text-align:right;color:#d7e5e0}.mast b{display:block;font-size:var(--lg);color:var(--white)}
nav{display:grid;grid-template-columns:1.2fr 1fr 1.2fr;gap:var(--g);margin-bottom:24px}
label,small,article span,.sub{display:block;font-size:var(--sm);color:var(--muted)}select,input,button{font:inherit;min-height:40px;border:1px solid var(--line);border-radius:var(--r);color:var(--ink);background:var(--white);padding:8px 12px}select,input{width:100%;margin-top:4px;font-size:var(--md)}button,select{cursor:pointer}button{transition:background .14s}button:hover{background:var(--light)}:focus-visible{outline:3px solid #238974;outline-offset:2px}
#summary{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:var(--g);margin:12px 0 var(--g)}
article{background:var(--white);border:1px solid var(--line);border-radius:var(--r);padding:20px}strong{font-size:var(--xl);line-height:1.4;font-weight:550;display:block}.rail{margin:16px 0;height:6px;background:var(--light);border-radius:var(--r);overflow:hidden}.fill{height:100%;background:var(--teal)}
.link,.value{border:0;padding:4px 8px;background:transparent;color:var(--teal);font-weight:600}.link{margin:8px 0 0 -8px}.issue,.warn{color:var(--risk)}.subline,.pairRow{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:center}.pairRow{border-top:1px solid var(--line);padding:12px 0}.pairRow b{font-weight:600}.spacer{margin:32px 0 12px}.spacer label{width:min(100%,300px)}
.table{overflow:auto;border:1px solid var(--line);background:var(--white);border-radius:var(--r);max-height:68vh}table{border-collapse:collapse;width:100%;white-space:nowrap}th,td{text-align:right;border-bottom:1px solid var(--line);padding:8px 16px}th:first-child{text-align:left}thead th{position:sticky;top:0;background:var(--light);padding:12px 16px}tbody th{font-family:Consolas,monospace}tr:hover{background:var(--paper)}
footer{margin:16px 0 32px;font-size:var(--sm);color:var(--muted)}dialog{border:none;background:var(--white);color:var(--ink);border-radius:var(--r);padding:24px;width:min(780px,95vw)}dialog::backdrop{background:#172d35a8}#source{overflow-wrap:anywhere}pre{background:var(--paper);padding:16px;max-height:60vh;overflow:auto;border-radius:var(--r);font-size:var(--sm)}
@media(max-width:1024px){main,.mast{padding:24px}.mast{align-items:flex-start}article{padding:16px}:root{--xl:30px}}
@media(max-width:767px){main,.mast{padding:16px}.mast{display:block}.mast aside{text-align:left;margin-top:16px}nav{grid-template-columns:1fr;gap:8px}.spacer label{width:100%}td,th,thead th{padding:8px}dialog{padding:16px}}
</style><header><div class="mast"><div><div class="kicker">OFFICE DOCS BENCHMARK　/　`;
  const scope =
    raw.plan.purpose === "control"
      ? "已知答案检查"
      : raw.plan.purpose === "pilot"
        ? "探索试跑"
        : raw.plan.privateReference
          ? "本地扩展"
          : "实测记录";
  return (
    head +
    scope +
    '</div><h1>文档渲染复核</h1><p class="intro">按同一批文件核对质量、时间与失败。计时反映技术事件，不能推断阅读体验。</p></div><aside><b>' +
    audit.unique +
    " 份文件</b>" +
    audit.tasks +
    " 个计划位置<br>" +
    audit.failed +
    " 个未完成或异常位置 · " +
    audit.tool.length +
    " 个工具缺口" +
    String.raw`</aside></div></header>
<main><nav><label>文档组<select id="section"></select></label><label>运行条件<select id="round"></select></label><label>读数<select id="metric"></select></label></nav>
<div class="subline sub"><span id="basis"></span><span id="direction"></span></div>
<section id="summary"></section><div id="pair"></div>
<div class="subline spacer"><h2>逐文件记录 <small id="total"></small></h2><label>筛选文件或状态<input id="filter" type="search" placeholder="编号、异常、无法测量…"></label></div>
<div class="table"><table><thead><tr id="head"></tr></thead><tbody id="rows"></tbody></table></div>
<footer>选择任一读数查看原始观测。棕色表示该文件有步骤未完成。进度条表示有效读数覆盖率。完整区间、误差带、重测规则与缺口见 report.md、summary.json 和方案正文。</footer></main>
<dialog id="detail"><div class="subline"><h2 id="label"></h2><button id="close">关闭</button></div><p id="range"></p><small id="source"></small><pre id="explain"></pre></dialog>
<script id="data" type="application/json">` +
    payload +
    "</script><script>(" +
    browse.toString() +
    ")()</script></html>\n"
  );
}
