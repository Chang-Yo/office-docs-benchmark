// Build the public comparison from two fresh measurements. Input directories remain immutable.
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { root, read, digest, save, jsonHash } from "../standard/input.ts";
import type { Declaration } from "../standard/browser.ts";
import { gridSet } from "./grid.ts";
import { hashes, verifyFrozen, loadSet, requirePublishedLibraries, type Plan } from "../standard/plan.ts";
import { lines } from "../standard/run.ts";
import type { sourceSensitivity } from "./reconcile.ts";
import { groupName, title, type Findings } from "../standard/analysis.ts";
import { formatted, groupTitle, verifyReport } from "../standard/report.ts";
import { overview, type Decisions, type Effect, type Observations } from "./overview.ts";

const [author, review, out] = process.argv.slice(2, 5).map((s) => resolve(s));
const primaryOnly = process.argv[5] === "--missing-landing";
assert(process.argv.length === (primaryOnly ? 6 : 5));
assert(author && review && out && author !== review, "node validation/study.ts AUTHOR REVIEW NEW_COMPARISON");
const freeze = verifyFrozen();
const coreTasks = [
  ["multi", "core", 45, 2430],
  ["single", "core", 45, 1215],
  ["three", "core", 45, 3645],
  ["more", "online", 57, 4617],
  ["field", "field", 192, 15552],
  ["confirm", "confirm", 96, 7776],
  ["robust", "robust", 3970, 11910],
] as const;
const landing = loadSet("landing").samples;
const archive = loadSet("archive").samples;
const firstOnline = loadSet("online").samples;
assert(landing.length > 0);
assert.equal(
  new Set([...firstOnline, ...landing].map((s) => s.sha256)).size,
  firstOnline.length + landing.length,
);
for (const item of [...firstOnline, ...landing]) {
  const original = archive.find((s) => s.id === item.id);
  assert(
    original &&
      original.sha256 === item.sha256 &&
      original.fmt === item.fmt &&
      original.language === item.language,
  );
}
if (primaryOnly)
  assert(!existsSync(join(review, "landing", "sha256.json")), "A completed extra group may not be omitted");
const extraCount = primaryOnly ? 0 : landing.length;
const tasks: readonly (readonly [string, string, number, number])[] = primaryOnly
  ? coreTasks
  : [...coreTasks, ["landing", "landing", extraCount, extraCount * 81]];
const run = (...args: string[]) =>
  execFileSync(process.execPath, args, {
    windowsHide: true,
    encoding: "utf8",
    stdio: ["ignore", "inherit", "inherit"],
  });
const fileHash = (path: string) => digest(readFileSync(path));
function checkedReport(dir: string, name: string, preferred: string) {
  const receipt = read<Record<string, string>>(join(dir, name, "sha256.json"));
  assert(Object.keys(receipt).every((k) => /^[a-z][a-z0-9.-]+\.(?:md|json|jsonl)$/.test(k)));
  assert.deepEqual(hashes(join(dir, name), Object.keys(receipt)), receipt);
  assert(receipt[preferred]);
  return receipt[preferred];
}
function controls(dir: string) {
  const answers = read<{ tests: string[]; counterexamples: string[] }>(join(dir, "controls/results.json"));
  assert.equal(answers.tests.length, 24);
  assert.equal(answers.counterexamples.length, 25);
  const decision = read<{
    purpose: string;
    source: string;
    result: Decisions & { freeze: string; changedIds: string[]; auxiliaryDifferences: number; over: number };
  }>(join(dir, "controls/decisions.json"));
  const paired = read<Plan>(join(dir, "controls/paired/plan.json"));
  assert.deepEqual(
    [decision.purpose, decision.source, decision.result.freeze],
    ["control", "paired", paired.freeze],
  );
  assert.equal(paired.freeze, digest("known-2"));
  const { accepted, withdrawn, insufficient, changedIds, auxiliaryDifferences, over } = decision.result;
  assert.deepEqual(
    [accepted.length, withdrawn.length, insufficient.length, changedIds, auxiliaryDifferences, over],
    [4, 23, 9, ["D21"], 1, 3],
  );
  const screen = read<{
    geometry: { tables: number; cells: number; edges: number };
    freeze: string;
    cases: unknown[];
    tabs: unknown[];
    contrast: unknown[];
  }>(join(dir, "screen-controls/observations.json"));
  assert.deepEqual(screen.contrast, [
    { x: 10, y: 10, red: 235, ink: 0, viewportInk: 0 },
    { x: 10, y: 10, red: 234, ink: 100, viewportInk: 100 },
    { x: 795, y: 595, red: 0, ink: 25, viewportInk: 100 },
    { x: 800, y: 600, red: 0, ink: 0, viewportInk: 100 },
  ]);
  assert.equal(screen.freeze, freeze);
  assert.equal(screen.cases.length, 16);
  assert.deepEqual(
    [screen.geometry.tables, screen.geometry.cells, screen.geometry.edges],
    [216, 6696, 13392],
  );
  assert.deepEqual(screen.tabs, [
    { kind: "spaced-grid", values: [1, 1, 0, "unmeasurable", "unmeasurable"] },
    ...["vue-office", "office-lite", "sheetjs"].flatMap((code) => [
      { kind: "exact", code, values: [" Ledger", "Ledger ", "Ledger", " Ledger"] },
      { kind: "duplicate", code, values: [null, false] },
    ]),
  ]);
  const reference = read<{ words: number; boxes: number; version: string }>(
    join(dir, "reference-controls/results.json"),
  );
  assert.deepEqual([reference.words, reference.boxes, reference.version], [18, 2, "3.12.10 1.28.2 1.28.2"]);
  for (const name of [
    "capture",
    "real-controls",
    "exchange",
    "all-loss",
    "all-loss-complete",
    "events",
    "strata",
    "paired",
    "version",
  ]) {
    const raw = verifyReport(join(dir, "controls", name));
    assert.equal(raw.plan.purpose, "control");
    if (name === "real-controls") assert.deepEqual([raw.plan.samples.length, raw.trials.length], [18, 486]);
  }
  return {
    tests: answers.tests,
    counterexamples: answers.counterexamples,
    proof: hashes(dir, [
      "controls/results.json",
      "controls/decisions.json",
      "controls/repeats.json",
      "screen-controls/observations.json",
      "reference-controls/results.json",
    ]),
  };
}
const first = controls(author),
  again = controls(review);
assert.deepEqual(first.tests, again.tests);
assert.deepEqual(first.counterexamples, again.counterexamples);
assert.equal(
  first.proof["reference-controls/results.json"],
  again.proof["reference-controls/results.json"],
  "PDF/CSV controls changed",
);
assert.equal(
  first.proof["controls/repeats.json"],
  again.proof["controls/repeats.json"],
  "repetition check changed",
);
type AnchorCounts = { equal: number; eligible: number };
function holdout(dir: string) {
  const path = existsSync(join(dir, "csv-audit.json"))
    ? join(dir, "csv-audit.json")
    : join(dir, "cache/csv-holdout/csv-audit.json");
  const data = read<{
    summary: {
      verified: number;
      sheets: number;
      gained: number;
      lost: number;
      before: number;
      after: number;
      failures: number;
      conflicts: number;
      withoutText: number;
    };
    results: {
      id: string;
      band: string;
      sha256: string;
      csv: string;
      status: string;
      sheets?: { index: number; origin: string; selection: AnchorCounts; measurement: AnchorCounts }[];
    }[];
  }>(path);
  assert.equal(data.results.length, 64);
  assert.equal(new Set(data.results.map((v) => v.id)).size, 64);
  // Each band of the frozen reserve is already in acquisition order. No substitution on failure.
  const reserve = loadSet("field").reserve;
  const candidates = ["Q1", "Q2", "Q3", "Q4"].flatMap((band) =>
    reserve.filter((s) => s.fmt === "xlsx" && s.band === band).slice(0, 16),
  );
  assert.deepEqual(
    data.results.map((s) => [s.id, s.sha256, s.band]),
    candidates.map((s) => [s.id, s.sha256, s.band]),
  );
  const summary = {
    candidates: 64,
    verified: 0,
    sheets: 0,
    before: 0,
    after: 0,
    gained: 0,
    lost: 0,
    conflicts: 0,
    withoutText: 0,
    failures: 0,
  };
  const matched = ({ equal, eligible }: AnchorCounts) => {
    assert(Number.isInteger(equal) && Number.isInteger(eligible) && equal >= 0 && equal <= eligible);
    return eligible > 0 && eligible === equal;
  };
  for (const row of data.results) {
    assert(/^[0-9a-f]{64}$/.test(row.csv));
    if (row.status !== "verified") {
      assert(
        row.status &&
          !row.sheets &&
          !/^(timeout|http-|digest|size|fetch failed|input-error|redirect)/.test(row.status),
      );
      continue;
    }
    summary.verified++;
    assert(row.sheets && row.sheets.length >= 1 && row.sheets.length <= 2);
    for (const [i, s] of row.sheets.entries()) {
      assert(s.index === i + 1 && /^[A-Z]{1,3}[1-9][0-9]{0,6}$/.test(s.origin));
      const was = matched(s.selection),
        now = matched(s.measurement);
      summary.sheets++;
      if (was) summary.before++;
      if (now) summary.after++;
      else if (s.measurement.eligible) summary.conflicts++;
      else summary.withoutText++;
      if (!was && now) summary.gained++;
      if (was && !now) summary.lost++;
    }
  }
  assert.deepEqual(data.summary, summary, "holdout table must reproduce from the frozen reserve");
  return { sha256: fileHash(path), ...data.summary };
}

// A second lookup uses the browser's column geometry, not the rowspan counter.
function gridEvidence(dir: string) {
  const path = join(dir, "grid.json");
  const { known, eligible } = gridSet();
  const evidence = read<{
    freeze: string;
    lib: Declaration;
    started: string;
    finished: string;
    rows: Array<{
      id: string;
      sha256: string;
      status: string;
      checked: number;
      unclear: number;
      merged: number;
      nonempty?: number;
      reported?: number;
      extra?: number;
      differences: string[];
      regression?: unknown;
    }>;
  }>(path);
  assert.equal(evidence.freeze, freeze);
  requirePublishedLibraries({ xlsx: [evidence.lib] });
  assert.equal(evidence.lib.name, "office-lite");
  assert(Date.parse(evidence.finished) > Date.parse(evidence.started));
  const rows = evidence.rows;
  assert.deepEqual(
    rows.map((r) => [r.id, r.sha256]),
    [known, ...eligible].map((s) => [s.id, s.sha256]),
  );
  const anchor = ["A3", "B3", "C3", "D3"];
  assert.deepEqual(rows[0].regression, { physical: anchor, recorded: anchor });
  assert.equal(rows[0].status, "ok");
  assert(rows[0].checked >= 4);
  for (const row of rows) {
    assert.deepEqual(row.differences, [], "grid discrepancy in " + row.id);
    for (const n of [row.checked, row.unclear, row.merged]) assert(Number.isSafeInteger(n) && n >= 0);
    assert(row.merged <= row.checked);
    if (row.status === "ok") {
      for (const n of [row.nonempty, row.reported, row.extra])
        assert(typeof n === "number" && Number.isSafeInteger(n) && n >= 0);
      assert(
        row.nonempty! <= row.checked &&
          row.extra! <= row.unclear &&
          row.reported === row.checked + row.extra!,
      );
    } else {
      assert(["timeout", "blank", "error", "crash"].includes(row.status));
      assert.equal(row.checked + row.merged + row.unclear, 0);
    }
  }
  const more = rows.slice(1);
  const compared = more.filter((r) => r.checked > 0);
  assert(compared.length > 0);
  return {
    sha256: fileHash(path),
    candidates: 32,
    selected: more.length,
    compared: compared.length,
    checked: more.reduce((n, r) => n + r.checked, 0),
    unclear: more.reduce((n, r) => n + r.unclear, 0),
    vertical: more.filter((r) => r.merged > 0).length,
    merged: more.reduce((n, r) => n + r.merged, 0),
    gaps: more.filter((r) => !r.checked).map((r) => r.id),
  };
}
const grid = [gridEvidence(author), gridEvidence(review)];

const survey = [holdout(author), holdout(review)];
const identical = survey[0].sha256 === survey[1].sha256;
const gains = identical && survey[0].gained > 0 && survey[0].lost === 0;
const ratio = (a: number, b: number) => a + " / " + b;
const records = [];
const reportRows: Observations[] = [];
const ledger: Record<string, string> = {};
const retained: string[] = [],
  withdrawals: string[] = [],
  trace: string[] = [],
  groups: string[] = [],
  quality: string[] = [],
  events: string[] = [],
  clock: string[] = [],
  overlapRows: string[] = [],
  coverage: string[] = [];
const qualityInputs = new Set<string>(),
  allInputs = new Set<string>();
const uniqueChecks = (name: string, dir: string, expected: string, count: number, positions: number) => {
  const folder = join(dir, name);
  const plan = read<Plan>(join(folder, "plan.json"));
  assert.equal(plan.purpose, "official");
  assert.equal(plan.suite, expected);
  assert.equal(plan.samples.length, count);
  assert.equal(plan.freeze, freeze);
  assert(!plan.privateReference);
  const list = read<Findings["summary"]>(join(folder, "summary.json"));
  assert.equal(list.plan, jsonHash(plan));
  assert.equal(list.audit.tasks, positions);
  assert.equal(list.audit.unique, count);
  for (const fmt of ["docx", "pptx", "xlsx"] as const) {
    const engines = plan.libraries[fmt]!.map((d) => d.name);
    const peer = { docx: "docx-preview", pptx: "pptxjs", xlsx: "sheetjs" }[fmt];
    const names =
      name === "single"
        ? ["vue-office"]
        : name === "multi"
          ? [peer, "vue-office"]
          : [peer, "vue-office", "office-lite"];
    assert.deepEqual(engines, [...names].sort(), name + " " + fmt);
  }
  run(join(root, "validation/audit.ts"), folder, join(dir, "audit-" + name), "--verify");
  const stamp = checkedReport(dir, "audit-" + name, "audit.json");
  const check = read<{
    report: string;
    freeze: string;
    warnings: { id: string; index: number; kind: string; engine: string; round: number; values: unknown }[];
    groupedAddresses: unknown[];
    csvChecks: { id: string; issue: string | null; current: { eligible: number; equal: number } }[];
    repeatedSourceFields: string[][];
    specialTabs: string[];
    failuresByFile: Record<string, number[]>;
    metricPoints: number;
    pairedPoints: number;
    verifiedIntervals: number;
    verifiedStability: number;
    statusCounts: Record<string, number>;
  }>(join(dir, "audit-" + name, "audit.json"));
  assert.equal(check.report, fileHash(join(folder, "sha256.json")));
  assert.equal(check.freeze, freeze);
  // A separate pass through the frozen workbook relationships found one
  // chart-first input and two edge-space titles before this release was sealed.
  if (name !== "confirm")
    assert.deepEqual(check.specialTabs, name === "field" ? ["NX0189", "NX0679", "NX4456"] : []);
  assert.equal(Object.values(check.failuresByFile).flat().length, list.audit.failed);
  const start = Date.parse(plan.started);
  const end = Date.parse(read<{ finished: string }>(join(folder, "raw.sha256.json")).finished);
  assert(start < end);
  const blocked = Object.entries(check.failuresByFile).reduce(
    (n, [label, indices]) => n + (label.includes("/blocked-") ? indices.length : 0),
    0,
  );
  const diagnostics = {
    receipt: check.report,
    audit: stamp,
    started: plan.started,
    ended: new Date(end).toISOString(),
    status: check.statusCounts,
    failures: list.audit.failed,
    failedIds: list.audit.failedIds,
    blocked,
    tool: list.audit.tool,
    conflicts: list.audit.conflicts,
    verified: list.audit.verified,
    fileReadings: check.metricPoints,
    pairedReadings: check.pairedPoints,
    verifiedIntervals: check.verifiedIntervals,
    verifiedStability: check.verifiedStability,
    repeatedSourceFields: check.repeatedSourceFields,
    specialTabs: check.specialTabs,
    groupedAddresses: check.groupedAddresses.length,
    anchors: { sheets: check.csvChecks.length, issues: check.csvChecks.filter((v) => v.issue) },
  };
  return { plan, list, check, diagnostics, start, end };
};
const row = (...cols: (string | number)[]) => "|" + cols.join("|") + "|";
const percent = (v: number | null) => (v == null ? "—" : (100 * v).toFixed(2) + "%");
const table = (headers: string[], body: string[]) => [
  row(...headers),
  row(...headers.map(() => "---")),
  ...body,
  "",
];
function tally(keys: string[]) {
  const totals: Record<string, number> = {};
  for (const k of keys) totals[k] = (totals[k] ?? 0) + 1;
  return Object.entries(totals).sort(([a], [b]) => (a === b ? 0 : a < b ? -1 : 1));
}
mkdirSync(out);
const last = [0, 0];

for (const [name, suite, count, positions] of tasks) {
  const a = uniqueChecks(name, author, suite, count, positions);
  const b = uniqueChecks(name, review, suite, count, positions);
  for (const [i, r] of [a, b].entries()) {
    assert(last[i] <= r.start, "measurements not in declared order");
    last[i] = r.end;
  }
  const primary = ["three", "more", "field", "confirm", "landing"].includes(name);
  for (const v of a.plan.samples) {
    if (primary) qualityInputs.add(v.sha256);
    allInputs.add(v.sha256);
  }
  const src = join(author, name),
    dst = join(review, name);
  const replay = "reproduce-" + name,
    decision = "decision-" + name;
  run(
    join(root, "standard/cli.ts"),
    "reproduce",
    "--before",
    src,
    "--after",
    dst,
    "--out",
    join(out, replay),
  );
  run(join(root, "validation/reconcile.ts"), src, dst, join(out, decision));
  checkedReport(out, replay, "summary.json");
  checkedReport(out, decision, "decision.json");
  ledger[replay + "/sha256.json"] = fileHash(join(out, replay, "sha256.json"));
  ledger[decision + "/sha256.json"] = fileHash(join(out, decision, "sha256.json"));
  const d = read<
    Decisions & {
      freeze: string;
      first: string;
      repeat: string;
      changedAttempts: number;
      changedIds: string[];
      changedReferences: string[];
      auxiliaryDifferences: number;
      deterministicDifferences: number;
      within: number;
      over: number;
      unavailable: number;
      timingExclusions: Record<string, number>;
      sameConfiguration: boolean;
      sourceChecks: ReturnType<typeof sourceSensitivity>[];
    }
  >(join(out, decision, "decision.json"));
  assert.equal(d.freeze, freeze);
  assert.equal(d.first, a.diagnostics.receipt);
  assert.equal(d.repeat, b.diagnostics.receipt);
  const totalTests = a.list.sections.reduce(
    (n, s) => n + s.sensitivity.reduce((m, p) => m + p.tests.length, 0),
    0,
  );
  const tests = [...d.accepted, ...d.withdrawn, ...d.insufficient];
  assert.equal(tests.length, totalTests);
  assert.equal(a.check.verifiedStability, totalTests);
  assert.equal(b.check.verifiedStability, totalTests);
  assert.equal(new Set(tests.map((t) => [t.fmt, t.group, t.a, t.b, t.key].join("/"))).size, totalTests);
  assert.equal(d.sourceChecks.length, 2);
  for (const [i, side] of [a, b].entries()) {
    for (const section of side.list.sections) {
      if (!section.sensitivity.length) continue;
      const inGroup = new Set(
        side.plan.samples
          .filter((v) => v.fmt === section.fmt && groupName(v) === section.group)
          .map((v) => v.id),
      );
      const matching = side.check.repeatedSourceFields
        .map((ids) => ids.filter((id) => inGroup.has(id)).sort())
        .filter((ids) => ids.length > 1);
      const cuts = d.sourceChecks[i].filter((v) => v.group === section.group && v.fmt === section.fmt);
      const specialTabs = side.check.specialTabs.filter((id) => inGroup.has(id));
      assert.equal(cuts.length, Number(matching.length + specialTabs.length > 0));
      for (const cut of cuts) {
        assert.deepEqual(cut.specialTabs, specialTabs);
        assert.deepEqual(
          cut.repeated.map((ids) => ids.join("/")).sort(),
          matching.map((ids) => ids.join("/")).sort(),
        );
        const original = section.sensitivity.flatMap((p) => p.tests.filter((t) => t.result === "stable"));
        for (const item of d.accepted.filter((t) => t.fmt === cut.fmt && t.group === cut.group)) {
          assert(cut.tests.some((t) => t.persists && t.key === item.key && t.a === item.a && t.b === item.b));
        }
        overlapRows.push(
          row(
            name,
            i ? "复测" : "首测",
            cut.fmt,
            groupTitle(cut.group),
            matching.map((arr) => arr.join(" ")).join(" / ") || "—",
            specialTabs.join(" ") || "—",
            original.length,
            cut.tests.filter((t) => t.persists).length,
          ),
        );
      }
    }
  }
  const flips = tests.filter((t) => t.firstReversal || t.secondReversal);
  const issues = lines<{
    metric: string;
    kind: string;
    fmt: string;
    id: string;
    round: number;
    engine: string;
    difference: number | null;
    tolerance: number | null;
    before: { median: number | null; state: string; start: number };
    after: { median: number | null; state: string; start: number };
  }>(join(out, decision, "timing.jsonl"));
  assert.equal(issues.length, d.over + d.unavailable);
  assert.equal(issues.filter((t) => t.difference !== null).length, d.over);
  const deviations = issues.filter((t) => t.difference !== null);
  for (const x of deviations) assert(x.difference! > x.tolerance!);
  const independentClocks = tally(
    deviations.map((t) =>
      [
        t.fmt,
        t.metric,
        "R" + t.round,
        t.engine,
        t.kind,
        t.after.median! > t.before.median! ? "later" : "earlier",
      ].join("/"),
    ),
  );
  const differenceTypes = lines<{ events: { key: string }[]; measures: { key: string }[] }>(
    join(out, decision, "observations.jsonl"),
  );
  const causes = tally(differenceTypes.flatMap((t) => [...t.events, ...t.measures].map((v) => v.key)));
  const reasons = tally(d.withdrawn.flatMap((item) => item.reasons));
  const firstClock = deviations[0];
  const anchors = [a.diagnostics.anchors, b.diagnostics.anchors];
  const evidence = {
    name,
    suite,
    count,
    positions,
    author: a.diagnostics,
    review: b.diagnostics,
    fixedChanges: d.changedAttempts,
    affectedIds: d.changedIds,
    fields: causes,
    auxiliary: d.auxiliaryDifferences,
    references: d.changedReferences,
    deterministicFileChanges: d.deterministicDifferences,
    timing: {
      matched: d.within,
      outside: d.over,
      missing: d.unavailable,
      counts: d.timingExclusions,
      groups: independentClocks,
      first: firstClock,
    },
    decisions: {
      retained: d.accepted.length,
      withdrawn: d.withdrawn.length,
      insufficient: d.insufficient.length,
      reversal: flips.length,
      reasons,
    },
  };
  records.push(evidence);
  reportRows.push({
    name,
    count,
    positions,
    incomplete: [a.diagnostics.failures, b.diagnostics.failures],
    tools: [a.diagnostics.tool.length, b.diagnostics.tool.length],
    fixed: d.changedAttempts,
    timing: [d.within, d.over, d.unavailable],
    accepted: d.accepted,
    withdrawn: d.withdrawn,
    insufficient: d.insufficient,
  });
  groups.push(
    row(
      name,
      count,
      positions,
      ratio(a.diagnostics.failures, b.diagnostics.failures),
      ratio(a.diagnostics.failedIds.length, b.diagnostics.failedIds.length),
      ratio(a.diagnostics.blocked, b.diagnostics.blocked),
      ratio(a.diagnostics.tool.length, b.diagnostics.tool.length),
    ),
  );
  coverage.push(
    row(
      name,
      d.changedAttempts,
      d.auxiliaryDifferences,
      d.changedReferences.length,
      d.deterministicDifferences,
      d.accepted.length,
      d.withdrawn.length,
      d.insufficient.length,
      flips.length,
    ),
  );
  if (suite !== "robust") {
    clock.push(
      row(
        name,
        d.within,
        d.over,
        d.unavailable,
        d.timingExclusions["trial-ranges-overlap"] ?? 0,
        d.timingExclusions["trial-ranges-disjoint"] ?? 0,
        d.timingExclusions["different-host"] ?? 0,
      ),
    );
    if (firstClock) {
      const t = firstClock;
      trace.push(
        "- " +
          name +
          " 的首条计时超差为 " +
          t.id +
          " · " +
          t.engine +
          " · R" +
          t.round +
          " · " +
          title(t.metric) +
          "。中位数由 " +
          formatted(t.metric, t.before.median) +
          " 变为 " +
          formatted(t.metric, t.after.median) +
          "，容差 " +
          formatted(t.metric, t.tolerance) +
          "。两边从 records.jsonl 第 " +
          t.before.start +
          " 行和第 " +
          t.after.start +
          " 行查起。",
      );
    }
  }
  if (suite === "field" || suite === "confirm") {
    for (const [i, v] of anchors.entries()) {
      const conflicts = v.issues.filter((x) => x.issue === "csv-text-anchor-conflict");
      trace.push(
        "- " +
          name +
          " " +
          (i === 0 ? "首测" : "复测") +
          "的 " +
          v.sheets +
          " 张工作表中有 " +
          conflicts.length +
          " 张文本地址冲突，另有 " +
          (v.issues.length - conflicts.length) +
          " 张无可用文字锚点。对应表的 CSV 项暂停计分。",
      );
    }
  }
  if (primary || suite === "robust") {
    const warnings = [];
    for (const [i, r] of [a, b].entries()) {
      const label = i === 0 ? "首测" : "复测";
      const warningTypes = tally(r.check.warnings.map((v) => v.kind));
      for (const [kind, amount] of warningTypes) {
        const items = r.check.warnings.filter((v) => v.kind === kind);
        const example = items[0];
        events.push(
          row(
            name,
            label,
            kind,
            amount,
            new Set(items.map((x) => x.id)).size,
            example.id + " · " + example.engine + " · " + example.index,
          ),
        );
        warnings.push({ role: i === 0 ? "author" : "review", kind, amount, example });
      }
    }
    for (const [si, s] of a.list.sections.entries()) {
      const t = b.list.sections[si];
      assert(s.fmt === t.fmt && s.group === t.group && s.main === t.main);
      for (const [j, engine] of s.measures[0].engines.entries()) {
        const describe = (part: typeof s) =>
          part.measures
            .map((m) => {
              const row = m.engines[j];
              assert.equal(row.name, engine.name);
              const metric = row.metrics[s.main];
              return percent(metric.mean) + " (" + metric.n + "/" + metric.planned + ")";
            })
            .join(" · ");
        quality.push(
          row(name, s.fmt, groupTitle(s.group), engine.name, title(s.main), describe(s), describe(t)),
        );
      }
    }
    Object.assign(evidence, { warnings });
  }
  const labelCells = (r: Decisions["insufficient"][number]) => [
    name,
    r.fmt,
    groupTitle(r.group),
    r.a + " / " + r.b,
    title(r.key),
  ];
  for (const item of d.accepted) {
    const effect = (values: Effect[]) => values.map((v) => formatted(item.key, v.delta, true)).join(" · ");
    assert.equal(item.n, item.repeatN);
    retained.push(
      row(...labelCells(item), item.n, item.lead, effect(item.firstEffect), effect(item.repeatEffect)),
    );
  }
  for (const [why, n] of reasons) withdrawals.push(row(name, why, n));
}

assert.equal(freeze, verifyFrozen());
assert.equal(qualityInputs.size, 390 + extraCount);
assert.equal(allInputs.size, 4357 + extraCount);
const positions = records.reduce((n, r) => n + r.positions, 0);
assert.equal(positions, 47145 + extraCount * 81);
const historicalCoverage = ["docx", "pptx", "xlsx"].flatMap((fmt) =>
  ["zh", "en"].map((language) => {
    const includes = (s: (typeof archive)[number]) => s.fmt === fmt && s.language === language;
    const frame = archive.filter(includes);
    const old = firstOnline.filter(includes);
    const additional = landing.filter(includes);
    const missing = frame.filter((s) => ![...old, ...additional].some((x) => x.id === s.id));
    assert.equal(frame.length, old.length + additional.length + missing.length);
    return {
      fmt,
      language,
      original: frame.length,
      online: old.length,
      landing: additional.length,
      missing: missing.map((x) => x.id),
    };
  }),
);
assert.equal(
  historicalCoverage.reduce((n, v) => n + v.original, 0),
  180,
);
const totals = {
  positions,
  supplementary: primaryOnly ? "unverified" : "measured",
  qualityInputs: qualityInputs.size,
  distinct: allInputs.size,
  retained: retained.length,
  withdrawn: records.reduce((n, r) => n + r.decisions.withdrawn, 0),
  insufficient: records.reduce((n, r) => n + r.decisions.insufficient, 0),
  reversed: records.reduce((n, r) => n + r.decisions.reversal, 0),
  fixed: records.reduce((n, r) => n + r.fixedChanges, 0),
  auxiliary: records.reduce((n, r) => n + r.auxiliary, 0),
  within: records.reduce((n, r) => n + r.timing.matched, 0),
  over: records.reduce((n, r) => n + r.timing.outside, 0),
  missing: records.reduce((n, r) => n + r.timing.missing, 0),
};
const text = [
  "# Office Docs Benchmark 1.1.2 · 两次测量的交叉复核",
  "",
  "本页由 validation/study.ts 从两套原始记录生成。两边各有 " +
    positions +
    " 个计划位置，详细测量共 " +
    qualityInputs.size +
    " 个不同文件，连同稳定性与异常组按原始字节去重后共 " +
    allInputs.size +
    " 份。多轮、多库、错配类型和同一组的不同配置均有重复。",
  "",
  "## 结果适用范围",
  "",
  "按冻结规则保留 " +
    totals.retained +
    " 个组内配对方向，撤回 " +
    totals.withdrawn +
    " 个，另有 " +
    totals.insufficient +
    " 个证据不足。方向以同一组、格式、指标和双方共同可测文件为限。只描述指定输入和环境。安装独立性、误判及复核者身份等还需对照复核记录。",
  "",
  "## 另取工作簿核对表格坐标",
  "",
  "1.1.1 的 confirm 文件已见。NX1444 的合并行曾造成测量错位，本次在两边都核对了第三行的 A 至 D 列。下表只统计另外登记的新文件。网格检查只验证有行列标题的表格读取路径，不加入参赛成绩。",
  "",
  ...table(
    [
      "运行",
      "预选",
      "入选",
      "有可核地址",
      "实核格数",
      "存在纵向合并的文件",
      "纵向合并起点",
      "无法定位的观测",
      "明确冲突",
    ],
    grid.map((s, i) =>
      row(
        i ? "复核" : "首测",
        s.candidates,
        s.selected,
        s.compared,
        s.checked,
        s.vertical,
        s.merged,
        s.unclear,
        0,
      ),
    ),
  ),
  "",
  "## 原有清单的可取得范围",
  "",
  "同一份旧文档在本表只列一次。沿用原清单的语言标签。online 和 landing 在各自的取样日按内容指纹取得。缺口包含未能从原链接取得的其他来源。公开组只比较可重建字段，不能代替旧版私人 Office 参照。",
  "",
  ...table(
    ["格式", "原标签", "原清单", "首批 online", "发布页 landing", "仍缺"],
    historicalCoverage.map((v) => row(v.fmt, v.language, v.original, v.online, v.landing, v.missing.length)),
  ),
  primaryOnly
    ? "**发布页补充组未完成独立复核。上表的 landing 数字仅表示首测样本可得性，本报告撤回该组的全部复现与稳定性声明。**"
    : "补充组独立报告，按原先选样记录与其他组分开核对。两批的语言和文件大小分布有偏，不能支持对中文与英文表现的总体推断。",
  "",
  "## 任务完成与失败",
  "",
  "斜线两边依次是首测和复测。未完成数含阻断和异常样本的普通拒绝，正常拒绝可能符合预期。阻断表示前序调用失去上下文，没有再执行这次调用。工具错误单列，只能说明证据缺口。",
  "",
  ...table(["配置", "文件", "每次计划", "未完成位置", "涉及文件", "其中阻断", "工具错误"], groups),
  "## 固定观测与结论",
  "",
  "固定观测变化按计划位置统计，含状态、原因、内容计数与质量明细。辅助列是视口信号与覆盖变化。逐文件读数变化不含计时。出现反转的项目是各类结论的子集。完整说明见 decision-配置/decision.json，复算差异见 reproduce-配置。",
  "",
  ...table(
    [
      "配置",
      "固定观测变化",
      "辅助变化",
      "参照变化",
      "逐文件读数变化",
      "保留",
      "撤回",
      "证据不足",
      "发生反转",
    ],
    coverage,
  ),
  "## 计时复核",
  "",
  "同文件同库同轮的中位数按 32 毫秒和较小值的 20% 取较宽容差。缺少可配对读数不算复现。范围相交、分离和硬件不同只统计超差项，不能证明超差的具体成因。完整尝试和行号见 timing.jsonl。",
  "",
  ...table(["配置", "带内", "超差", "缺读数", "范围相交", "范围分离", "硬件不同"], clock),
  ...trace,
  "",
  "## 按条件保留的比较",
  "",
  "方向 A 或 B 对应表中左侧或右侧库。每个数字为 A 减 B。时间和画面差越小越好，其余比率越大越好。pp 表示百分点。三轮依次为两轮宽视口和一轮窄视口。各轮区间、共同样本编号和失效条件可在决议中追查。不得用这些分项宣布总冠军。",
  "",
  ...(retained.length
    ? table(["配置", "格式", "组", "A / B", "指标", "共同文件", "方向", "首测各轮差", "复测各轮差"], retained)
    : ["没有跨两次运行保留的稳定方向。", ""]),
  "## 撤回原因",
  "",
  "同一项可以有多个原因。固定观测、辅助覆盖改变时保守撤回相应组内配对。逐项定位见 observations.jsonl 和 coverage.jsonl。两次都未达到稳定判据时单列证据不足。",
  "",
  ...(withdrawals.length ? table(["配置", "原因代码", "项数"], withdrawals) : ["没有需要撤回的方向。", ""]),
  "## 重复字段和特殊表标签对结果的影响",
  "",
  "同一格式同一组内，字节不同的文件可能有完全相同的源文字或单元格记录。另有些工作簿的前两张数据表并非最前面的可见标签，或者表名首尾有空白。主表保留每份文件。再去掉这两类文件，按原规则在每次测量内部重算。下表末两列仅说明各次测量的稳定方向，最终保留还须通过其他复核条件。明细见 decision.json 的 sourceChecks。相同字段不能证明画面或模板相同。这一步也无法发现所有近似模板。",
  "",
  ...(overlapRows.length
    ? table(
        [
          "配置",
          "测量",
          "格式",
          "组",
          "重复字段的编号",
          "特殊表标签的编号",
          "原稳定数",
          "去掉后仍同向且稳定",
        ],
        overlapRows,
      )
    : ["各配对组内没有发现重复字段或特殊表标签。", ""]),
  "## 独立 Excel 地址核对",
  "",
  "另选的 64 份候补只检验 CSV 地址对齐，不参加排名。按旧规则和新规则列出有文字且全部地址核对通过的表数。",
  "",
  ...table(
    ["阶段", "可核工作簿", "表", "原规则", "新规则", "新增", "失去", "冲突", "无锚点"],
    survey.map((s, i) =>
      row(
        i ? "复测" : "首测",
        s.verified,
        s.sheets,
        s.before,
        s.after,
        s.gained,
        s.lost,
        s.conflicts,
        s.withoutText,
      ),
    ),
  ),
  gains
    ? "两份逐表核对完全一致，原规则能对上的表没有损失，本批候补的完整核对覆盖提升。"
    : "未通过事前约定的覆盖提升条件。撤回这项推广。",
  "",
  "## 主读数与覆盖",
  "",
  "仅列三方配置，避免重复列出 core 的多库和单库实验。括号内为有读数的文件数及该组计划数。各轮用各自实际分母，这些绝对均值不可相减宣布胜负。应查前面的同文件配对结论。稳定性只有一轮。",
  "",
  ...table(["配置", "格式", "组", "库", "主读数", "首测逐轮均值与覆盖", "复测逐轮均值与覆盖"], quality),
  "## 需要回查的现象",
  "",
  "按文件编号再按行号排序，每类列首例。以下是触发诊断的观测，包括未测量的项目。读数不同可能来自观察范围不同，不能直接断定是渲染错误。完整列表见相应 audit-配置/audit.json。",
  "",
  ...table(["配置", "测量", "现象代码", "触发位置", "不同文件", "首例文件 · 库 · 行号"], events),
  "工具冻结指纹为 " + freeze + "。",
  "",
].join("\n");
save(join(out, "conditions.json"), {
  freeze,
  totals,
  historicalCoverage,
  records,
  csv: { survey, identical, gains },
});
writeFileSync(join(out, "findings.md"), text, { flag: "wx" });
writeFileSync(join(out, "findings.html"), overview(reportRows, totals), { flag: "wx" });
save(join(out, "verification.json"), {
  freeze,
  controls: [first, again],
  grid,
  contents: { ...ledger, ...hashes(out, ["conditions.json", "findings.md", "findings.html"]) },
});
console.log("Rebuilt paired evidence", totals);
