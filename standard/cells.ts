import { strict as assert } from "node:assert";
import {
  excelDumpToCells,
  alignmentParts,
  alignmentMatched,
  mergesMatched,
  cellTextMatched,
  type HAlign,
  type VAlign,
  type CellInfo,
  type ExcelDump,
} from "../harness/shared.ts";
import { nameOf, coord, spreadsheetText, type Sheet } from "./input.ts";
import type { Draw, Observation } from "./browser.ts";
import { displayNames, count, missing, na, type Quality, type Detail, type Reading } from "./scores.ts";

type Point = { key: number; pos: number };
function column(s: string) {
  let n = 0;
  for (const ch of s) n = 26 * n + ch.charCodeAt(0) - 64;
  return n - 1;
}
function increasing(points: Point[]) {
  return (
    points.length >= 2 &&
    points.every((p, i) => !i || (p.pos > points[i - 1].pos && p.key > points[i - 1].key))
  );
}
export type Grid = {
  cells: CellInfo[];
  bounds: [number, number];
  unmapped: number;
  method: "dom" | "canvas" | "unobserved";
};
export function canvasGrid(draws: Draw[]): Grid {
  const unavailable: Grid = { cells: [], bounds: [0, 0], unmapped: draws.length, method: "unobserved" };
  if (!draws.length || draws.length >= 30000) return unavailable;
  // Header runs follow the body. Only accept ordered numeric row and alphabetic column labels.
  let first = draws.length;
  while (
    first &&
    /^[A-Z]{1,2}$/.test(draws[first - 1].t) &&
    draws[first - 1].y === draws.at(-1)!.y &&
    draws[first - 1].a === "center"
  )
    first--;
  if (!first || first === draws.length) return unavailable;
  const cols = draws.slice(first).map((g) => ({ pos: g.x, key: column(g.t) }));
  let body = first;
  while (
    body &&
    /^[1-9]\d*$/.test(draws[body - 1].t) &&
    draws[body - 1].x === draws[first - 1].x &&
    draws[body - 1].a === "center"
  )
    body--;
  const rows = draws.slice(body, first).map((g) => ({ pos: g.y, key: Number(g.t) - 1 }));
  if (
    !increasing(cols) ||
    !increasing(rows) ||
    rows[0].key !== 0 ||
    cols[0].key !== 0 ||
    cols[0].pos <= draws[first - 1].x ||
    rows[0].pos <= draws[first].y
  )
    return unavailable;
  const cells = new Map<string, CellInfo>();
  const lines = new Map<string, Map<number, string>>();
  let unmapped = 0;
  // A table repaint ends with its axis labels. Never mix complete paints when a grid is redrawn.
  let from = 0;
  for (let i = body - 1; i >= 0; i--) {
    if (draws[i].y === draws[first].y && /^[A-Z]{1,2}$/.test(draws[i].t) && draws[i].a === "center") {
      from = i + 1;
      break;
    }
  }
  const selected = draws.slice(from, body);
  for (const g of selected) {
    if (!g.t.trim()) continue;
    const [x, y, width, height] = g.clip ?? [];
    if (g.clip && (width <= 0 || height <= 0)) continue;
    if (!g.clip || !(g.x >= x - 2 && g.x <= x + width + 2 && g.y >= y - 2 && g.y <= y + height + 2)) {
      unmapped++;
      continue;
    }
    const rs = rows.filter((r) => r.pos >= y && r.pos <= y + height).map((r) => r.key);
    const cs = cols.filter((c) => c.pos >= x && c.pos <= x + width).map((c) => c.key);
    if (!rs.length || !cs.length) {
      unmapped++;
      continue;
    }
    const row = rs[0],
      col = cs[0],
      k = nameOf(row, col);
    const byLine = lines.get(k) ?? new Map<number, string>();
    byLine.set(g.y, g.t.trim());
    lines.set(k, byLine);
    const hAlign: HAlign | null =
      g.a === "center"
        ? "center"
        : g.a === "start" || g.a === "left"
          ? "left"
          : g.a === "end" || g.a === "right"
            ? "right"
            : null;
    const vAlign: VAlign | null =
      g.b === "middle" ? "center" : g.b === "bottom" ? "bottom" : g.b === "top" ? "top" : null;
    cells.set(k, {
      row,
      col,
      hAlign,
      vAlign,
      wrap: null,
      text: [...byLine.entries()]
        .sort((a, b) => a[0] - b[0])
        .map((e) => e[1])
        .join("\n"),
      merge: rs.length * cs.length > 1 ? { rows: rs, cols: cs } : null,
    });
  }
  return {
    cells: [...cells.values()],
    bounds: [rows.at(-1)!.key + 1, cols.at(-1)!.key + 1],
    unmapped,
    method: "canvas",
  };
}
export const gridOf = (obs: Observation, canvas: boolean): Grid =>
  canvas ? canvasGrid(obs.draws) : { method: "dom", cells: obs.cells, bounds: [200, 50], unmapped: 0 };
const key = (c: CellInfo) => nameOf(c.row, c.col);
const small = (c: CellInfo) => c.row < 8 && c.col < 4;
const shown = (s: string) => s.replace(/\r\n?/g, "\n").trim();
const literal = (s: Sheet) =>
  s.cells.flatMap((cell) => {
    const xy = coord(cell.addr)!;
    return !cell.formula &&
      ["s", "inlineStr", "str"].includes(cell.type) &&
      shown(spreadsheetText(cell.raw)) !== "" &&
      !s.hiddenRows.includes(xy.row) &&
      !s.hiddenCols.includes(xy.col)
      ? [
          {
            ...xy,
            text: shown(spreadsheetText(cell.raw)),
            merge: null,
            hAlign: null,
            vAlign: null,
            wrap: null,
          },
        ]
      : [];
  });
export function numberOnScreen(text: string) {
  const str = text.trim().replaceAll("−", "-");
  const parens = str.startsWith("(") && str.endsWith(")");
  const raw = parens ? str.slice(1, -1) : str;
  if (!/^[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?%?$/.test(raw) || (parens && /^[+-]/.test(raw)))
    return null;
  // Keep decimal digits exact. Formatting changes should not hide an altered long integer.
  const [whole, fraction = ""] = raw.replace(/^[+-]/, "").replaceAll(",", "").replace("%", "").split(".");
  const scale = fraction.length + (raw.endsWith("%") ? 2 : 0);
  const digits = (whole + fraction).padStart(scale + 1, "0");
  let end = digits.length;
  const split = end - scale;
  while (end > split && digits[end - 1] === "0") end--;
  const view =
    digits.slice(0, split).replace(/^0+(?=\d)/, "") + (split < end ? "." + digits.slice(split, end) : "");
  return (parens || raw.startsWith("-")) && view !== "0" ? "-" + view : view;
}
// Keep every address without repeating the same JSON keys thousands of times per sheet.
function addressDetails(items: Detail[]): Detail[] {
  if (items.length <= 12) return items;
  const grouped = new Map<string, string[]>();
  for (const d of items.slice(12)) {
    const addresses = grouped.get(String(d.got)) ?? [];
    addresses.push(d.at);
    grouped.set(String(d.got), addresses);
  }
  return [
    ...items.slice(0, 12),
    ...Array.from(grouped, ([got, addresses]) => ({
      at: addresses.join(","),
      expected: items[0].expected,
      got,
    })),
  ];
}
export function gradeGrid(
  sheet: Sheet,
  grid: Grid,
  dump: ExcelDump | undefined,
  initial: string | null,
  second?: { sheet: Sheet; grid: Grid; dump?: ExcelDump },
  anchors?: Array<{ eligible: number; equal: number }>,
): Quality {
  const q: Quality = {};
  const map = new Map(grid.cells.map((cell) => [key(cell), cell]));
  const available = (ref: CellInfo[], g: Grid = grid) =>
    g.method !== "unobserved" && !g.unmapped && ref.every((x) => x.row < g.bounds[0] && x.col < g.bounds[1]);
  const cells = (
    ref: CellInfo[],
    name: string,
    match: (r: CellInfo, b: CellInfo) => boolean = (r, b) => shown(r.text) === shown(b.text),
    g = grid,
  ): Reading => {
    const area = ref.filter((c) => c.text !== "");
    if (!area.length) return na(name);
    if (!available(area, g))
      return missing(
        g.method === "unobserved" ? "grid-unreadable" : g.unmapped ? "ambiguous-draw" : "outside-drawn-grid",
      );
    const byAddress = g === grid ? map : new Map(g.cells.map((c) => [key(c), c]));
    const failures: Detail[] = [];
    let hits = 0;
    for (const c of area) {
      const other = byAddress.get(key(c));
      if (other && match(c, other)) hits++;
      else
        failures.push({
          at: (g === grid ? "1!" : "2!") + key(c),
          got: other ? "different" : "absent",
          expected: name,
        });
    }
    return count(hits, area.length, addressDetails(failures));
  };
  q.initialSheet =
    initial === null
      ? missing("tab-not-found")
      : count(Number(initial === sheet.name), 1, [
          {
            at: "tab",
            expected: "first-visible-worksheet",
            got: initial === sheet.name ? "same" : "different",
          },
        ]);
  const raw = literal(sheet);
  q.literal = cells(raw, "literal");
  q.literalWindow = cells(raw.filter(small), "literal");
  q.secondLiteral = second
    ? cells(literal(second.sheet).filter(small), "literal", undefined, second.grid)
    : na("one-sheet");
  q.secondDisplay = second
    ? second.dump
      ? cells(excelDumpToCells(second.dump).filter(small), "display", undefined, second.grid)
      : missing("no-second-display-reference")
    : na("one-sheet");
  const csvIssue = (index: number) => {
    const a = anchors?.[index];
    return a && !a.eligible
      ? "csv-no-text-anchor"
      : a && a.equal !== a.eligible
        ? "csv-text-anchor-conflict"
        : null;
  };
  const secondIssue = csvIssue(1);
  if (secondIssue) q.secondDisplay = missing(secondIssue);
  if (!dump) {
    for (const k of displayNames) q[k] = missing("no-display-reference");
    return q;
  }
  if (dump.sheet !== sheet.name) {
    for (const k of displayNames) q[k] = missing("reference-sheet-differs");
    return q;
  }
  const firstIssue = csvIssue(0);
  if (firstIssue) {
    for (const k of displayNames) q[k] = missing(firstIssue);
    return q;
  }
  const refs = excelDumpToCells(dump);
  const office = refs.filter((c) => c.text);
  const address = new Map(sheet.cells.map((c) => [c.addr, c]));
  const numeric = office.filter((c) => numberOnScreen(c.text) !== null && address.get(key(c))?.type === "n");
  const digits = (r: CellInfo, o: CellInfo) => numberOnScreen(r.text) === numberOnScreen(o.text);
  q.display = cells(refs, "display");
  q.displayWindow = cells(refs.filter(small), "display");
  q.number = cells(numeric, "numeric-face", digits);
  q.numberWindow = cells(numeric.filter(small), "numeric-face", digits);
  q.numberText = cells(numeric, "numeric-characters");
  q.numberTextWindow = cells(numeric.filter(small), "numeric-characters");
  q.formula = cells(
    office.filter((c) => address.get(key(c))?.formula),
    "formula-face",
  );
  q.negative = cells(
    numeric.filter((c) => numberOnScreen(c.text)!.startsWith("-")),
    "negative-face",
  );
  q.date = cells(
    office.filter((c) => /^\d{1,4}[-/]\d{1,2}[-/]\d{1,4}$/.test(c.text)),
    "date-face",
  );
  q.percent = cells(
    numeric.filter((c) => c.text.endsWith("%")),
    "percent-face",
  );
  if (q.display.state === "measured")
    assert.equal(
      q.display.pass,
      cellTextMatched(
        refs.map((c) => ({ ...c, text: shown(c.text) })),
        grid.cells.map((c) => ({ ...c, text: shown(c.text) })),
      ).matched,
    );
  if (anchors) {
    for (const name of ["horizontal", "vertical", "alignment", "wrap"]) q[name] = missing("no-style-in-csv");
    q.merge = sheet.merges.length ? missing("no-merge-reference-in-csv") : na("no-merged-cells");
    return q;
  }
  // Full formatting is only claimed where all three computed styles can be observed.
  for (const what of ["horizontal", "vertical", "wrap", "alignment", "merge"] as const) {
    if (what === "merge" && !refs.some((c) => c.merge)) {
      q.merge = na("no-merged-cells");
      continue;
    }
    if (grid.method !== "dom") {
      q[what] = missing("no-dom-cell-style");
      continue;
    }
    if (what === "merge") {
      const m = mergesMatched(refs, grid.cells);
      q.merge = count(
        m.matched,
        m.total,
        addressDetails(
          refs
            .filter((c) => c.merge && mergesMatched([c], grid.cells).matched === 0)
            .map((c) => ({ at: "1!" + key(c), expected: "merged-range", got: "different" })),
        ),
      );
    } else {
      const fn = (a: CellInfo[], b: CellInfo[]) =>
        what === "alignment" ? alignmentMatched(a, b) : alignmentParts(a, b)[what];
      const r = cells(office, what, (ref, obs) => fn([ref], [obs]).matched === 1);
      if (r.state === "measured") assert.equal(r.pass, fn(office, grid.cells).matched);
      q[what] = r;
    }
  }
  return q;
}
