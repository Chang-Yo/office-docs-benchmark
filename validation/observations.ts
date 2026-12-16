// Supplementary checks for the frozen collector. No third-party documents or run results are read.
import { strict as assert } from "node:assert";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { PNG } from "pngjs";
import {
  declare,
  extractPage,
  install,
  launch,
  measure,
  pageFor,
  reset,
  selectSheet,
  type Declaration,
} from "../standard/browser.ts";
import { emptySource, save, nameOf, type Sheet } from "../standard/input.ts";
import { verifyFrozen, requirePublishedLibraries } from "../standard/plan.ts";
import { canvasGrid } from "../standard/cells.ts";
import { grade, type Truth } from "../standard/truth.ts";
import { snapshot } from "../standard/run.ts";
import { decodedPictures } from "../standard/visual.ts";
import type { ExcelDump } from "../harness/shared.ts";

assert(process.argv[2], "node validation/observations.ts OUTPUT");
const out = resolve(process.argv[2]);
mkdirSync(out);
const freeze = verifyFrozen();
const [d] = declare("xlsx", ["vue-office"]);
requirePublishedLibraries({ xlsx: [d] });
const browser = await launch();
const cases: unknown[] = [];
const tabs: unknown[] = [];
const started = new Date().toISOString();
try {
  const room = await pageFor(browser, { width: 1280, height: 900 }, d);
  const { page } = room;
  // install() registers the same Canvas observer as a real Excel quality attempt.
  // Replace only the workload. Hand-written addresses below never depend on a reconstructed grid.
  await install(page, d, "xlsx", Buffer.alloc(0), true);
  const sheet: Sheet = {
    name: "Ledger",
    path: "",
    merges: [],
    hiddenCols: [],
    hiddenRows: [],
    outside: 0,
    cells: [
      { addr: "A1", raw: "Item", type: "str", style: 0, formula: false },
      { addr: "B1", raw: "Net", type: "inlineStr", style: 0, formula: false },
      { addr: "A2", raw: "Rail", type: "s", style: 0, formula: false },
      { addr: "B2", raw: "-12", type: "n", style: 0, formula: false },
    ],
  };
  const dump: ExcelDump = {
    sheet: "Ledger",
    beyondArea: false,
    hiddenCols: [],
    hiddenRows: [],
    seconds: 0,
    merges: [],
    cells: ["Item", "Net", "Rail", "-12.00"].map((text, i) => ({
      r: i >= 2 ? 1 : 0,
      c: i % 2,
      text,
      h: -4108,
      v: -4108,
      kind: i === 3 ? "number" : "text",
      wrap: false,
      merge: null,
    })),
  };
  const ref: Truth = {
    fmt: "xlsx",
    source: { ...emptySource(), sheets: [sheet] },
    office: true,
    sheets: [dump],
    tables: [],
    headers: [],
    tokens: [],
    ratios: [],
    pics: [],
  };
  // B2 is the only numeric cell and the only negative. The negative metric checks the text.
  const expectations: [string, number | null, number | null, number | null, number | null][] = [
    ["original", 4, 1, 3, 1],
    ["translated", 4, 1, 3, 1],
    ["scaled", 4, 1, 3, 1],
    ["repainted", 4, 1, 3, 1],
    ["unsigned", 3, 0, 3, 0],
    ["fraction", 3, 1, 3, 0],
    ["swapped", 2, 0, 2, 0],
    ["cut", null, null, null, null],
    ["unlabelled", null, null, null, null],
    ["wrong-label", null, null, null, null],
    ["reversed", null, null, null, null],
  ];
  for (const [kind, display, number, literal, negativeText] of expectations) {
    await reset(page);
    await page.evaluate((which) => {
      const w = window as unknown as { odbTask: () => Promise<void> };
      w.odbTask = async () => {
        const host = document.querySelector<HTMLElement>("#host")!;
        host.innerHTML =
          '<div class="x-spreadsheet-bottombar"><ul class="x-spreadsheet-menu"><li>+</li><li class="active">Ledger</li></ul></div>';
        const canvas = document.createElement("canvas");
        canvas.className = "x-spreadsheet-table";
        canvas.width = 470;
        canvas.height = 220;
        host.appendChild(canvas);
        const c = canvas.getContext("2d")!;
        c.fillStyle = "white";
        c.fillRect(0, 0, 470, 220);
        if (which === "translated") c.translate(14, 11);
        if (which === "scaled") c.scale(1.3, 1.3);
        c.fillStyle = "#151515";
        c.font = "14px Arial";
        c.textAlign = "center";
        c.textBaseline = "middle";
        function draw(text: string, x: number, y: number, broken = false) {
          c.save();
          c.beginPath();
          c.rect(x - 49, y - 17, 98, 34);
          c.clip();
          c.fillText(text, x + (broken ? 83 : 0), y);
          c.restore();
        }
        function paint(early: boolean) {
          draw(early ? "Previous" : "Item", 90, 50);
          draw("Net", 190, 50);
          const label = which === "swapped" ? "-12.00" : "Rail";
          draw(label, 90, 86);
          draw(
            early
              ? "300"
              : which === "unsigned"
                ? "12.00"
                : which === "fraction"
                  ? "-12.0"
                  : which === "swapped"
                    ? "Rail"
                    : "-12.00",
            190,
            86,
            which === "cut",
          );
          c.fillText("1", 20, 50);
          c.fillText("2", 20, 86);
          if (which !== "unlabelled") {
            c.fillText(which === "wrong-label" ? "C" : "A", 90, 15);
            c.fillText(which === "reversed" ? "A" : "B", 190, 15);
          }
        }
        if (which === "repainted") paint(true);
        paint(false);
      };
    }, kind);
    const trace = await measure(room, d, 4000);
    assert.equal(trace.status, "ok", kind);
    const seen = await extractPage(page, d);
    const grid = canvasGrid(seen.draws);
    const readback = Object.fromEntries(grid.cells.map((c) => [nameOf(c.row, c.col), c.text]));
    const { q, coverage } = await grade(page, d, ref);
    if (display === 4) assert.deepEqual(readback, { A1: "Item", B1: "Net", A2: "Rail", B2: "-12.00" });
    for (const [metric, expected, total] of [
      ["displayWindow", display, 4],
      ["display", display, 4],
      ["numberWindow", number, 1],
      ["number", number, 1],
      ["negative", negativeText, 1],
      ["numberText", negativeText, 1],
      ["numberTextWindow", negativeText, 1],
      ["literal", literal, 3],
      ["literalWindow", literal, 3],
    ] as const) {
      const got = q[metric];
      if (expected === null) assert.equal(got.state, "unmeasurable", kind + " " + metric);
      else {
        assert(got.state === "measured", kind + " " + metric);
        assert.deepEqual([got.pass, got.total], [expected, total], kind + " " + metric);
      }
    }
    assert.equal(q.numberTextWindow.value, display === null ? null : display === 4 ? 1 : 0);
    assert.equal(q.numberText.value, q.numberTextWindow.value);
    for (const key of ["horizontal", "vertical", "alignment", "wrap"])
      assert.equal(q[key].state, "unmeasurable");
    cases.push({ kind, expected: { display, number, literal, negativeText }, readback, trace, coverage, q });
    if (kind === "original") {
      const name = " Ledger ";
      await page.evaluate((value) => {
        document.querySelector("#host li.active")!.textContent = value;
      }, name);
      const exact = await grade(page, d, {
        ...ref,
        source: { ...ref.source, sheets: [{ ...sheet, name }] },
        sheets: [{ ...dump, sheet: name }],
      });
      const different = await grade(page, d, ref);
      assert.equal(exact.coverage.initialMatch, true);
      assert.equal(different.coverage.initialMatch, false);
      await page.evaluate(() => document.querySelector("#host li.active")!.classList.remove("active"));
      const unknown = await grade(page, d, ref);
      assert.equal(unknown.q.initialSheet.state, "unmeasurable");
      assert.equal(unknown.coverage.initialMatch, undefined);
      const values = [
        exact.q.initialSheet.value,
        exact.q.displayWindow.value,
        different.q.initialSheet.value,
        different.q.displayWindow.state,
        unknown.q.initialSheet.state,
      ];
      assert.deepEqual(values, [1, 1, 0, "unmeasurable", "unmeasurable"]);
      tabs.push({ kind: "spaced-grid", values });
    }
  }
  // These are hand-made tab strips. No actual third-party library or optional
  // package participates in the following exact-name and ambiguity controls.
  for (const code of ["vue-office", "office-lite", "sheetjs"]) {
    const model: Declaration = {
      ...d,
      name: code,
      code,
      selector: code === "vue-office" ? d.selector : "table",
      mode: code === "vue-office" ? "canvas" : "cells",
    };
    const labels = ["Chart", " Ledger", "Ledger ", "Ledger"];
    for (const ambiguous of [false, true]) {
      await reset(page);
      await page.evaluate(
        ({ code, titles }) => {
          const host = document.getElementById("host")!;
          const w = window as unknown as {
            tabs: string[];
            sheetName: string;
            sheet: (i: number) => Promise<void>;
          };
          const selected = code === "office-lite" ? "on" : "active";
          const api = code === "sheetjs";
          w.tabs = titles;
          if (code === "office-lite") host.innerHTML = '<div class="xl-tabs"></div>';
          if (code === "vue-office")
            host.innerHTML =
              '<div class="x-spreadsheet-bottombar"><ul class="x-spreadsheet-menu"><li>+</li></ul></div>';
          const pane = host.querySelector(".xl-tabs,.x-spreadsheet-menu");
          const items = api
            ? []
            : titles.map((label, i) => {
                const e = document.createElement(code === "office-lite" ? "button" : "li");
                if (code === "office-lite") e.className = "xl-tab";
                e.textContent = label;
                e.onclick = () => {
                  void w.sheet(i);
                };
                pane!.append(e);
                return e;
              });
          w.sheet = async (i) => {
            w.sheetName = titles[i];
            items.forEach((e, j) => e.classList.toggle(selected, j === i));
          };
          return w.sheet(1);
        },
        { code, titles: ambiguous ? ["Chart", "Ledger", "Ledger"] : labels },
      );
      const read = async () => (await extractPage(page, model)).sheet;
      if (ambiguous) {
        const values = [await read(), await selectSheet(page, model, "Ledger")];
        assert.deepEqual(values, [null, false]);
        tabs.push({ kind: "duplicate", code, values });
      } else {
        const values = [await read()];
        for (const label of ["Ledger ", "Ledger", " Ledger"]) {
          assert.equal(await selectSheet(page, model, label), true);
          values.push(await read());
        }
        assert.equal(await selectSheet(page, model, " Ledger "), false);
        assert.deepEqual(values, [" Ledger", "Ledger ", "Ledger", " Ledger"]);
        tabs.push({ kind: "exact", code, values });
      }
    }
  }
  // The browser lays out equal-width columns. Check physical edges, not just another
  // copy of the collector's placement loop. A row entirely covered has no td at all.
  const geometry = await page.evaluate(async () => {
    const source = "/extract.js";
    const api: typeof import("../standard/extract.ts") = await import(source);
    const host = document.getElementById("host")!;
    const rule = { page: null, text: null, media: "table", grid: "table" };
    const ids = () => api.extractCells(host, rule).map((c) => [c.row, c.col, c.text]);
    const shapes = () => api.extractTableShapes(host, rule);
    const head = "<thead><tr><th></th><th>A</th><th>C</th><th>Z</th><th>AA</th></tr></thead>";
    host.innerHTML =
      "<table>" +
      head +
      "<tbody>" +
      '<tr><th class="rowhead">1</th><td colspan="4" rowspan="2">m</td></tr>' +
      '<tr><th class="rowhead">3</th></tr>' +
      '<tr><th class="rowhead">8</th><td>a</td><td>b</td><td>c</td><td>d</td></tr></tbody></table>';
    const sparse = ids();
    const merge = api.extractCells(host, rule)[0].merge;
    host.innerHTML =
      '<table><tbody><tr><td rowspan="0">a</td><td>b</td></tr>' +
      "<tr><td>c</td></tr></tbody><tbody><tr><td>d</td><td>e</td></tr></tbody></table>";
    const groups = { cells: ids(), shapes: shapes() };
    host.innerHTML =
      '<table><tbody><tr><td rowspan="3">a</td><td>b</td><td rowspan="2">c</td></tr>' +
      "<tr><td>d</td></tr><tr><td>e</td><td>f</td></tr><tr><td>g</td></tr></tbody></table>";
    const staggered = { cells: ids(), shapes: shapes() };
    host.innerHTML =
      '<table><tbody><tr><td colspan="2" rowspan="5">a</td></tr><tr></tr></tbody>' +
      "<tbody><tr><td>b</td><td>c</td></tr></tbody></table>";
    const bounded = { cells: ids(), shapes: shapes() };
    let tables = 0,
      cells = 0,
      edges = 0;
    for (const header of [false, true])
      for (let first = 0; first < 8; first++)
        for (let width = 1; width <= 8 - first; width++)
          for (let height = 2; height <= 4; height++) {
            const table = document.createElement("table");
            const cols = 8 + Number(header);
            table.style.cssText =
              "table-layout:fixed;border-spacing:0;padding:0;margin:0;border:0;width:" + cols * 32 + "px";
            table.innerHTML =
              "<colgroup>" + '<col style="width:32px">'.repeat(cols) + "</colgroup><tbody></tbody>";
            const expected: [number, number, number, number][] = [];
            for (let y = 0; y < 5; y++) {
              const tr = table.tBodies[0].insertRow();
              if (header) {
                const th = document.createElement("th");
                th.className = "rowhead";
                th.textContent = String(y + 1);
                tr.append(th);
              }
              for (let x = 0; x < 8; x++) {
                const start = x === first && y === 0;
                if (!start && y < height && x >= first && x < first + width) continue;
                const td = tr.insertCell();
                td.colSpan = start ? width : 1;
                td.rowSpan = start ? height : 1;
                td.textContent = String(8 * y + x);
                expected.push([y, x, td.colSpan, td.rowSpan]);
              }
            }
            host.replaceChildren(table);
            const dom = table.querySelectorAll("td"),
              out = api.extractCells(host, rule);
            if (out.length !== expected.length || dom.length !== expected.length) throw Error("cell count");
            const origin = table.getBoundingClientRect().left + (header ? 32 : 0);
            for (const [i, [row, col, w, h]] of expected.entries()) {
              const actual = out[i],
                rect = dom[i].getBoundingClientRect();
              if (Math.abs(rect.left - origin - col * 32) > 0.1 || Math.abs(rect.width - w * 32) > 0.1)
                throw Error("browser geometry");
              if (
                actual.col !== col ||
                actual.row !== row ||
                actual.text !== String(8 * row + col) ||
                (actual.merge?.cols.length ?? 1) !== w ||
                (actual.merge?.rows.length ?? 1) !== h
              )
                throw Error("wrong cell address " + tables + "/" + i);
              cells++;
              edges += 2;
            }
            tables++;
          }
    return { sparse, merge, groups, staggered, bounded, tables, cells, edges };
  });
  assert.deepEqual(geometry, {
    sparse: [
      [0, 0, "m"],
      [7, 0, "a"],
      [7, 2, "b"],
      [7, 25, "c"],
      [7, 26, "d"],
    ],
    merge: { rows: [0, 2], cols: [0, 2, 25, 26] },
    groups: {
      cells: [
        [0, 0, "a"],
        [0, 1, "b"],
        [1, 1, "c"],
        [2, 0, "d"],
        [2, 1, "e"],
      ],
      shapes: ["RS", "CS", "SS"],
    },
    staggered: {
      cells: [
        [0, 0, "a"],
        [0, 1, "b"],
        [0, 2, "c"],
        [1, 1, "d"],
        [2, 1, "e"],
        [2, 2, "f"],
        [3, 0, "g"],
      ],
      shapes: ["RSR", "CSC", "CSS", "S"],
    },
    bounded: {
      cells: [
        [0, 0, "a"],
        [2, 0, "b"],
        [2, 1, "c"],
      ],
      shapes: ["R-", "CC", "SS"],
    },
    tables: 216,
    cells: 6696,
    edges: 13392,
  });
  const png = (count: number, delta: number) => {
    const img = new PNG({ width: 32, height: 32 });
    img.data.fill(255);
    for (let i = 0; i < count; i++) img.data[i * 4] = 255 - delta;
    return "data:image/png;base64," + PNG.sync.write(img).toString("base64");
  };
  const reference = png(0, 0);
  for (const [changed, difference, pass] of [
    [204, 41, 1],
    [205, 41, 0],
    [1024, 40, 1],
    [1024, 41, 0],
    [0, 0, 1],
  ]) {
    await page.evaluate(
      async (src) => {
        const host = document.querySelector<HTMLElement>("#host")!;
        host.innerHTML = '<div class="picture"></div>';
        const img = document.createElement("img");
        img.src = src;
        host.firstChild!.appendChild(img);
        await img.decode();
      },
      png(changed, difference),
    );
    const value = await decodedPictures(page, ".picture", [reference]);
    assert.equal(value.value, pass);
    cases.push({ kind: "bitmap", changed, difference, pass, value });
  }
  const contrast = [];
  await reset(page);
  for (const [x, y, red, corner, full] of [
    [10, 10, 235, 0, 0],
    [10, 10, 234, 100, 100],
    [795, 595, 0, 25, 100],
    [800, 600, 0, 0, 100],
  ]) {
    await page.evaluate(
      ({ x, y, red }) => {
        const host = document.getElementById("host")!;
        host.style.background = "#fff";
        const box = document.createElement("div");
        box.style.cssText =
          "position:absolute;width:10px;height:10px;left:" +
          x +
          "px;top:" +
          y +
          "px;background:rgb(" +
          red +
          ",255,255)";
        host.replaceChildren(box);
      },
      { x, y, red },
    );
    const counts = await snapshot(room);
    assert.deepEqual(counts, { ink: corner, viewportInk: full });
    contrast.push({ x, y, red, ...counts });
  }
  await room.context.close();
  assert.equal(verifyFrozen(), freeze);
  save(join(out, "observations.json"), {
    freeze,
    started,
    finished: new Date().toISOString(),
    browser: browser.version(),
    cases,
    geometry,
    tabs,
    contrast,
  });
  console.log(
    "PASS",
    expectations.length,
    "canvas controls,",
    cases.length - expectations.length,
    "bitmap boundaries",
    tabs.length,
    "tab observations",
    contrast.length,
    "viewport boundaries,",
    geometry.tables,
    "grid layouts,",
    geometry.cells,
    "addresses",
  );
} finally {
  await browser.close();
}
