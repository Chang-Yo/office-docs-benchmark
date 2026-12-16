// Post-measurement sensitivity analysis. SCOPE.md was recorded before the field and confirm groups.
// This file cannot promote a result, change a point estimate, or write to any source record.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { excelDumpToCells } from "./harness/shared.ts";
import {
  declare,
  browserBuild,
  kitHash,
  launch,
  pageFor,
  install,
  measure,
  extractPage,
  selectSheet,
  bounded,
} from "./standard/browser.ts";
import { groupName } from "./standard/analysis.ts";
import { gradeGrid, gridOf } from "./standard/cells.ts";
import { fieldCache } from "./standard/field.ts";
import { digest, checked, nameOf, fileOf, inspect, read, save } from "./standard/input.ts";
import { profiles, loadSet, requirePublishedLibraries, verifyFrozen, type Trial } from "./standard/plan.ts";
import { loadRaw } from "./standard/run.ts";
import { truth } from "./standard/truth.ts";
import type { Reading } from "./standard/scores.ts";
import type { Decisions } from "./validation/overview.ts";

function addressCounts(q: Reading | undefined) {
  assert(q?.state === "measured");
  const { pass, total, value, detail } = q;
  assert(
    Number.isSafeInteger(pass) && Number.isSafeInteger(total) && pass >= 0 && pass <= total && total > 0,
  );
  assert.equal(value, pass / total);
  const seen = new Set<string>(),
    absent: string[] = [],
    different: string[] = [];
  for (const item of detail) {
    assert(item.got === "absent" || item.got === "different");
    for (const at of item.at.split(",")) {
      assert(/^1!(?:[A-Z]|A[A-X])(?:[1-9]\d?|1\d\d|200)$/.test(at) && !seen.has(at), at);
      seen.add(at);
      (item.got === "absent" ? absent : different).push(at.slice(2));
    }
  }
  assert.equal(pass + seen.size, total);
  return { pass, total, absent, different };
}

function range(t: Trial, key: string) {
  const { pass, total, absent, different } = addressCounts(t.q?.[key]);
  return {
    index: t.index,
    pass,
    total,
    absent: absent.length,
    different: different.length,
    lo: pass / total,
    hi: (pass + absent.length) / total,
  };
}
const eps = 1e-12;
const mean = (values: number[]) => values.reduce((s, n) => s + n, 0) / values.length;
function category(lead: string, rounds: { lo: number; hi: number }[]) {
  assert(lead === "A" || lead === "B");
  const min = Math.min(...rounds.map((r) => (lead === "A" ? r.lo : -r.hi)));
  return min <= eps ? "touches-zero" : min <= 0.03 + eps ? "touches-tolerance" : "beyond-tolerance";
}

export function bounds(author: string, review: string, comparison: string, freeze: string) {
  const rows = [];
  const keys = new Set(["literal", "literalWindow", "display", "displayWindow", "numberWindow"]);
  for (const config of ["multi", "single", "three", "more", "field", "confirm", "robust", "landing"]) {
    const folder = join(comparison, "decision-" + config);
    const path = join(folder, "decision.json");
    const expected = read<Record<string, string>>(join(folder, "sha256.json"));
    assert.equal(digest(readFileSync(path)), expected["decision.json"]);
    const report = read<Decisions>(path);
    const chosen = report.accepted.filter((t) => t.fmt === "xlsx" && !t.key.endsWith("-ms"));
    if (!chosen.length) continue;
    const byRole = [author, review].map((base) => {
      const { plan, trials } = loadRaw(join(base, config));
      assert.equal(plan.freeze, freeze);
      assert.equal(plan.purpose, "official");
      const lookup = new Map<string, Trial>();
      for (const t of trials) {
        if (t.stage !== "quality" || t.fmt !== "xlsx") continue;
        const name = [t.round, t.engine, t.id].join("/");
        assert(!lookup.has(name));
        lookup.set(name, t);
      }
      return { lookup, samples: plan.samples };
    });
    for (const { group, a, b, key, n, repeatN, ids, lead, firstEffect, repeatEffect } of chosen) {
      assert(keys.has(key), "review an additional Excel metric before reporting it: " + key);
      assert(n > 0 && n === repeatN && n === ids.length && n === new Set(ids).size);
      for (const { lookup, samples } of byRole) {
        const common = samples.filter(
          (s) =>
            s.fmt === "xlsx" &&
            groupName(s) === group &&
            [1, 2, 3].every((round) =>
              [a, b].every(
                (engine) => lookup.get([round, engine, s.id].join("/"))?.q?.[key]?.state === "measured",
              ),
            ),
        );
        assert.deepEqual(common.map((s) => s.id).sort(), [...ids].sort());
      }
      const rounds = [firstEffect, repeatEffect].flatMap((effects, i) => {
        assert.deepEqual(
          effects.map((t) => t.round),
          [1, 2, 3],
        );
        return effects.map(({ round, delta }) => {
          const files = ids.map((id) => {
            const get = (engine: string) => {
              const t = byRole[i].lookup.get([round, engine, id].join("/"));
              assert(t && t.trace.status === "ok");
              return range(t, key);
            };
            const first = get(a),
              second = get(b);
            assert.equal(first.total, second.total);
            return { id, a: first, b: second };
          });
          const observed = mean(files.map((t) => t.a.lo - t.b.lo));
          const lo = mean(files.map((t) => t.a.lo - t.b.hi)),
            hi = mean(files.map((t) => t.a.hi - t.b.lo));
          assert(Math.abs(delta - observed) < eps && lo <= observed + eps && hi >= observed - eps);
          assert(lead === "A" ? observed > 0 : observed < 0);
          return { role: i ? "review" : "author", round, delta, lo, hi, files };
        });
      });
      rows.push({ config, group, a, b, key, n, lead, category: category(lead, rounds), rounds });
    }
  }
  return { freeze, unit: "file", direction: "A-B", tolerance: 0.03, rows };
}

const selected = ["NX1444", "NX3887", "NX4838", "NX4887", "NX4914"];
const normalize = (s: string) => s.replace(/\r\n?/g, "\n").trim();
// Follow one live sheet, without changing either sample selection or scores.
async function scroll(cache: string, litePath: string, role: string, freeze: string) {
  const lite = resolve(litePath);
  const [lib] = declare("xlsx", ["office-lite"], lite);
  requirePublishedLibraries({ xlsx: [lib] });
  const { plan, trials } = loadRaw(join(role, "confirm"));
  assert.equal(plan.purpose, "official");
  assert.equal(plan.freeze, freeze);
  assert.equal(browserBuild(), kitHash);
  const viewport = profiles[0];
  assert.deepEqual(viewport, { width: 1280, height: 900 });
  const started = new Date().toISOString();
  const rows = [];
  const browser = await launch();
  try {
    for (const id of selected) {
      const s = loadSet("confirm").samples.find((t) => t.id === id);
      assert(s && s.fmt === "xlsx");
      const bytes = checked(fileOf(s, cache), s);
      await inspect(bytes, s.fmt, true);
      const ref = await truth(s, bytes, fieldCache(cache));
      const sheet = ref.source.sheets[0],
        dump = ref.sheets[0];
      const expected = new Map(
        excelDumpToCells(dump)
          .filter((c) => c.text !== "")
          .map((c) => [nameOf(c.row, c.col), normalize(c.text)]),
      );
      const trial = trials.filter(
        (t) => t.id === id && t.engine === "office-lite" && t.round === 1 && t.stage === "quality",
      );
      assert.equal(trial.length, 1);
      const original = addressCounts(trial[0].q?.display);
      const room = await pageFor(browser, viewport, lib, lite);
      const { page } = room;
      try {
        await bounded(install(page, lib, s.fmt, bytes, true), 60000, "install");
        const trace = await measure(room, lib, 60000);
        assert.equal(trace.status, "ok");
        const observe = () => bounded(extractPage(page, lib), 60000, "observe");
        let view = await observe();
        const initial = view.sheet;
        if (initial !== sheet.name) {
          assert(await selectSheet(page, lib, sheet.name));
          view = await observe();
        }
        assert.equal(view.sheet, sheet.name);
        const q = gradeGrid(sheet, gridOf(view, false), dump, initial, undefined, ref.anchors);
        const start = addressCounts(q.display);
        assert.equal(expected.size, start.total);
        const missing = new Set(start.absent);
        const pane = page.locator("#host .xl-scroll:visible");
        assert.equal(await pane.count(), 1);
        const positions = [];
        const status = new Map<string, boolean>();
        const conflicts = new Set<string>();
        const unconfirmed = new Set<string>();
        let stop = "40-positions";
        for (let pos = 0; pos < 40; pos++) {
          if (pos) {
            await pane.evaluate(async (el) => {
              el.scrollTop += Math.max(1, Math.floor(el.clientHeight * 0.75));
              for (let i = 0; i < 3; i++) await new Promise<void>((ok) => requestAnimationFrame(() => ok()));
            });
            view = await observe();
          }
          assert.equal(view.sheet, sheet.name);
          // For each recovered address require a unique column header at the physical left edge.
          const { top, max, last, aligned } = await pane.evaluate((el) => {
            const aligned: { address: string; value: string }[] = [];
            let last = 0;
            for (const table of el.querySelectorAll<HTMLTableElement>("table.xl-grid")) {
              const head = Array.from(table.tHead?.rows[0]?.cells ?? [])
                .slice(1)
                .map((h) => ({
                  name: h.textContent?.trim() ?? "",
                  rect: h.getBoundingClientRect(),
                }));
              for (const body of table.tBodies)
                for (const row of body.rows) {
                  const r = Number(row.querySelector("th.rowhead")?.textContent);
                  if (!Number.isInteger(r) || r < 1) continue;
                  last = Math.max(last, r);
                  if (r > 200) continue;
                  for (const cell of row.cells)
                    if (cell.tagName === "TD") {
                      const rect = cell.getBoundingClientRect();
                      if (rect.width <= 0 || rect.height <= 0) continue;
                      const candidates = head.filter(
                        (h) => h.rect.width > 0 && Math.abs(h.rect.left - rect.left) <= 1,
                      );
                      if (candidates.length === 1 && /^(?:[A-Z]|A[A-X])$/.test(candidates[0].name)) {
                        const copy = cell.cloneNode(true) as HTMLElement;
                        for (const br of copy.querySelectorAll("br")) br.replaceWith("\n");
                        aligned.push({ address: candidates[0].name + r, value: copy.textContent ?? "" });
                      }
                    }
                }
            }
            return { top: el.scrollTop, max: Math.max(0, el.scrollHeight - el.clientHeight), last, aligned };
          });
          const same: string[] = [],
            different: string[] = [];
          const seen = new Set<string>();
          for (const c of view.cells) {
            const at = nameOf(c.row, c.col);
            if (!missing.has(at)) continue;
            assert(expected.has(at) && !seen.has(at));
            seen.add(at);
            const physical = aligned.filter((k) => k.address === at);
            if (physical.length !== 1 || normalize(physical[0].value) !== normalize(c.text)) {
              unconfirmed.add(at);
              continue;
            }
            const match = normalize(c.text) === expected.get(at);
            if (!status.has(at)) {
              (match ? same : different).push(at);
              status.set(at, match);
            } else if (status.get(at) !== match) conflicts.add(at);
          }
          if (!pos) assert(top === 0 && !seen.size);
          positions.push({ top, max, last, same, different });
          if (last >= 200) {
            stop = "row-200";
            break;
          }
          if (top + 1 >= max) {
            stop = "end";
            break;
          }
          if (pos && top <= positions[pos - 1].top) {
            stop = "no-progress";
            break;
          }
        }
        const unresolved = start.absent.filter((at) => !status.has(at));
        const same = [...status.values()].filter(Boolean).length;
        const matchesFirst = JSON.stringify(start) === JSON.stringify(original);
        rows.push({
          id,
          sha256: s.sha256,
          index: trial[0].index,
          matchesFirst,
          start,
          positions,
          stop,
          same,
          different: status.size - same,
          unresolved,
          conflicts: [...conflicts],
          unconfirmed: [...unconfirmed],
          stats: room.stats(),
        });
        console.log(id, matchesFirst, start.absent.length, same, status.size - same, unresolved.length, stop);
      } finally {
        await room.context.close();
      }
    }
  } finally {
    await browser.close();
  }
  assert.equal(browserBuild(true), kitHash);
  return { freeze, lib, started, finished: new Date().toISOString(), viewport, rows };
}

if (import.meta.main) {
  const [mode, x, y, z, out, ...more] = process.argv.slice(2);
  assert(
    (mode === "bounds" || mode === "scroll") && x && y && z && out && !more.length && !existsSync(out),
    "node scope.ts bounds AUTHOR REVIEW COMPARISON NEW.json | node scope.ts scroll CACHE OFFICE_LITE_PACKAGE AUTHOR NEW.json",
  );
  const example: Reading = {
    state: "measured",
    pass: 1,
    total: 4,
    value: 0.25,
    detail: [
      { expected: "display", got: "absent", at: "1!A3,1!B3" },
      { expected: "display", got: "different", at: "1!AX200" },
    ],
  };
  assert.deepEqual(addressCounts(example), { pass: 1, total: 4, absent: ["A3", "B3"], different: ["AX200"] });
  assert.throws(() =>
    addressCounts({
      ...example,
      detail: [example.detail[0], { expected: "display", got: "absent", at: "1!A3" }],
    }),
  );
  assert.throws(() => addressCounts({ ...example, detail: example.detail.slice(1) }));
  assert.equal(category("A", [{ lo: 0, hi: 0.2 }]), "touches-zero");
  assert.equal(category("B", [{ lo: -0.4, hi: -0.03 }]), "touches-tolerance");
  assert.equal(category("B", [{ lo: -0.4, hi: -0.031 }]), "beyond-tolerance");
  const freeze = verifyFrozen();
  const result = mode === "bounds" ? bounds(x, y, z, freeze) : await scroll(x, y, z, freeze);
  assert.equal(verifyFrozen(), freeze);
  save(out, result);
  console.log(mode, result.rows.length);
}
