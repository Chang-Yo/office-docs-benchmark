// Separate coordinate audit. No reference texts or renderer scores are retained.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import {
  declare,
  browserBuild,
  kitHash,
  launch,
  pageFor,
  install,
  measure,
  extractPage,
  bounded,
  type Declaration,
} from "../standard/browser.ts";
import { checked, fileOf, inspect, loadSelection, save, type Sample } from "../standard/input.ts";
import { prepare, profiles, requirePublishedLibraries, verifyFrozen } from "../standard/plan.ts";
import type { Browser } from "playwright-core";

export function gridSet() {
  const reserved = loadSelection("confirm").reserve;
  const check = loadSelection("grid");
  const candidates = ["Q1", "Q2", "Q3", "Q4"].flatMap((band) =>
    reserved.filter((s) => s.fmt === "xlsx" && s.band === band).slice(0, 8),
  );
  assert.equal(candidates.length, 32);
  const all = [...check.samples, ...check.excluded];
  assert.equal(all.length, 32);
  assert.equal(new Set(all.map((t) => t.id)).size, 32);
  for (const t of candidates) {
    const item = all.find((s) => s.id === t.id);
    assert(
      item &&
        item.sha256 === t.sha256 &&
        item.fmt === t.fmt &&
        item.source === t.source &&
        item.band === t.band,
    );
  }
  const eligible = check.samples;
  assert.equal(new Set(eligible.map((s) => s.sha256)).size, eligible.length);
  const seen = new Set(
    ["field", "confirm"].flatMap((n) => {
      const s = loadSelection(n);
      return [...s.samples, ...s.excluded].map((t) => t.sha256);
    }),
  );
  assert(eligible.length > 0 && eligible.every((s) => !seen.has(s.sha256) && s.group === "holdout"));
  const known = loadSelection("confirm").samples.find((s) => s.id === "NX1444")!;
  return { known, eligible };
}

async function examine(browser: Browser, s: Sample, bytes: Buffer, lib: Declaration, lite: string) {
  const room = await pageFor(browser, profiles[0], lib, lite);
  const { page } = room;
  const base = { id: s.id, sha256: s.sha256, band: s.band };
  try {
    await bounded(install(page, lib, s.fmt, bytes, true), 60000, "install");
    const trace = await measure(room, lib, 60000);
    if (trace.status !== "ok")
      return {
        ...base,
        status: trace.status,
        reason: trace.reason,
        checked: 0,
        unclear: 0,
        merged: 0,
        differences: [],
      };
    const { cells } = await bounded(extractPage(page, lib), 60000, "observe");
    const geometry = await page.evaluate((selector) => {
      const result: { addr: string; present: boolean }[] = [],
        anchors: string[] = [];
      let unclear = 0,
        merged = 0,
        nonempty = 0;
      for (const table of document.querySelectorAll<HTMLTableElement>(selector)) {
        const head = Array.from(table.tHead?.rows[0]?.cells ?? [])
          .slice(1)
          .map((e) => {
            const r = e.getBoundingClientRect();
            return { label: e.textContent?.trim() ?? "", left: r.left, width: r.width };
          });
        for (const body of table.tBodies)
          for (const tr of body.rows) {
            const h = tr.querySelector("th.rowhead");
            const number = Number(h?.textContent);
            if (number > 200) continue;
            const cells = Array.from(tr.cells).filter((t) => t.tagName === "TD");
            for (const e of cells) {
              const rect = e.getBoundingClientRect();
              const columns = head.filter((c) => c.width > 0 && Math.abs(rect.left - c.left) <= 1);
              if (!(
                Number.isInteger(number) &&
                number > 0 &&
                columns.length === 1 &&
                rect.width > 0 &&
                rect.height > 0 &&
                /^[A-Z]+$/.test(columns[0].label)
              )) {
                unclear++;
                continue;
              }
              const col = columns[0].label;
              if (!/^(?:[A-Z]|A[A-X])$/.test(col)) continue;
              const addr = col + number;
              result.push({ addr, present: !!e.textContent?.trim() });
              if (e.rowSpan > 1) merged++;
              if (e.textContent?.trim()) {
                nonempty++;
                if (number === 3 && /^[A-D]$/.test(col)) anchors.push(addr);
              }
            }
          }
      }
      return { result, unclear, merged, nonempty, anchors };
    }, lib.selector);
    const key = (c: { row: number; col: number }) =>
      (c.col < 26 ? "" : "A") + String.fromCharCode(65 + (c.col % 26)) + (c.row + 1);
    const counts = new Map<string, number>();
    const nonempty = new Set(cells.filter((c) => c.text.trim()).map(key));
    for (const c of cells) counts.set(key(c), (counts.get(key(c)) ?? 0) + 1);
    const differences: string[] = [];
    for (const { addr, present } of geometry.result) {
      if (present !== nonempty.has(addr)) differences.push(addr);
      const n = counts.get(addr) ?? 0;
      if (n <= 0) differences.push(addr);
      else counts.set(addr, n - 1);
    }
    // With ambiguous physical positions, unmatched observations could correspond to
    // those cells. Known missing addresses still count as disagreements.
    const extra = [...counts.entries()].flatMap(([addr, n]) => Array<string>(n).fill(addr));
    if (extra.length > geometry.unclear) differences.push(...extra);
    const regression =
      s.id === "NX1444"
        ? {
            physical: geometry.anchors.sort(),
            recorded: cells
              .filter((c) => c.row === 2 && c.col < 4 && c.text.trim())
              .map(key)
              .sort(),
          }
        : undefined;
    return {
      ...base,
      status: "ok",
      checked: geometry.result.length,
      unclear: geometry.unclear,
      merged: geometry.merged,
      nonempty: geometry.nonempty,
      reported: cells.length,
      extra: extra.length,
      differences: [...new Set(differences)],
      regression,
    };
  } finally {
    await room.context.close();
  }
}

if (import.meta.main) {
  const [cache, litePath, target] = process.argv.slice(2);
  assert(cache, "node --use-env-proxy validation/grid.ts CACHE [OFFICE_LITE_PACKAGE NEW_OUTPUT]");
  const freeze = verifyFrozen();
  const { known, eligible } = gridSet();
  if (!litePath) {
    await prepare([known, ...eligible], resolve(cache));
  } else {
    const lite = resolve(litePath);
    assert(target && !existsSync(target), "use a new output");
    const [lib] = declare("xlsx", ["office-lite"], lite);
    requirePublishedLibraries({ xlsx: [lib] });
    assert.equal(browserBuild(), kitHash);
    const rows = [];
    const started = new Date().toISOString();
    const browser = await launch();
    try {
      for (const s of [known, ...eligible]) {
        const bytes = checked(fileOf(s, cache), s);
        await inspect(bytes, s.fmt, true);
        const r = await examine(browser, s, bytes, lib, lite);
        rows.push(r);
        console.log(r.id, r.status, r.checked, r.unclear, r.differences.length);
      }
    } finally {
      await browser.close();
    }
    assert.equal(verifyFrozen(), freeze);
    assert.equal(browserBuild(true), kitHash);
    save(target, { freeze, lib, started, finished: new Date().toISOString(), rows });
    assert(
      rows.every((r) => !r.differences.length && r.status !== "tool"),
      "coordinate disagreement or tool error",
    );
    assert(
      rows.slice(1).some((r) => r.checked > 0),
      "no new comparisons",
    );
    const expected = ["A3", "B3", "C3", "D3"];
    assert("regression" in rows[0]);
    assert.deepEqual(rows[0].regression, { physical: expected, recorded: expected });
  }
}
