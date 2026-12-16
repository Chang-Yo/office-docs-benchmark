// Post-measurement check. Only the five completed configurations overlap.
// This cannot modify a score or turn a withdrawn experiment into a replication.
import { strict as assert } from "node:assert";
import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { digest } from "./standard/input.ts";
import { type Trial, loadSet, schedule, verifyFrozen, requirePublishedLibraries } from "./standard/plan.ts";
import { loadRaw } from "./standard/run.ts";
import type { Reading } from "./standard/scores.ts";

const [withdrawn, first, repeat, target, ...extra] = process.argv.slice(2);
assert(
  withdrawn && first && repeat && target && !extra.length,
  "node corrections.ts withdrawn author review NEW.json",
);
assert.equal(new Set([withdrawn, first, repeat].map((dir) => resolve(dir))).size, 3);
const previous = "32e1ad54add9361f046584429c2e6fc876cc06c4b2c793eca369b925e1f4abda";
const current = verifyFrozen();
const groups = [
  ["multi", "core", 2430],
  ["single", "core", 1215],
  ["three", "core", 3645],
  ["more", "online", 4617],
  ["field", "field", 15552],
] as const;
function signature(q: Reading) {
  return q.state === "measured" ? [q.state, q.pass, q.total] : [q.state, q.reason];
}
function measurements(t: Trial) {
  const { status, reason, visible, units, broken, denied, uncaught } = t.trace;
  return { status, reason, visible, units, broken, denied, uncaught };
}
function locate(t: Trial) {
  return { id: t.id, line: t.index, engine: t.engine, round: t.round, stage: t.stage };
}
function countRegions(rows: Trial[]) {
  const quality = rows.filter((t) => t.stage === "quality" && t.trace.status === "ok");
  const observed = quality.filter(
    (t) => t.coverage?.ink !== undefined && t.coverage.viewportInk !== undefined,
  );
  const edge = observed.filter((t) => !t.coverage!.ink && t.coverage!.viewportInk);
  const empty = observed.filter((t) => !t.coverage!.viewportInk);
  return {
    qualityOk: quality.length,
    observed: observed.length,
    outsideCornerOnly: edge.map((t) => ({ ...locate(t), full: t.coverage!.viewportInk })),
    noContrast: empty.map(locate),
  };
}
function compare(before: Trial[], after: Trial[]) {
  assert.equal(before.length, after.length);
  const statuses = [],
    traces = [],
    different = [],
    focus = [];
  let quality = 0,
    entries = 0,
    gained = 0,
    lost = 0;
  for (const [i, x] of before.entries()) {
    const y = after[i];
    assert.deepEqual(locate(x), locate(y));
    if (x.trace.status !== y.trace.status || x.trace.reason !== y.trace.reason) statuses.push(x.index);
    if (JSON.stringify(measurements(x)) !== JSON.stringify(measurements(y))) traces.push(x.index);
    if (x.stage !== "quality") continue;
    quality++;
    assert(x.q && y.q);
    const keys = Object.keys(x.q).sort();
    assert.deepEqual(Object.keys(y.q).sort(), keys);
    const changed = [];
    for (const key of keys) {
      entries++;
      const a = signature(x.q[key]),
        b = signature(y.q[key]);
      if (JSON.stringify(a) === JSON.stringify(b)) continue;
      if (a[0] !== "measured" && b[0] === "measured") gained++;
      if (a[0] === "measured" && b[0] !== "measured") lost++;
      changed.push({ key, before: a, after: b });
    }
    if (changed.length) different.push({ ...locate(x), changed });
    if (["NX0189", "NX4456", "NX0679", "D060"].includes(x.id)) {
      const read = (t: Trial) => ({
        status: t.trace.status,
        corner: t.coverage?.ink ?? null,
        full: t.coverage?.viewportInk ?? null,
        grids: t.coverage?.grid?.map((v) => v.method),
        grid:
          t.fmt === "xlsx"
            ? Object.fromEntries(
                ["initialSheet", "displayWindow", "secondDisplay"].map((k) => [k, signature(t.q![k])]),
              )
            : undefined,
      });
      focus.push({ ...locate(x), before: read(x), after: read(y) });
    }
  }
  return {
    positions: after.length,
    quality,
    entries,
    statuses,
    traces,
    different,
    gained,
    lost,
    focus,
    changedEntries: different.reduce((n, v) => n + v.changed.length, 0),
    regions: countRegions(after),
  };
}
// The instrument changed. Compare shared fields, never wall times, image coordinates or free text.
const results = groups.map(([name, suite, size]) => {
  const runs = [withdrawn, first, repeat].map((dir, k) => {
    const { plan, trials } = loadRaw(join(dir, name));
    assert.equal(plan.freeze, k === 0 ? previous : current);
    assert.equal(plan.suite, suite);
    assert.equal(plan.purpose, "official");
    assert(!plan.privateReference);
    assert.deepEqual(plan.samples, loadSet(suite).samples);
    requirePublishedLibraries(plan.libraries);
    const expected = schedule(plan);
    assert.equal(expected.length, size);
    assert.equal(trials.length, size);
    for (const [i, { index, id, fmt, engine, round, slot, stage, trial }] of trials.entries())
      assert.deepEqual({ index, id, fmt, engine, round, slot, stage, trial }, expected[i]);
    const { started, host, freeze, ...shared } = plan;
    return { started, shared, browser: host.browserKit, trials };
  });
  const [old, author, review] = runs;
  assert.equal(new Set(runs.map((r) => r.started)).size, 3);
  for (const r of [author, review]) {
    assert.deepEqual(r.shared, old.shared);
    assert.equal(r.browser, old.browser);
  }
  return { name, author: compare(old.trials, author.trials), review: compare(old.trials, review.trials) };
});
const positions = results.reduce((n, r) => n + r.author.positions, 0);
assert.equal(positions, 27459);
const json = JSON.stringify({ previous, current, positions, results }, null, 2) + "\n";
writeFileSync(target, json, { flag: "wx" });
for (const r of results) {
  for (const side of ["author", "review"] as const) {
    const { entries, changedEntries, statuses, traces, gained, lost, regions } = r[side];
    console.log(
      JSON.stringify({
        name: r.name,
        side,
        entries,
        changedEntries,
        statusChanges: statuses.length,
        traceChanges: traces.length,
        gained,
        lost,
        outsideCornerOnly: regions.outsideCornerOnly.length,
        noContrast: regions.noContrast.length,
      }),
    );
  }
}
console.log("Shared positions per side", positions, "SHA-256", digest(json));
