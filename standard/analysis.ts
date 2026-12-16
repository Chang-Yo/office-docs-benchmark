import { strict as assert } from "node:assert";
import { median, type Format } from "../harness/shared.ts";
import { fast, rounds, schedule, type Plan, type Trial, type ReferenceLog } from "./plan.ts";
import { type Sample, jsonHash, coord } from "./input.ts";
import { keysFor, labels, lower, primary, type State } from "./scores.ts";

const statuses = ["ok", "blank", "error", "timeout", "crash", "tool"];
export const measured = "measured";
export const stages = ["fresh", "warm"] as const;
export const timing = stages.flatMap((stage) =>
  ["callback", "first", "ready"].map((k) => stage + "-" + k + "-ms"),
);
export const title = (key: string) => (key === "complete" ? "全程完成" : (labels[key] ?? key));
export type Point = { state: State; value: number | null; spread?: number; reason?: string };
export type FileRow = {
  id: string;
  engine: string;
  fmt: Format;
  group: string;
  round: number;
  slot: number;
  start: number;
  end: number;
  success: boolean;
  quality: string;
  points: Record<string, Point>;
};
export type Raw = { plan: Plan; trials: Trial[]; refs: ReferenceLog[] };
export const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);
const valid = (x: unknown) => typeof x === "number" && Number.isFinite(x) && x >= 0;
const values = (v: (number | null | undefined)[]) => v.filter((x): x is number => typeof x === "number");
function expectedReason(status: string, reason: string) {
  switch (status) {
    case "ok":
      return reason === "";
    case "blank":
      return reason === "no-content-signal";
    case "error":
      return ["api-rejected", "uncaught", "blocked-timeout", "blocked-crash"].includes(reason);
    case "timeout":
      return reason === "deadline";
    case "crash":
      return reason === "page-crash";
    case "tool":
      return ["warm-session-lost", "setup", "reset", "capture", "grade", "snapshot", "observer"].includes(
        reason,
      );
    default:
      return false;
  }
}
export function validate(raw: Raw) {
  const { plan, trials, refs } = raw;
  const tasks = schedule(plan);
  assert.equal(plan.schema, 2);
  assert.equal(tasks.length, trials.length, "missing or surplus attempts");
  assert.equal(new Set(plan.samples.map((s) => s.id)).size, plan.samples.length);
  assert.equal(new Set(plan.samples.map((s) => s.sha256)).size, plan.samples.length);
  assert.equal(plan.inputs, jsonHash(plan.samples.map((s) => [s.id, s.sha256])), "input index mismatch");
  for (const decl of Object.values(plan.libraries)) {
    assert(decl.length > 0 && new Set(decl.map((d) => d.name)).size === decl.length, "duplicate engine");
  }
  const quick = fast(plan.suite);
  const audit = plan.purpose !== "control" && !quick;
  assert.deepEqual(
    refs.map((r) => r.id),
    audit ? plan.samples.map((s) => s.id) : [],
    "reference coverage",
  );
  for (const r of refs) {
    assert.equal(
      r.cross.status,
      r.cross.independent === r.cross.reference ? "agree" : "conflict",
      "cross reference",
    );
    assert(r.cross.reference && r.cross.independent && r.expected.structure);
  }
  for (const [i, r] of trials.entries()) {
    const expected = tasks[i];
    for (const [k, v] of Object.entries(expected))
      assert.equal(r[k as keyof typeof expected], v, "wrong or duplicate attempt " + i + " " + k);
    const t = r.trace;
    assert(!Number.isNaN(Date.parse(r.time)) && typeof t.visible === "boolean");
    assert(
      statuses.includes(t.status) && expectedReason(t.status, t.reason),
      "incorrect status or reason " + i,
    );
    for (const k of ["units", "denied", "broken", "uncaught"] as const)
      assert(valid(t[k]) && Number.isSafeInteger(t[k]));
    assert(valid(t.wall));
    for (const ms of [t.callback, t.ready, t.first])
      assert(ms === null || (valid(ms) && ms <= t.wall + 50), "invalid time or unit");
    if (t.ready !== null) assert(t.callback !== null && t.ready >= t.callback && t.visible);
    if (t.status === "ok")
      assert(t.callback !== null && t.units > 0 && t.uncaught === 0, "invalid completion");
    if (t.reason === "uncaught") assert(t.uncaught > 0);
    if (t.status === "blank") assert(t.callback !== null && t.units === 0 && t.ready === null);
    if (["api-rejected", "deadline"].includes(t.reason)) assert(t.callback === null);
    if (r.stage !== "quality") {
      assert(!r.q);
      continue;
    }
    assert(r.q, "missing quality");
    assert.deepEqual(Object.keys(r.q).sort(), keysFor(r.fmt).sort(), "metric index");
    for (const [key, v] of Object.entries(r.q)) {
      assert(labels[key]);
      if (t.status === "tool") assert.equal(v.state, "unmeasurable");
      else if (t.status !== "ok") assert.equal(v.state, "incomplete");
      else assert.notEqual(v.state, "incomplete");
      if (v.state === measured) {
        assert(
          Number.isSafeInteger(v.pass) &&
            Number.isSafeInteger(v.total) &&
            v.total > 0 &&
            v.pass >= 0 &&
            v.pass <= v.total,
        );
        assert.equal(v.value, v.pass / v.total, key + " denominator");
        if (r.fmt === "xlsx" && key !== "initialSheet") {
          const misses = v.detail.flatMap((d) => d.at.split(","));
          const which = key.startsWith("second") ? "2!" : "1!";
          assert.equal(misses.length, v.total - v.pass, key + " mismatch count");
          assert.equal(new Set(misses).size, misses.length, key + " repeated mismatch address");
          assert(
            misses.every((address) => address.startsWith(which) && coord(address.slice(2))),
            key + " mismatch address",
          );
        }
        if (v.detail.length && v.detail.every((d) => d.pass !== undefined && d.total !== undefined)) {
          assert.equal(
            v.detail.reduce((s, d) => s + d.pass!, 0),
            v.pass,
          );
          assert.equal(
            v.detail.reduce((s, d) => s + d.total!, 0),
            v.total,
          );
        }
      } else {
        assert(
          ["not-applicable", "unmeasurable", "incomplete"].includes(v.state) && v.reason && v.value === null,
          "missing state reason",
        );
        if (v.state === "incomplete") assert.equal(v.reason, t.status);
      }
    }
  }
}
export const groupName = (s: Sample) =>
  s.group === "projects" ? (s.source === "lo-extra" ? "extra" : "projects") : s.group;
const gap = (state: State, reason: string): Point => ({ state, value: null, reason });
function summarizeFile(records: Trial[], s: Sample): FileRow {
  const start = records[0],
    last = records.at(-1)!;
  const points: Record<string, Point> = {};
  const success = records.every((r) => r.trace.status === "ok");
  points.complete = records.some((r) => r.trace.status === "tool")
    ? gap("unmeasurable", "tool")
    : { state: measured, value: Number(success) };
  if (last.stage === "quality") {
    for (const [k, r] of Object.entries(last.q!)) {
      points[k] = r.state === measured ? { state: measured, value: r.value } : gap(r.state, r.reason);
    }
    for (const stage of stages) {
      const group = records.filter((t) => t.stage === stage);
      for (const time of ["callback", "first", "ready"] as const) {
        const key = stage + "-" + time + "-ms";
        const v = values(group.map((r) => r.trace[time]));
        if (group.some((r) => r.trace.status === "tool")) points[key] = gap("unmeasurable", "tool");
        else if (!group.length) points[key] = gap("not-applicable", "no-timing");
        else if (group.some((r) => r.trace.status !== "ok")) points[key] = gap("incomplete", "failed-trial");
        else if (v.length !== group.length) points[key] = gap("unmeasurable", "no-signal");
        else {
          const med = median(v)!;
          points[key] = {
            state: measured,
            value: med,
            ...(v.length >= 2 ? { spread: median(v.map((x) => Math.abs(x - med)))! } : {}),
          };
        }
      }
    }
  }
  return {
    id: start.id,
    fmt: start.fmt,
    group: groupName(s),
    round: start.round,
    engine: start.engine,
    slot: start.slot,
    start: start.index,
    end: last.index,
    success,
    quality: last.trace.status,
    points,
  };
}
export function byFile({ plan, trials }: Raw): FileRow[] {
  const samples = new Map(plan.samples.map((s) => [s.id, s]));
  const result: FileRow[] = [];
  let slice: Trial[] = [];
  for (const t of trials) {
    slice.push(t);
    if (t.stage === "quality" || t.stage === "open") {
      result.push(summarizeFile(slice, samples.get(t.id)!));
      slice = [];
    }
  }
  assert.equal(slice.length, 0);
  return result;
}
function measureRows(list: FileRow[], key: string) {
  const points = list.map((x) => x.points[key]);
  const ok = list.filter((r) => r.points[key].state === measured);
  const wrong = (state: State) => points.filter((p) => p.state === state).length;
  const sign = lower(key) ? -1 : 1;
  const worst = ok
    .map((r) => ({ id: r.id, value: r.points[key].value! }))
    .sort((a, b) => sign * (a.value - b.value) || (a.id < b.id ? -1 : 1));
  const vals = worst.map((v) => v.value);
  const mad = values(points.map((x) => x.spread)),
    mid = median(vals);
  return {
    n: ok.length,
    planned: list.length,
    na: wrong("not-applicable"),
    missing: wrong("unmeasurable"),
    incomplete: wrong("incomplete"),
    mean: mean(vals),
    median: mid,
    withinFileMAD: median(mad),
    betweenFileMAD: vals.length > 1 ? median(vals.map((v) => Math.abs(v - mid!))) : null,
    worst: worst.slice(0, 5),
  };
}
export function intervals(v: number[]) {
  if (v.length < 2) return null;
  // Each draw resamples a whole paired file difference. No trial, page or rival is a new sample.
  let state = 0x1304b9ef;
  const n = v.length,
    means = [];
  for (let t = 0; t < 2000; t++) {
    let sum = 0;
    for (let i = 0; i < n; i++) {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      sum += v[Math.floor(((state >>> 0) / 4294967296) * n)];
    }
    means.push(sum / n);
  }
  means.sort((a, b) => a - b);
  return [means[49], means[1949]];
}
export const tolerance = (key: string, a: number, b: number, scale = 1) =>
  key === "complete" ? 0 : key.endsWith("-ms") ? Math.max(32, 0.2 * Math.min(a, b)) * scale : 0.02 * scale;
export function difference(key: string, a: number | null, b: number | null, scale = 1) {
  if (a === null || b === null) return "incomparable";
  if (Math.abs(a - b) <= tolerance(key, a, b, scale) + 1e-12) return "unchanged";
  return (b - a) * (lower(key) ? -1 : 1) > 0 ? "improved" : "regressed";
}
type Pair = { a: FileRow; b: FileRow };
function paired(pairs: Pair[], key: string, main: string, scale = 1) {
  const shared = pairs.filter(({ a, b }) => a.points[key].value !== null && b.points[key].value !== null);
  let aWins = 0,
    bWins = 0,
    same = 0,
    tradeoff = 0,
    similarMain = 0,
    joint = 0;
  const v = shared.map(({ a, b }) => {
    const x = a.points[key].value!,
      y = b.points[key].value!;
    const outcome = difference(key, x, y, scale);
    if (outcome === "regressed") aWins++;
    else if (outcome === "improved") bWins++;
    else same++;
    const check = difference(main, a.points[main].value, b.points[main].value, scale);
    if (check !== "incomparable") {
      joint++;
      if (check === "unchanged") similarMain++;
      else if (check !== outcome && outcome !== "unchanged") tradeoff++;
    }
    return x - y;
  });
  const avg = mean(v),
    ci = intervals(v);
  const margin = mean(
    shared.map(({ a, b }) => tolerance(key, a.points[key].value!, b.points[key].value!, scale)),
  );
  const lead =
    avg === null || margin === null
      ? "none"
      : Math.abs(avg) <= margin + 1e-12
        ? "close"
        : avg > 0 !== lower(key)
          ? "A"
          : "B";
  const clear = !!ci && (ci[0] > 0 || ci[1] < 0) && shared.length >= 5 && (lead === "A" || lead === "B");
  return {
    key,
    n: v.length,
    all: pairs.length,
    meanAminusB: avg,
    ci,
    lead,
    clear,
    aWins,
    bWins,
    same,
    ...(key.endsWith("-ms") ? { joint, similarMain, tradeoff } : {}),
    ids: shared.map((pair) => pair.a.id),
  };
}
function stagesOf(rows: Trial[]) {
  const out: Record<
    string,
    {
      total: number;
      ok: number;
      blank: number;
      error: number;
      crash: number;
      timeout: number;
      tool: number;
      blocked: number;
      denied: number;
      callbacks: number;
      inkZero: number;
    }
  > = {};
  for (const r of rows) {
    const v = (out[r.stage] ??= {
      total: 0,
      ok: 0,
      blank: 0,
      error: 0,
      crash: 0,
      timeout: 0,
      tool: 0,
      blocked: 0,
      denied: 0,
      callbacks: 0,
      inkZero: 0,
    });
    v.total++;
    v[r.trace.status]++;
    if (r.trace.reason.startsWith("blocked-")) v.blocked++;
    if (r.trace.denied) v.denied++;
    if (r.trace.callback !== null) v.callbacks++;
    if (r.coverage?.ink === 0) v.inkZero++;
  }
  return out;
}

const align = (a: FileRow[], b: FileRow[]) => {
  const index = new Map(b.map((r) => [r.id, r]));
  return [...a].sort((x, y) => (x.id < y.id ? -1 : 1)).map((row) => ({ a: row, b: index.get(row.id)! }));
};
const allPairs = (names: string[]) => names.flatMap((a, i) => names.slice(i + 1).map((b) => ({ a, b })));
function conditions(roundPairs: Pair[][], key: string, main: string) {
  const keys =
    key === "pixels40"
      ? ["pixels20", "pixels40", "pixels60"]
      : key === "crop20"
        ? ["crop10", "crop20", "crop30"]
        : key === "layout1"
          ? ["layout1", "layout3"]
          : [key];
  const ids = roundPairs[0]
    .map((v) => v.a.id)
    .filter((_, i) =>
      roundPairs.every((r) =>
        keys.every((k) => r[i].a.points[k].value !== null && r[i].b.points[k].value !== null),
      ),
    );
  const keep = new Set(ids);
  const cells = roundPairs.flatMap((all, r) => {
    const same = all.filter(({ a }) => keep.has(a.id));
    return keys.flatMap((k) =>
      (k === key ? [0.5, 1, 1.5] : [1]).map((f) => {
        const p = paired(same, k, main, f);
        return {
          round: r + 1,
          key: k,
          scale: f,
          lead: p.lead,
          delta: p.meanAminusB,
          clear: p.clear,
          ci: p.ci,
        };
      }),
    );
  });
  const signs = new Set(cells.map((x) => x.lead));
  const reversal = signs.has("A") && signs.has("B");
  const result =
    ids.length < 5
      ? "insufficient"
      : reversal || signs.size > 1
        ? "conditional"
        : cells.every((c) => c.clear)
          ? "stable"
          : "insufficient";
  return { key, n: ids.length, result, reversal, cells, ids };
}
export function pairedConditions(
  data: FileRow[],
  runs: number[],
  a: string,
  b: string,
  keys: string[],
  main: string,
) {
  const pairedRows = runs.map((round) =>
    align(
      data.filter((v) => v.round === round && v.engine === a),
      data.filter((v) => v.round === round && v.engine === b),
    ),
  );
  return [...new Set(keys)].map((k) => conditions(pairedRows, k, main));
}
function section(raw: Raw, files: FileRow[], fmt: Format, group: string) {
  const sample = raw.plan.samples.find((x) => x.fmt === fmt && groupName(x) === group)!;
  const quick = fast(raw.plan.suite);
  const main = quick
    ? "complete"
    : primary(fmt, sample.source === "original" || !!raw.plan.privateReference || !!raw.plan.publicReference);
  const names = raw.plan.libraries[fmt]!.map((d) => d.name);
  const keys = quick ? ["complete"] : ["complete", ...timing, ...keysFor(fmt)];
  const data = files.filter((r) => r.fmt === fmt && r.group === group);
  const pairs = allPairs(names);
  const measures = rounds(raw.plan.suite).map((round) => {
    const entries = data.filter((f) => f.round === round);
    const by = (name: string) => entries.filter((x) => x.engine === name);
    return {
      round,
      engines: names.map((name) => {
        const each = by(name);
        const v = each.flatMap((e) => raw.trials.slice(e.start - 1, e.end));
        const times = stagesOf(v);
        const abnormal =
          group === "bad"
            ? {
                rejected: v.filter(
                  (r) => r.trace.reason === "api-rejected" && !r.trace.denied && !r.trace.uncaught,
                ).length,
                rendered: v.filter((r) => r.trace.status === "ok" && !r.trace.denied && !r.trace.uncaught)
                  .length,
                noSignal: v.filter((r) => r.trace.status === "blank" && !r.trace.denied && !r.trace.uncaught)
                  .length,
                risk: v.filter(
                  (r) =>
                    r.trace.status === "timeout" ||
                    r.trace.status === "crash" ||
                    ((r.trace.denied > 0 || r.trace.uncaught > 0) && r.trace.status !== "tool"),
                ).length,
                unknown: v.filter((r) => r.trace.status === "tool").length,
              }
            : undefined;
        if (abnormal)
          assert.equal(
            Object.values(abnormal).reduce((a, b) => a + b, 0),
            v.length,
            "event accounting",
          );
        return {
          name,
          times,
          abnormal,
          files: each.length,
          success: each.filter((e) => e.success).length,
          metrics: Object.fromEntries(keys.map((k) => [k, measureRows(each, k)])),
        };
      }),
      pairs: pairs.map(({ a, b }) => {
        const common = align(by(a), by(b));
        return { a, b, metrics: keys.map((k) => paired(common, k, main)) };
      }),
    };
  });
  const sensitivity = quick
    ? []
    : pairs.map(({ a, b }) => {
        const sensitive = [
          main,
          ...timing,
          ...(fmt === "xlsx"
            ? ["numberWindow", "display", "literal"]
            : ["characters", "adjacent", "ordered", "layout1", "crop20", "picture"]),
        ];
        return {
          a,
          b,
          tests: pairedConditions(
            data,
            measures.map((m) => m.round),
            a,
            b,
            sensitive,
            main,
          ),
        };
      });
  return { fmt, group, main, measures, sensitivity };
}
export function analyze(raw: Raw) {
  validate(raw);
  const files = byFile(raw);
  const buckets = [...new Set(raw.plan.samples.map((s) => s.fmt + "/" + groupName(s)))];
  const sections = buckets.map((b) => {
    const [fmt, group] = b.split("/");
    return section(raw, files, fmt as Format, group);
  });
  const failedAttempts = raw.trials.filter((r) => r.trace.status !== "ok" && r.trace.status !== "tool");
  const audit = {
    tasks: raw.trials.length,
    unique: raw.plan.samples.length,
    states: stagesOf(raw.trials),
    verified: raw.refs.filter((r) => r.cross.status === "agree").length,
    conflicts: raw.refs.filter((r) => r.cross.status !== "agree").map((r) => r.id),
    tool: raw.trials.filter((r) => r.trace.status === "tool").map((r) => r.index),
    failed: failedAttempts.length,
    failedIds: [...new Set(failedAttempts.map((r) => r.id))].sort(),
    callbackWithoutContent: raw.trials.filter((t) => t.trace.status === "blank" && t.trace.callback !== null)
      .length,
    cornerWithNoContrast: raw.trials
      .filter((t) => t.trace.status === "ok" && t.coverage?.ink === 0)
      .map((t) => t.index),
    screenWithNoContrast: raw.trials
      .filter((t) => t.trace.status === "ok" && t.coverage?.viewportInk === 0)
      .map((t) => t.index),
    betweenReaders: raw.refs.flatMap((r) =>
      !r.calibration
        ? []
        : [
            {
              id: r.id,
              status: r.calibration.status,
              proxy: r.calibration.pixels40?.value ?? null,
              sheet: r.calibration.sheet ?? null,
              cells: r.calibration.cells ?? null,
              matches: r.calibration.equal ?? null,
            },
          ],
    ),
  };
  const summary = { plan: jsonHash(raw.plan), audit, sections };
  return { files, summary };
}
export type Findings = ReturnType<typeof analyze>;
export type Delta = {
  id: string;
  fmt: Format;
  round: number;
  engine: string;
  key: string;
  before: number | null;
  after: number | null;
  result: ReturnType<typeof difference>;
  within: boolean | null;
};
const rowId = (r: FileRow) => [r.id, r.round, r.engine].join("/");
export function compare(before: Raw, after: Raw, mode: "reproduce" | "version") {
  validate(before);
  validate(after);
  const x = before.plan,
    y = after.plan;
  assert.equal(x.freeze, y.freeze, "different rules");
  assert.equal(x.suite, y.suite);
  assert.equal(x.selection, y.selection);
  assert.equal(x.inputs, y.inputs, "different inputs");
  assert.deepEqual(x.samples, y.samples);
  assert.equal(x.privateReference, y.privateReference);
  assert.equal(x.publicReference, y.publicReference);
  assert.equal(x.purpose, y.purpose);
  for (const field of [
    "platform",
    "arch",
    "browser",
    "browserKit",
    "node",
    "language",
    "zone",
    "scale",
    "fontWidths",
  ] as const)
    assert.deepEqual(x.host[field], y.host[field], "different environment " + field);
  const check = (p: Plan) =>
    Object.entries(p.libraries).map(([fmt, libs]) => [
      fmt,
      libs.map((e) => (mode === "reproduce" ? e : { ...e, version: "", assets: {} })),
    ]);
  assert.deepEqual(check(x), check(y), "different library settings");
  const rows = byFile(before),
    right = new Map(byFile(after).map((r) => [rowId(r), r]));
  const deltas: Delta[] = [];
  for (const row of rows) {
    const r = right.get(rowId(row))!;
    assert(r);
    for (const [key, point] of Object.entries(row.points)) {
      const other = r.points[key],
        a = point.value,
        b = other.value;
      const result = difference(key, a, b);
      const within = key.endsWith("-ms")
        ? result === "incomparable"
          ? null
          : result === "unchanged"
        : a === b && point.state === other.state && point.reason === other.reason;
      deltas.push({
        id: r.id,
        fmt: r.fmt,
        engine: r.engine,
        round: row.round,
        key,
        before: a,
        after: b,
        result,
        within,
      });
    }
  }
  const changed = before.trials.flatMap((r, i) => {
    const t = after.trials[i];
    const fixed = ["status", "reason", "units", "broken", "denied", "uncaught"] as const;
    const events = fixed.filter((k) => r.trace[k] !== t.trace[k]);
    const measures = Object.keys(r.q ?? {}).filter((k) => jsonHash(r.q![k]) !== jsonHash(t.q![k]));
    return !events.length && !measures.length
      ? []
      : [
          {
            index: r.index,
            id: r.id,
            engine: r.engine,
            round: r.round,
            stage: r.stage,
            before: r.trace.status,
            after: t.trace.status,
            events,
            measures,
          },
        ];
  });
  const readers = before.refs.filter((r, i) => jsonHash(r) !== jsonHash(after.refs[i])).map((r) => r.id);
  const issues = deltas.filter((r) => r.within === false);
  const changedInputs = new Set([...changed.map((c) => c.id), ...readers]);
  const summary = {
    type: mode,
    unique: x.samples.length,
    positions: before.trials.length,
    fileEngineRounds: rows.length,
    changes: changed,
    readers,
    unchangedInputs: x.samples.length - changedInputs.size,
    affectedIds: [...changedInputs].sort(),
    byMeasure: [...new Set(deltas.map((d) => d.key))].map((key) => {
      const all = deltas.filter((v) => v.key === key);
      const n = all.filter((d) => d.within === true).length;
      return {
        key,
        planned: all.length,
        within: n,
        over: all.filter((d) => d.within === false).length,
        missing: all.filter((d) => d.within === null).length,
      };
    }),
    unavailableOrOutsideTime: [
      ...new Set(deltas.filter((v) => v.key.endsWith("-ms") && v.within !== true).map((v) => v.id)),
    ].sort(),
    outsideFiles: [...new Set(issues.map((v) => v.id))].sort(),
    deterministicDifferences: deltas.filter((d) => !d.key.endsWith("-ms") && d.within === false).length,
    timeWithin: deltas.filter((d) => d.key.endsWith("-ms") && d.within === true).length,
    timeOver: deltas.filter((d) => d.key.endsWith("-ms") && d.within === false).length,
    timeUnavailable: deltas.filter((d) => d.key.endsWith("-ms") && d.within === null).length,
    classification: Object.fromEntries(
      ["improved", "regressed", "unchanged", "incomparable"].map((k) => [
        k,
        deltas.filter((d) => d.result === k).length,
      ]),
    ),
  };
  return { summary, deltas };
}

// These are alternate cuts of the very same documents. Never pool them with the main groups.
export function breakdown(raw: Raw, data: Findings) {
  const rows = [];
  for (const section of data.summary.sections) {
    const { group, fmt, main } = section;
    const samples = raw.plan.samples.filter((s) => s.fmt === fmt && groupName(s) === group);
    for (const field of ["language", "band", "source"] as const) {
      const values = [...new Set(samples.map((s) => s[field] ?? "unspecified"))].sort();
      if (values.length < 2) continue;
      for (const value of values) {
        const ids = samples
          .filter((s) => (s[field] ?? "unspecified") === value)
          .map((s) => s.id)
          .sort();
        const kept = new Set(ids);
        for (const run of section.measures) {
          const list = data.files.filter((v) => kept.has(v.id) && v.round === run.round);
          const engine = (name: string) => list.filter((v) => v.engine === name);
          const engines = run.engines.map((e) => {
            const files = engine(e.name);
            assert.equal(files.length, ids.length);
            return {
              name: e.name,
              completed: files.filter((f) => f.success).length,
              metrics: Object.fromEntries(Object.keys(e.metrics).map((k) => [k, measureRows(files, k)])),
            };
          });
          const pairs = run.pairs.map((p) => {
            const shared = align(engine(p.a), engine(p.b));
            const compare = main === "complete" ? ["complete"] : ["complete", main, ...timing];
            return { a: p.a, b: p.b, metrics: compare.map((k) => paired(shared, k, main)) };
          });
          rows.push({ fmt, group, main, field, value, round: run.round, ids, engines, pairs });
        }
      }
    }
  }
  return rows;
}
