// Apply PLAN.md to two separately acquired runs. Publish disagreements even when group averages agree.
import { strict as assert } from "node:assert";
import { join, resolve } from "node:path";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { verifyReport } from "../standard/report.ts";
import { read, jsonHash, digest } from "../standard/input.ts";
import { lines } from "../standard/run.ts";
import { verifyFrozen, requirePublishedLibraries, hashes, loadSet } from "../standard/plan.ts";
import { compare, pairedConditions, type Findings, type FileRow } from "../standard/analysis.ts";

import { verifyStatistics } from "./statistics.ts";
import type { Decisions, Effect } from "./overview.ts";
const load = (dir: string) => {
  const raw = verifyReport(dir);
  const plan = raw.plan;
  assert.equal(plan.purpose, "official");
  assert.equal(plan.freeze, verifyFrozen());
  requirePublishedLibraries(plan.libraries);
  const all = loadSet(plan.suite);
  assert.equal(jsonHash(all), plan.selection);
  assert.deepEqual(
    all.samples.filter((s) => plan.libraries[s.fmt]),
    plan.samples,
  );
  const summary = read<Findings["summary"]>(join(dir, "summary.json"));
  const files = lines<FileRow>(join(dir, "files.jsonl"));
  const receipt = digest(readFileSync(join(dir, "sha256.json")));
  const attempts = digest(readFileSync(join(dir, "records.jsonl")));
  const events = digest(readFileSync(join(dir, "events.jsonl")));
  return { raw, summary, files, receipt, attempts, events };
};
// Repeated extracted fields may occur even when source bytes and exported pages differ.
// Keep every input in the main tables. In the extra check, omit the whole set of
// duplicates and the files where tab identification may affect grid comparisons.
export function sourceSensitivity(
  section: Findings["summary"]["sections"][number],
  files: FileRow[],
  fields: {
    id: string;
    cross: { reference?: string };
    expected?: { gridTabs?: { position?: number; edgeSpace: boolean }[] };
  }[],
) {
  if (!section.sensitivity.length) return [];
  const { fmt, group, main } = section;
  const current = files.filter((v) => v.fmt === fmt && v.group === group);
  const ids = new Set(current.map((v) => v.id));
  const map = new Map<string, string[]>();
  for (const { id, cross } of fields) {
    if (!ids.has(id)) continue;
    assert(cross.reference);
    const rows = map.get(cross.reference) ?? [];
    rows.push(id);
    map.set(cross.reference, rows);
  }
  const repeated = [...map.values()].filter((v) => v.length > 1).map((v) => v.sort());
  const specialTabs = fields
    .filter(
      ({ id, expected }) =>
        fmt === "xlsx" &&
        ids.has(id) &&
        expected?.gridTabs?.some((t, i) => t.edgeSpace || t.position !== i + 1),
    )
    .map((v) => v.id)
    .sort();
  const excluded = new Set([...repeated.flat(), ...specialTabs]);
  if (!excluded.size) return [];
  const subset = current.filter((v) => !excluded.has(v.id));
  const tests = section.sensitivity.flatMap(({ a, b, tests }) => {
    const checked = pairedConditions(
      subset,
      section.measures.map((m) => m.round),
      a,
      b,
      tests.map((t) => t.key),
      main,
    );
    return checked.map((trial, i) => {
      const first = tests[i];
      assert.equal(first.key, trial.key);
      assert.deepEqual(
        trial.ids,
        first.ids.filter((id) => !excluded.has(id)),
      );
      const persists =
        trial.result === "stable" &&
        first.result === "stable" &&
        trial.cells.every((c, j) => c.lead === first.cells[j].lead);
      return { a, b, ...trial, persists };
    });
  });
  return [{ fmt, group, repeated, specialTabs, tests }];
}
export function reconcile(a: ReturnType<typeof load>, b: ReturnType<typeof load>) {
  assert.notEqual(a.raw.plan.started, b.raw.plan.started, "The two runs must be different");
  assert.notEqual(a.receipt, b.receipt);
  assert.notEqual(a.attempts, b.attempts, "an identical attempt ledger is a replay, not a new measurement");
  assert.notEqual(a.events, b.events, "an identical event ledger is a replay, not a new measurement");
  const { summary, deltas } = compare(a.raw, b.raw, "reproduce");
  const hardware = (host: typeof a.raw.plan.host) => [host.cpu, host.logical, host.memoryGiB, host.release];
  const sameConfiguration = jsonHash(hardware(a.raw.plan.host)) === jsonHash(hardware(b.raw.plan.host));
  const key = (r: { id: string; engine: string; round: number }) => [r.id, r.engine, r.round].join("/");
  const byRun = (rows: FileRow[]) => new Map(rows.map((v) => [key(v), v]));
  const left = byRun(a.files),
    right = byRun(b.files);
  const timings = deltas.flatMap((d) => {
    if (!d.key.endsWith("-ms") || d.within === true) return [];
    const x = left.get(key(d))!,
      y = right.get(key(d))!;
    const value = (row: FileRow) => {
      const p = row.points[d.key];
      return {
        start: row.start,
        end: row.end,
        state: p.state,
        reason: p.reason,
        median: p.value,
        mad: p.spread ?? null,
      };
    };
    const [stage, event] = d.key.split("-") as ["fresh" | "warm", "first" | "ready" | "callback"];
    const attempts = (run: typeof a, row: FileRow) =>
      run.raw.trials
        .slice(row.start - 1, row.end)
        .filter((t) => t.stage === stage)
        .map((t) => ({ index: t.index, ms: t.trace[event], status: t.trace.status, reason: t.trace.reason }));
    const available = d.before !== null && d.after !== null;
    const difference = available ? Math.abs(d.after! - d.before!) : null;
    const tolerance = available ? Math.max(32, Math.min(d.before!, d.after!) * 0.2) : null;
    if (available) assert(difference! > tolerance!);
    else assert.equal(d.within, null);
    const ar = attempts(a, x),
      br = attempts(b, y);
    const front = ar.flatMap((t) => (t.ms === null ? [] : [t.ms])),
      back = br.flatMap((t) => (t.ms === null ? [] : [t.ms]));
    const overlap = available
      ? Math.max(...front) >= Math.min(...back) && Math.max(...back) >= Math.min(...front)
      : null;
    return [
      {
        id: d.id,
        fmt: d.fmt,
        group: x.group,
        engine: d.engine,
        round: d.round,
        metric: d.key,
        kind: !available
          ? "missing"
          : !sameConfiguration
            ? "different-host"
            : overlap
              ? "trial-ranges-overlap"
              : "trial-ranges-disjoint",
        difference,
        tolerance,
        before: value(x),
        after: value(y),
        firstTrials: ar,
        repeatTrials: br,
      },
    ];
  });
  assert.equal(timings.length, summary.timeOver + summary.timeUnavailable);
  const changes = summary.changes.map((v) => {
    const x = a.raw.trials[v.index - 1],
      y = b.raw.trials[v.index - 1];
    const events = v.events.map((k) => ({ key: k, before: x.trace[k], after: y.trace[k] }));
    const measures = v.measures.map((k) => {
      const q = x.q![k],
        t = y.q![k];
      return {
        key: k,
        before: q.value,
        after: t.value,
        beforeState: q.state,
        afterState: t.state,
        detailsOnly: q.state === t.state && q.value === t.value,
      };
    });
    return { ...v, events, measures };
  });
  const extra = a.raw.trials.flatMap((x, i) => {
    const y = b.raw.trials[i];
    const collected = (v: typeof x) => [v.trace.visible, v.coverage ?? null];
    if (jsonHash(collected(x)) === jsonHash(collected(y))) return [];
    return [
      {
        id: x.id,
        index: x.index,
        engine: x.engine,
        round: x.round,
        stage: x.stage,
        before: collected(x),
        after: collected(y),
      },
    ];
  });
  const sourceChecks = [a, b].map((r) =>
    r.summary.sections.flatMap((s) => sourceSensitivity(s, r.files, r.raw.refs)),
  );
  for (const [i, run] of [a, b].entries()) {
    if (sourceChecks[i].length) verifyStatistics(run, sourceChecks[i]);
  }
  const mergedProblems = new Set(
    [...a.raw.trials, ...b.raw.trials].filter((t) => t.trace.status === "tool").map((t) => t.id),
  );
  const references = new Set([
    ...summary.readers,
    ...a.summary.audit.conflicts,
    ...b.summary.audit.conflicts,
  ]);
  const accepted: Decisions["accepted"] = [],
    withdrawn: Decisions["withdrawn"] = [],
    insufficient: Decisions["insufficient"] = [];
  const status = ({ sections }: typeof a.summary, format: string, group: string) =>
    sections.find((x) => x.fmt === format && x.group === group)!;
  for (const s of a.summary.sections) {
    const repeat = status(b.summary, s.fmt, s.group);
    const ids = new Set(a.files.filter((r) => r.fmt === s.fmt && r.group === s.group).map((r) => r.id));
    for (const pair of s.sensitivity) {
      const other = repeat.sensitivity.find((p) => p.a === pair.a && p.b === pair.b)!;
      const involved = (r: { id: string; engine: string }) =>
        ids.has(r.id) && (r.engine === pair.a || r.engine === pair.b);
      const failures = changes.filter(involved).map((r) => r.index);
      const refGaps = [...ids].filter((id) => references.has(id));
      const tool = [...ids].filter((id) => mergedProblems.has(id));
      const extraIds = [...new Set(extra.filter(involved).map((x) => x.id))];
      for (const m of pair.tests) {
        const n = other.tests.find((v) => v.key === m.key)!;
        const label = {
          fmt: s.fmt,
          group: s.group,
          a: pair.a,
          b: pair.b,
          key: m.key,
          n: m.n,
          repeatN: n.n,
          first: m.result,
          second: n.result,
          firstReversal: m.reversal,
          secondReversal: n.reversal,
        };
        if (m.result !== "stable" && n.result !== "stable") {
          insufficient.push(label);
          continue;
        }
        const reasons: string[] = [];
        const time = m.key.endsWith("-ms");
        const outside = timings.filter(
          (r) => time && r.metric === m.key && involved(r) && m.ids.includes(r.id),
        );
        if (m.result !== "stable" || n.result !== "stable") reasons.push("not-stable-in-both");
        if (jsonHash(m.ids) !== jsonHash(n.ids)) reasons.push("different-paired-populations");
        if (!m.cells.every((v, i) => v.lead === n.cells[i]?.lead)) reasons.push("direction-changed");
        if (time && !sameConfiguration) reasons.push("different-host");
        if (outside.length) reasons.push("timing-outside-or-unavailable");
        if (tool.length) reasons.push("tool-gap");
        if (refGaps.length) reasons.push("reference");
        if (failures.length) reasons.push("fixed-observation-changed");
        if (extraIds.length) reasons.push("auxiliary-coverage-changed");
        const probes = sourceChecks.flatMap((groups) =>
          groups.filter((c) => c.fmt === s.fmt && c.group === s.group),
        );
        if (probes.length) {
          const cut = probes.map((c) =>
            c.tests.find((t) => t.a === pair.a && t.b === pair.b && t.key === m.key)!,
          );
          if (
            cut.length !== 2 ||
            cut.some((t) => !t.persists) ||
            jsonHash(cut[0].ids) !== jsonHash(cut[1].ids)
          )
            reasons.push(probes.some((c) => c.specialTabs.length) ? "tab-scope" : "repeated-fields");
        }
        if (reasons.length) {
          withdrawn.push({
            ...label,
            reasons,
            tool,
            refGaps,
            failures,
            extraIds,
            outside: [...new Set(outside.map((r) => r.id))],
          });
        } else {
          const value = (c: typeof m.cells) =>
            c
              .filter((x) => x.key === m.key && x.scale === 1)
              .map((x): Effect => {
                assert(x.delta !== null && x.ci && x.ci.length === 2);
                return { round: x.round, delta: x.delta, ci: [x.ci[0], x.ci[1]] };
              });
          accepted.push({
            ...label,
            ids: m.ids,
            lead: m.cells[0].lead,
            firstEffect: value(m.cells),
            repeatEffect: value(n.cells),
          });
        }
      }
    }
  }
  const tally = (names: string[]) =>
    Object.fromEntries([...new Set(names)].sort().map((k) => [k, names.filter((n) => n === k).length]));
  const result = {
    suite: a.raw.plan.suite,
    freeze: a.raw.plan.freeze,
    first: a.receipt,
    repeat: b.receipt,
    attemptHashes: [a.attempts, b.attempts],
    eventHashes: [a.events, b.events],
    sameConfiguration,
    started: [a.raw.plan.started, b.raw.plan.started],
    unique: summary.unique,
    positions: summary.positions,
    changedAttempts: changes.length,
    changedIds: summary.affectedIds,
    auxiliaryDifferences: extra.length,
    changedReferences: summary.readers,
    within: summary.timeWithin,
    over: summary.timeOver,
    unavailable: summary.timeUnavailable,
    timingExclusions: tally(timings.map((v) => v.kind)),
    sourceChecks,
    deterministicDifferences: summary.deterministicDifferences,
    accepted,
    withdrawn,
    insufficient,
  };
  return { result, timings, changes, extra };
}

if (import.meta.main ?? (process.argv[1] && resolve(process.argv[1]) === import.meta.filename)) {
  const [before, after, dest] = process.argv.slice(2).map((x) => resolve(x));
  assert(before && after && dest, "node validation/reconcile.ts AUTHOR REVIEW OUTPUT");
  const { result, timings, changes, extra } = reconcile(load(before), load(after));
  const { accepted, withdrawn, insufficient } = result;
  mkdirSync(dest);
  const files = ["decision.json", "timing.jsonl", "observations.jsonl", "coverage.jsonl"];
  for (const [name, list] of [
    [files[1], timings],
    [files[2], changes],
    [files[3], extra],
  ] as const) {
    writeFileSync(join(dest, name), list.map((v) => JSON.stringify(v) + "\n").join(""), { flag: "wx" });
  }
  writeFileSync(join(dest, files[0]), JSON.stringify(result, null, 2) + "\n", { flag: "wx" });
  writeFileSync(join(dest, "sha256.json"), JSON.stringify(hashes(dest, files), null, 2) + "\n", {
    flag: "wx",
  });
  console.log(
    "Retained",
    accepted.length,
    "withdrawn",
    withdrawn.length,
    "no stable claim",
    insufficient.length,
    "observational differences",
    changes.length,
    "timing outside",
    result.over,
  );
}
