// Read-only verification of a published measurement. All tables use the recorded schedule.
// Recount with independent arithmetic, inspect missingness and preserve simultaneous events.
import { strict as assert } from "node:assert";
import { mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { verifyReport } from "../standard/report.ts";
import { type FileRow, type Findings } from "../standard/analysis.ts";
import type { Reading } from "../standard/scores.ts";
import { type Trace } from "../standard/browser.ts";
import { hashes, loadSet, requirePublishedLibraries, verifyFrozen } from "../standard/plan.ts";
import { lines } from "../standard/run.ts";
import { verifyStatistics } from "./statistics.ts";
import { digest, jsonHash, read, save } from "../standard/input.ts";
const [input, destination, mode, ...rest] = process.argv.slice(2);
assert(
  input && destination && !rest.length && (mode === undefined || mode === "--verify"),
  "node validation/audit.ts REPORT AUDIT_DIRECTORY [--verify]",
);
const dir = resolve(input),
  out = resolve(destination);
const raw = verifyReport(dir);
const { trials, plan, refs } = raw;
assert.equal(plan.purpose, "official");
assert.equal(verifyFrozen(), plan.freeze);
requirePublishedLibraries(plan.libraries);
const selection = loadSet(plan.suite);
assert.equal(jsonHash(selection), plan.selection);
assert.deepEqual(
  plan.samples,
  selection.samples.filter((s) => plan.libraries[s.fmt]),
);
const data = read<Findings["summary"]>(join(dir, "summary.json"));
const rows = lines<FileRow>(join(dir, "files.jsonl"));
const events = lines<{
  time: string;
  event: string;
  tasks?: number;
  freeze?: string;
  inputs?: string;
  index?: number;
}>(join(dir, "events.jsonl"));
assert.equal(events[0].event, "start");
const end = events.at(-1)!;
assert.deepEqual(
  [end.event, end.tasks, end.inputs, end.freeze],
  ["finish", trials.length, plan.inputs, plan.freeze],
);
assert.equal(data.plan, jsonHash(plan));
// A copied ledger cannot become a new run by changing just the plan header.
const firstEvent = Date.parse(events[0].time);
const lastEvent = Date.parse(end.time);
const finished = Date.parse(read<{ finished: string }>(join(dir, "raw.sha256.json")).finished);
assert(Date.parse(plan.started) <= firstEvent && firstEvent < lastEvent && lastEvent <= finished);
const missedSnapshots = new Set(events.filter((e) => e.event === "snapshot-unavailable").map((e) => e.index));
const corners: number[] = [],
  screens: number[] = [];
for (const t of trials) {
  const at = Date.parse(t.time);
  assert(firstEvent <= at && at <= lastEvent, "attempt outside the declared run " + t.index);
  if (t.stage !== "quality" || !["ok", "blank"].includes(t.trace.status)) continue;
  if (missedSnapshots.has(t.index)) {
    assert(t.coverage?.ink === undefined && t.coverage?.viewportInk === undefined);
    continue;
  }
  const { ink, viewportInk } = t.coverage ?? {};
  const limit = t.round === 3 ? 900 * 720 : 1280 * 900;
  assert(ink !== undefined && viewportInk !== undefined);
  assert(Number.isInteger(ink) && Number.isInteger(viewportInk) && ink >= 0 && ink < 800 * 600);
  assert(ink <= viewportInk && viewportInk - ink <= limit - 800 * 600);
  if (t.trace.status === "ok" && !ink) corners.push(t.index);
  if (t.trace.status === "ok" && !viewportInk) screens.push(t.index);
}
assert.deepEqual(data.audit.cornerWithNoContrast, corners);
assert.deepEqual(data.audit.screenWithNoContrast, screens);
for (const event of events) {
  const at = Date.parse(event.time);
  assert(firstEvent <= at && at <= lastEvent, "event outside the declared run");
}
const byId = new Map(plan.samples.map((s) => [s.id, s]));
const id = (x: { round: number; engine: string; id: string }) => [x.id, x.round, x.engine].join("/");
const byKey = new Map(rows.map((r) => [id(r), r]));
assert.equal(byKey.size, rows.length);
const average = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const ordered = xs.slice().sort((a, b) => a - b);
  return (ordered[Math.floor((xs.length - 1) / 2)] + ordered[Math.floor(xs.length / 2)]) / 2;
};
const matches = (a: number | null, b: number | null) => {
  if (a === null || b === null) assert.equal(a, b);
  else assert(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)), "summary disagreement");
};
function classification(t: Pick<Trace, "status" | "reason" | "denied" | "uncaught">) {
  if (t.status === "tool") return "unknown";
  if (t.denied || t.uncaught || t.status === "timeout" || t.status === "crash") return "risk";
  if (t.status === "error" && t.reason === "api-rejected") return "rejected";
  if (t.status === "blank") return "noSignal";
  if (t.status === "ok") return "rendered";
  return "unknown";
}
for (const [status, reason, denied, uncaught, expected] of [
  ["ok", "", 0, 0, "rendered"],
  ["error", "api-rejected", 0, 0, "rejected"],
  ["blank", "no-content-signal", 0, 0, "noSignal"],
  ["error", "api-rejected", 0, 1, "risk"],
  ["blank", "no-content-signal", 0, 1, "risk"],
  ["timeout", "deadline", 1, 0, "risk"],
  ["crash", "page-crash", 0, 0, "risk"],
  ["tool", "observer", 0, 0, "unknown"],
  ["ok", "", 1, 0, "risk"],
] as const)
  assert.equal(classification({ status, reason, denied, uncaught }), expected);
const smaller = (k: string) =>
  k.includes("-ms") || ["pixels20", "pixels40", "pixels60", "perceptual"].includes(k);
const statusCounts: Record<string, number> = {};
const faults: unknown[] = [];
const blankEvents: unknown[] = [];
const warnings: {
  kind: string;
  id: string;
  index: number;
  engine: string;
  round: number;
  values: unknown;
}[] = [];
const simultaneous: unknown[] = [];
const groupedAddresses: unknown[] = [];
const findings: unknown[] = [];
const gaps = new Map<string, number>();
const add = (str: string) => gaps.set(str, (gaps.get(str) ?? 0) + 1);
const abnormal: unknown[] = [];
const corrections: unknown[] = [];
let primaryPoints = 0,
  metricPoints = 0,
  pairedPoints = 0;
let next = 1;
for (const row of rows) {
  assert.equal(row.start, next);
  const batch = trials.slice(row.start - 1, row.end);
  assert(batch.length && batch.every((x) => id(x) === id(row)));
  next = row.end + 1;
  const last = batch.at(-1)!;
  const tool = batch.some((r) => r.trace.status === "tool");
  const success = batch.every((r) => r.trace.status === "ok");
  assert.equal(row.success, success);
  assert.equal(row.points.complete.value, tool ? null : success ? 1 : 0);
  for (const [k, p] of Object.entries(row.points)) {
    metricPoints++;
    if (k === "complete") continue;
    if (k.endsWith("-ms")) {
      const [stage, metric] = k.split("-") as [string, "callback" | "first" | "ready"];
      const part = batch.filter((v) => v.stage === stage);
      const values = part.map((x) => x.trace[metric]);
      assert(part.length);
      if (part.some((x) => x.trace.status === "tool")) assert.equal(p.state, "unmeasurable");
      else if (part.some((x) => x.trace.status !== "ok")) assert.equal(p.state, "incomplete");
      else if (values.includes(null)) assert.equal(p.state, "unmeasurable");
      else {
        const ok = values as number[];
        const mid = median(ok)!;
        assert.equal(p.state, "measured");
        matches(p.value, mid);
        if (ok.length > 1) matches(p.spread ?? null, median(ok.map((n) => Math.abs(n - mid))));
      }
    } else {
      const q = last.q![k];
      assert.equal(p.state, q.state);
      assert.equal(p.value, q.state === "measured" ? q.pass / q.total : null);
      if (q.state !== "measured") assert.equal(p.reason, q.reason);
      if (k === "initialSheet") {
        if (q.state === "measured") {
          assert.equal(q.total, 1);
          assert.equal(last.coverage?.initialMatch, q.pass === 1);
        } else if (q.reason === "tab-not-found") assert.equal(last.coverage?.initialMatch, undefined);
      }
      if (
        row.fmt === "xlsx" &&
        q.state === "measured" &&
        k !== "initialSheet" &&
        q.total - q.pass > q.detail.length
      ) {
        const listed = q.detail.reduce((n, d) => n + d.at.split(",").length, 0);
        assert.equal(listed, q.total - q.pass);
        groupedAddresses.push({
          id: row.id,
          engine: row.engine,
          round: row.round,
          index: row.end,
          key: k,
          misses: q.total - q.pass,
          listed,
          entries: q.detail.length,
        });
      }
    }
    if (p.state !== "measured")
      add([row.fmt, row.group, row.engine, row.round, k, p.state, p.reason].join("/"));
  }
}
assert.equal(next, trials.length + 1);
for (const t of trials) {
  const { trace } = t;
  const k = trace.status;
  statusCounts[k] = (statusCounts[k] ?? 0) + 1;
  const info = {
    index: t.index,
    id: t.id,
    engine: t.engine,
    round: t.round,
    stage: t.stage,
    status: k,
    reason: trace.reason,
  };
  const mark = (kind: string, values: unknown) => warnings.push({ ...info, kind, values });
  const q = t.q;
  if (q && k === "ok") {
    for (const [a, b, event] of [
      ["characters", "adjacent", "full-characters-missing-adjacency"],
      ["characters", "ordered", "full-characters-order-changed"],
      ["pdfTokens", "samePage", "text-not-on-same-page"],
      ["pdfTokens", "line", "text-not-on-same-line"],
      ["overlap", "picture", "overlap-exceeds-joint-picture"],
      ["bitmap", "crop20", "complete-resource-incomplete-crop"],
      ["number", "numberText", "same-value-different-spelling"],
      ["numberWindow", "numberTextWindow", "same-value-different-spelling-window"],
    ] as const) {
      const l: Reading = q[a],
        r: Reading = q[b];
      if (l?.state !== "measured" || r?.state !== "measured") continue;
      if (b === "ordered") {
        assert.equal(l.total, r.total);
        assert(l.pass >= r.pass);
      }
      if (a === "characters" || a === "bitmap") {
        if (l.value !== 1) continue;
      } else assert.equal(l.total, r.total, event);
      if (l.value > r.value) mark(event, { [a]: [l.pass, l.total], [b]: [r.pass, r.total] });
    }
    if (t.coverage?.ink === 0)
      mark(
        t.coverage.viewportInk === 0 ? "signal-without-viewport-contrast" : "contrast-only-outside-corner",
        t.coverage.viewportInk,
      );
    for (const key of ["literalWindow", "displayWindow", "secondDisplay", "display"]) {
      const p = q[key];
      if (p?.state === "unmeasurable") mark("unmeasured-" + key, p.reason);
    }
  }
  if (k === "blank" && t.coverage?.viewportInk) mark("contrast-without-signal", t.coverage.viewportInk);
  if (k === "tool") faults.push(info);
  if (k === "blank" || t.coverage?.ink === 0)
    blankEvents.push({
      ...info,
      callback: trace.callback,
      first: trace.first,
      ink: t.coverage?.ink ?? null,
      viewportInk: t.coverage?.viewportInk ?? null,
    });
  if (trace.uncaught && trace.reason !== "uncaught") simultaneous.push({ ...info, uncaught: trace.uncaught });
  if (byId.get(t.id)!.group === "bad") {
    abnormal.push({
      ...info,
      category: classification(trace),
      denied: trace.denied,
      uncaught: trace.uncaught,
    });
  }
}
const byOrdinal = (x: string, y: string) => (x < y ? -1 : x > y ? 1 : 0);
const order = (a: FileRow, b: FileRow) => byOrdinal(a.id, b.id);
for (const sec of data.sections)
  for (const run of sec.measures) {
    const bucket = rows.filter((r) => r.group === sec.group && r.fmt === sec.fmt && r.round === run.round);
    const byEngine = (name: string) => bucket.filter((x) => x.engine === name).sort(order);
    for (const e of run.engines) {
      const list = byEngine(e.name);
      primaryPoints += list.length;
      assert.equal(e.files, list.length);
      assert.equal(e.success, list.filter((r) => r.success).length);
      const all = list.flatMap((f) => trials.slice(f.start - 1, f.end));
      assert.equal(
        Object.values(e.times).reduce((n, x) => n + x.total, 0),
        all.length,
      );
      if (e.abnormal) {
        const counts = { rendered: 0, rejected: 0, noSignal: 0, risk: 0, unknown: 0 };
        for (const r of all) counts[classification(r.trace)]++;
        assert.equal(
          Object.values(counts).reduce((n, x) => n + x, 0),
          all.length,
        );
        if (
          Object.keys(counts).some(
            (k) => counts[k as keyof typeof counts] !== e.abnormal![k as keyof typeof counts],
          )
        )
          corrections.push({ fmt: sec.fmt, engine: e.name, reported: e.abnormal, allEvents: counts });
      }
      for (const [key, stats] of Object.entries(e.metrics)) {
        const available = list.filter((x) => x.points[key].value !== null);
        const points = list.map((r) => r.points[key]);
        const vs = available.map((x) => x.points[key].value!);
        const med = median(vs);
        matches(stats.mean, average(vs));
        matches(stats.median, med);
        matches(stats.betweenFileMAD, vs.length < 2 ? null : median(vs.map((v) => Math.abs(v - med!))));
        matches(
          stats.withinFileMAD,
          median(points.flatMap((p) => (p.spread === undefined ? [] : [p.spread]))),
        );
        assert.deepEqual(
          [stats.planned, stats.n, stats.na, stats.missing, stats.incomplete],
          [
            list.length,
            vs.length,
            ...["not-applicable", "unmeasurable", "incomplete"].map(
              (state) => points.filter((p) => p.state === state).length,
            ),
          ],
        );
        const worst = available.sort(
          (a, b) => (smaller(key) ? -1 : 1) * (a.points[key].value! - b.points[key].value!) || order(a, b),
        );
        assert.deepEqual(
          stats.worst,
          worst.slice(0, 5).map((x) => ({ id: x.id, value: x.points[key].value })),
        );
      }
      const score = e.metrics[sec.main];
      findings.push({
        fmt: sec.fmt,
        group: sec.group,
        round: run.round,
        engine: e.name,
        files: list.length,
        completed: e.success,
        main: sec.main,
        measured: score.n,
        mean: score.mean,
        na: score.na,
        missing: score.missing,
        incomplete: score.incomplete,
        firstReady: e.metrics["fresh-ready-ms"]?.median ?? null,
        reopenReady: e.metrics["warm-ready-ms"]?.median ?? null,
      });
    }
    for (const p of run.pairs) {
      const left = byEngine(p.a),
        right = byEngine(p.b);
      assert.deepEqual(
        left.map((r) => r.id),
        right.map((r) => r.id),
      );
      for (const metric of p.metrics) {
        const k = metric.key;
        const pairs = left.flatMap((a, i) => {
          const x = a.points[k].value,
            y = right[i].points[k].value;
          return x === null || y === null ? [] : [{ id: a.id, x, y }];
        });
        pairedPoints += pairs.length;
        assert.equal(metric.all, left.length);
        assert.equal(metric.n, pairs.length);
        assert.deepEqual(
          metric.ids,
          pairs.map((a) => a.id),
        );
        const effects = pairs.map((v) => v.x - v.y);
        matches(metric.meanAminusB, average(effects));

        let first = 0,
          same = 0;
        for (const { x, y } of pairs) {
          const tol = k === "complete" ? 0 : k.endsWith("-ms") ? Math.max(32, Math.min(x, y) / 5) : 0.02;
          if (Math.abs(x - y) <= tol + 1e-12) same++;
          else if (x < y === smaller(k)) first++;
        }
        if (k.endsWith("-ms")) {
          let joint = 0,
            similar = 0,
            opposite = 0;
          for (const [i, row] of left.entries()) {
            const t1 = row.points[k].value,
              t2 = right[i].points[k].value;
            const q1 = row.points[sec.main].value,
              q2 = right[i].points[sec.main].value;
            if (t1 === null || t2 === null || q1 === null || q2 === null) continue;
            joint++;
            if (Math.abs(q1 - q2) <= 0.02 + 1e-12) similar++;
            else if (Math.abs(t1 - t2) > Math.max(32, Math.min(t1, t2) / 5) + 1e-12) {
              const higherQuality = smaller(sec.main) ? q1 < q2 : q1 > q2;
              if (higherQuality !== t1 < t2) opposite++;
            }
          }
          assert.deepEqual([metric.joint, metric.similarMain, metric.tradeoff], [joint, similar, opposite]);
        }
        assert.deepEqual(
          [metric.aWins, metric.same, metric.bWins],
          [first, same, pairs.length - first - same],
        );
      }
    }
  }
assert.equal(primaryPoints, rows.length);
assert.equal(faults.length, data.audit.tool.length);
// Track agreement and missing evidence independently of renderer output.
const csvChecks = refs.flatMap(({ id, expected }) => {
  if (!expected.anchors) return [];
  assert.equal(expected.exportType, "csv");
  assert.equal(expected.anchors.length, expected.selectionAnchors?.length);
  return expected.anchors.map((current, i) => {
    const at = expected.csvOrigins![i];
    assert(/^[A-Z]{1,3}[1-9]\d{0,6}$/.test(at));
    const prior = expected.selectionAnchors![i];
    for (const a of [current, prior]) assert(a.equal >= 0 && a.equal <= a.eligible);
    const issue =
      current.eligible === 0
        ? "csv-no-text-anchor"
        : current.eligible !== current.equal
          ? "csv-text-anchor-conflict"
          : null;
    if (issue) {
      for (const t of trials) {
        if (t.id !== id || !t.q || t.trace.status !== "ok") continue;
        const targets =
          i === 0
            ? [
                "display",
                "displayWindow",
                "number",
                "numberWindow",
                "numberText",
                "numberTextWindow",
                "formula",
                "negative",
                "date",
                "percent",
              ]
            : ["secondDisplay"];
        for (const key of targets) {
          const m = t.q[key];
          assert(m.state === "unmeasurable" && (m.reason === issue || m.reason === "reference-conflict"));
        }
      }
    }
    return { id, ordinal: i + 1, origin: at, prior, current, issue };
  });
});
const sameSource = new Map<string, string[]>();
const specialTabs: string[] = [];
for (const r of refs) {
  if (byId.get(r.id)!.fmt === "xlsx") {
    const tabs = r.expected.gridTabs;
    assert(tabs && tabs.length >= 1 && tabs.length <= 2);
    let previous = 0,
      shift = false;
    for (const t of tabs) {
      assert(t.position && Number.isSafeInteger(t.position) && t.position > previous);
      assert.equal(typeof t.edgeSpace, "boolean");
      if (t.position - previous > 1 || t.edgeSpace) shift = true;
      previous = t.position;
    }
    if (shift) specialTabs.push(r.id);
  }
  const key = byId.get(r.id)!.fmt + "/" + r.cross.reference;
  const list = sameSource.get(key) ?? [];
  list.push(r.id);
  sameSource.set(key, list);
}
const unsuccessful = trials.filter((t) => !["ok", "tool"].includes(t.trace.status));
assert.equal(unsuccessful.length, data.audit.failed);
assert.deepEqual([...new Set(unsuccessful.map((v) => v.id))].sort(), data.audit.failedIds);
const failures = new Map<string, number[]>();
for (const t of unsuccessful) {
  const key = [t.fmt, byId.get(t.id)!.group, t.engine, t.id, t.trace.status, t.trace.reason].join("/");
  const group = failures.get(key) ?? [];
  group.push(t.index);
  failures.set(key, group);
}
const { verifiedIntervals, verifiedStability } = verifyStatistics({ files: rows, summary: data });
const audit = {
  verifiedStability,
  failuresByFile: Object.fromEntries([...failures.entries()].sort((a, b) => byOrdinal(a[0], b[0]))),
  csvChecks,
  repeatedSourceFields: [...sameSource.values()].filter((ids) => ids.length > 1),
  freeze: plan.freeze,
  report: digest(readFileSync(join(dir, "sha256.json"))),
  samples: byId.size,
  rows: rows.length,
  statusCounts,
  metricPoints,
  pairedPoints,
  verifiedIntervals,
  referenceConflicts: refs.filter((r) => r.cross.status !== "agree").map((r) => r.id),
  specialTabs: specialTabs.sort(),
  unlabeledOrDifferentSheet: refs.flatMap((r) =>
    r.calibration?.sheet && r.calibration.sheet !== "agree" ? [{ id: r.id, label: r.calibration.sheet }] : [],
  ),
  calibrationMissing: refs.filter((r) => r.calibration?.status === "no-second-reader").map((r) => r.id),
  resumed: events.filter((v) => v.event === "resumed"),
  snapshotsUnavailable: events.filter((v) => v.event === "snapshot-unavailable").map((v) => v.index),
  faults,
  simultaneous,
  corrections,
  abnormal,
  blankEvents,
  warnings: warnings.sort((a, b) => byOrdinal(a.kind, b.kind) || byOrdinal(a.id, b.id) || a.index - b.index),
  groupedAddresses,
  findings,
  nonMeasurements: Object.fromEntries([...gaps.entries()].sort((a, b) => byOrdinal(a[0], b[0]))),
};
if (mode === "--verify") {
  const expected = digest(JSON.stringify(audit, null, 2) + "\n");
  assert.equal(digest(readFileSync(join(out, "audit.json"))), expected, "audit does not match the raw data");
  assert.deepEqual(read(join(out, "sha256.json")), { "audit.json": expected });
} else {
  mkdirSync(out);
  save(join(out, "audit.json"), audit);
  save(join(out, "sha256.json"), hashes(out, ["audit.json"]));
}
console.log(
  "Recount matches",
  metricPoints,
  "file readings,",
  pairedPoints,
  "paired readings,",
  verifiedIntervals,
  "intervals,",
  verifiedStability,
  "sensitivity tests,",
  corrections.length,
  "event corrections,",
  faults.length,
  "tool gaps",
);
assert.equal(corrections.length, 0, "conflicting abnormal classification, inspect corrections");
