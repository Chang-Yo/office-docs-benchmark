// Independent checks for the ordinary and sensitivity intervals. No production scoring helpers.
import { strict as assert } from "node:assert";
import type { Findings } from "../standard/analysis.ts";
import type { sourceSensitivity } from "./reconcile.ts";

export function verifyStatistics(
  { files, summary }: Findings,
  cuts: ReturnType<typeof sourceSensitivity> = [],
) {
  // Generate the declared sample indices with unsigned integer arithmetic.
  // One index always selects both participants of one file. All equal sample sizes reuse the same draw.
  const draws = new Map<number, Uint16Array>();
  let verifiedIntervals = 0;
  function checkInterval(values: number[], ci: number[] | null) {
    if (values.length < 2) {
      assert.equal(ci, null);
      return;
    }
    assert(ci && ci.length === 2);
    const n = values.length;
    let slots = draws.get(n);
    if (!slots) {
      assert(n <= 65536);
      slots = new Uint16Array(n * 2000);
      let bits = 0x1304b9efn;
      const range = 1n << 32n;
      for (let pos = 0; pos < slots.length; pos++) {
        bits ^= (bits * 8192n) % range;
        bits ^= bits / 131072n;
        bits ^= (bits * 32n) % range;
        slots[pos] = Number((bits * BigInt(n)) / range);
      }
      draws.set(n, slots);
    }
    const means = new Float64Array(2000);
    for (let i = 0, slot = 0; i < means.length; i++) {
      let sum = 0;
      for (let j = 0; j < n; j++) sum += values[slots[slot++]];
      means[i] = sum / n;
    }
    means.sort();
    assert.deepEqual(ci, [means[49], means[1949]], "paired interval disagrees with integer sampling");
    verifiedIntervals++;
  }
  let verifiedStability = 0;
  const at = new Map(files.map((f) => [[f.id, f.engine, f.round].join("/"), f.points]));
  const cells = (id: string, engine: string, round: number) => at.get([id, engine, round].join("/"))!;
  const diff = (id: string, round: number, a: string, b: string, key: string) => {
    const x = cells(id, a, round)[key].value;
    const y = cells(id, b, round)[key].value;
    return x === null || y === null
      ? null
      : { change: x - y, band: key.endsWith("-ms") ? Math.max(32, Math.min(x, y) / 5) : 0.02 };
  };
  for (const section of summary.sections) {
    const ids = [
      ...new Set(files.filter((f) => f.fmt === section.fmt && f.group === section.group).map((f) => f.id)),
    ].sort();
    const rounds = section.measures.map((m) => m.round);
    const participants = section.measures[0].engines.map((e) => e.name);
    const allPairs = participants.flatMap((a, i) => participants.slice(i + 1).map((b) => [a, b]));
    for (const run of section.measures) {
      assert.deepEqual(
        run.pairs.map(({ a, b }) => [a, b]),
        allPairs,
      );
      for (const { a, b, metrics } of run.pairs) {
        assert.deepEqual(metrics.map((m) => m.key).sort(), Object.keys(run.engines[0].metrics).sort());
        for (const m of metrics) {
          const v = ids.flatMap((id) => {
            const pair = diff(id, run.round, a, b, m.key);
            return pair ? [pair.change] : [];
          });
          checkInterval(v, m.ci);
        }
      }
    }
    if (section.main === "complete") {
      assert.deepEqual(rounds, [1]);
      assert.equal(section.sensitivity.length, 0);
      continue;
    }
    assert.deepEqual(rounds, [1, 2, 3]);
    assert.deepEqual(
      section.sensitivity.map(({ a, b }) => [a, b]),
      allPairs,
    );
    const required = new Set([
      section.main,
      "fresh-callback-ms",
      "fresh-first-ms",
      "fresh-ready-ms",
      "warm-callback-ms",
      "warm-first-ms",
      "warm-ready-ms",
      ...(section.fmt === "xlsx"
        ? ["numberWindow", "display", "literal"]
        : ["characters", "adjacent", "ordered", "layout1", "crop20", "picture"]),
    ]);
    const cut = cuts.find((c) => c.fmt === section.fmt && c.group === section.group);
    for (const { a, b, tests } of section.sensitivity) {
      const checkConditions = (checks: typeof tests, population: string[]) => {
        assert.deepEqual(checks.map((t) => t.key).sort(), [...required].sort());
        for (const test of checks) {
          const index = test.key;
          const variants =
            index === "layout1"
              ? ["layout1", "layout3"]
              : index === "pixels40"
                ? ["pixels20", "pixels40", "pixels60"]
                : index === "crop20"
                  ? ["crop10", "crop20", "crop30"]
                  : [index];
          const common = population.filter((id) =>
            rounds.every((r) => variants.every((k) => diff(id, r, a, b, k) !== null)),
          );
          assert.equal(test.n, common.length);
          assert.deepEqual(test.ids, common);
          const settings = rounds.flatMap((r) =>
            variants.flatMap((k) => (k === index ? [0.5, 1, 1.5] : [1]).map((s) => [r, k, s].join("/"))),
          );
          assert.deepEqual(
            test.cells.map((c) => [c.round, c.key, c.scale].join("/")).sort(),
            settings.sort(),
          );
          const observed = new Set<string>();
          let allClear = true;
          for (const c of test.cells) {
            const pairs = common.map((id) => diff(id, c.round, a, b, c.key)!);
            const vs = pairs.map((p) => p.change);
            const sum = vs.reduce((n, x) => n + x, 0);
            const band = pairs.reduce((n, p) => n + p.band * c.scale, 0);
            const delta = vs.length ? sum / vs.length : null;
            assert.equal(c.delta, delta);
            checkInterval(vs, c.ci);
            const low = c.key.endsWith("-ms") || /^pixels(20|40|60)$/.test(c.key);
            const lead =
              delta === null
                ? "none"
                : Math.abs(delta) <= band / vs.length + 1e-12
                  ? "close"
                  : (low && delta < 0) || (!low && delta > 0)
                    ? "A"
                    : "B";
            assert.equal(c.lead, lead, "unexpected direction");
            observed.add(lead);
            const clear =
              vs.length >= 5 &&
              (lead === "A" || lead === "B") &&
              c.ci !== null &&
              (c.ci[0] > 0 || c.ci[1] < 0);
            assert.equal(c.clear, clear);
            if (!clear) allClear = false;
          }
          assert.equal(test.reversal, observed.has("A") && observed.has("B"));
          const expected =
            common.length < 5
              ? "insufficient"
              : observed.size > 1
                ? "conditional"
                : allClear
                  ? "stable"
                  : "insufficient";
          assert.equal(test.result, expected);
          verifiedStability++;
        }
      };
      checkConditions(tests, ids);
      if (cut) {
        const omitted = new Set([...cut.repeated.flat(), ...cut.specialTabs]);
        const alternative = cut.tests.filter((t) => t.a === a && t.b === b);
        checkConditions(
          alternative,
          ids.filter((id) => !omitted.has(id)),
        );
        for (const t of alternative) {
          const first = tests.find((v) => v.key === t.key)!;
          assert.equal(
            t.persists,
            first.result === "stable" && t.result === "stable" && t.cells[0].lead === first.cells[0].lead,
          );
        }
      }
    }
  }
  return { verifiedIntervals, verifiedStability };
}
