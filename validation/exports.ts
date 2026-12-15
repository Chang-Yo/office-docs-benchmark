// Known answers for the two public export readers. Keep all reference images in the private cache.
import { strict as assert } from "node:assert";
import { mkdirSync, readFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { PNG } from "pngjs";
import { type PdfChars, type PdfImages, tokensFromPdf, imagesFromPdf } from "../harness/shared.ts";
import { checkPython, runPython, rasterize, csvCells } from "../standard/field.ts";
import { eligible } from "../standard/visual.ts";
import { type Sheet, digest, emptySource, read, save, spreadsheetText } from "../standard/input.ts";
import { gradeGrid, type Grid } from "../standard/cells.ts";
assert(process.argv[2], "node validation/exports.ts OUTPUT");
const dir = resolve(process.argv[2]);
mkdirSync(dir);
const version = checkPython();
const pdf = join(dir, "known.pdf");
runPython("selftest_pdf.py", [pdf]);
const hash = digest(readFileSync(pdf));
rasterize(pdf, dir, hash, 2);
const chars = read<PdfChars>(join(dir, hash + ".chars.json"));
const images = imagesFromPdf(read<PdfImages>(join(dir, hash + ".images.json")));
const expected = [
  "as",
  "of",
  "the",
  "date",
  "on",
  "14",
  "july",
  "background",
  "results",
  "and",
  "中",
  "文",
  "测",
  "试",
  "as",
  "of",
  "the",
  "date",
];
const tokens = tokensFromPdf(chars);
assert.deepEqual(
  tokens.map((x) => x.text),
  expected,
);
assert(tokens[0].top < 0.15 && tokens[10].top > 0.75 && tokens[14].left > 0.85 && tokens[14].page === 1);
assert.equal(images.length, 3);
const boxes = images.filter(eligible);
assert.equal(boxes.length, 2);
assert(Math.abs(boxes[0].left - 200 / 420) < 0.0001 && Math.abs(boxes[1].left - 80 / 240) < 0.0001);
const dimensions = [1, 2].map((i) => {
  const img = PNG.sync.read(readFileSync(join(dir, "raster", hash, "page-00" + i + ".png")));
  return [img.width, img.height];
});
assert.deepEqual(dimensions, [
  [560, 320],
  [320, 560],
]);
assert.throws(() => rasterize(pdf, dir, hash, 3), /export-size/);
const source = emptySource();
const table: Sheet = {
  name: "Rail, 2026",
  path: "",
  outside: 0,
  merges: [],
  hiddenRows: [1],
  hiddenCols: [2],
  cells: [
    { addr: "A1", type: "str", raw: "Name", style: 0, formula: false },
    { addr: "B1", type: "s", raw: "Net", style: 0, formula: false },
    { addr: "A2", type: "str", raw: "Secret row", style: 0, formula: false },
    { addr: "A3", type: "inlineStr", raw: "South,\nWest", style: 0, formula: false },
    { addr: "B3", type: "n", raw: "-12", style: 0, formula: true },
  ],
};
source.sheets = [table, { ...table, name: "Next", cells: [] }];
const file =
  '\uFEFF[Sheet 1 - Rail, 2026]\r\nName,Net,\r\nSecret row,,\r\n"South,\r\nWest",-12.00,Hidden column\r\n\r\n[Sheet 2 - Next]\r\n,Summary\r\n';
const [one, two] = csvCells(Buffer.from(file), source, 2);
assert.deepEqual(
  one.cells.map((c) => [c.r, c.c, c.text]),
  [
    [0, 0, "Name"],
    [0, 1, "Net"],
    [2, 0, "South,\nWest"],
    [2, 1, "-12.00"],
  ],
);
assert.deepEqual(
  two.cells.map((c) => [c.r, c.c, c.text]),
  [[0, 1, "Summary"]],
);
assert.deepEqual(one.anchor, { eligible: 3, equal: 3 });
assert.deepEqual(two.anchor, { eligible: 0, equal: 0 });
assert.throws(() => csvCells(Buffer.from(file), source, 3), /export-label/);
assert.throws(() => csvCells(Buffer.from(file.replace("Next", "Other")), source, 2), /export-label/);
assert.equal(spreadsheetText("_x005F_x000D_"), "_x000D_");
assert.equal(spreadsheetText("A_x000D_\r\nB"), "A\r\nB");
const inset = emptySource();
inset.sheets = [
  {
    name: "Offset",
    path: "",
    origin: "B3",
    outside: 0,
    merges: [],
    hiddenRows: [3],
    hiddenCols: [3],
    cells: [
      { addr: "B3", type: "s", raw: "First_x000D_\r\nLast", style: 0, formula: false },
      { addr: "C3", type: "n", raw: "9", style: 0, formula: false },
      { addr: "D3", type: "s", raw: "Hidden", style: 0, formula: false },
      { addr: "B4", type: "s", raw: "Hidden", style: 0, formula: false },
      { addr: "B5", type: "inlineStr", raw: "_x005F_x000D_", style: 0, formula: false },
    ],
  },
];
const rawInset = Buffer.from('[Sheet 1 - Offset]\n"First\rLast",9,Hidden\nHidden,,\n_x000D_,,\n');
const [moved] = csvCells(rawInset, inset, 1);
const [unmoved] = csvCells(rawInset, inset, 1, "selection");
assert.deepEqual(unmoved.anchor, { eligible: 2, equal: 0 });
assert.deepEqual(moved.anchor, { eligible: 2, equal: 2 });
assert.deepEqual(
  moved.cells.map((c) => [c.r, c.c, c.text]),
  [
    [2, 1, "First\rLast"],
    [2, 2, "9"],
    [4, 1, "_x000D_"],
  ],
);
const [shifted] = csvCells(Buffer.from(file.replace("Name,Net,", "Net,Name,")), source, 2);
assert.deepEqual(shifted.anchor, { eligible: 3, equal: 1 });
const grid: Grid = {
  method: "dom",
  bounds: [200, 50],
  unmapped: 0,
  cells: [
    ["Name", 0, 0],
    ["Net", 0, 1],
    ["South,\nWest", 2, 0],
    ["12.00", 2, 1],
  ].map(([text, row, col]) => ({
    text: String(text),
    row: Number(row),
    col: Number(col),
    merge: null,
    hAlign: null,
    vAlign: null,
    wrap: null,
  })),
};
const missingAnchors = gradeGrid(table, grid, one, table.name, { sheet: source.sheets[1], grid, dump: two }, [
  two.anchor,
  two.anchor,
]);
for (const k of ["displayWindow", "secondDisplay"]) {
  const r = missingAnchors[k];
  assert(r.state === "unmeasurable");
  assert.equal(r.reason, "csv-no-text-anchor");
}
assert.equal(missingAnchors.literal.value, 1);
const right = gradeGrid(table, grid, one, table.name, undefined, [one.anchor]);
const wrong = gradeGrid(table, grid, shifted, table.name, undefined, [shifted.anchor]);
assert.equal(right.displayWindow.value, 0.75);
assert.equal(right.numberWindow.value, 0);
assert.equal(right.formula.value, 0);
assert.equal(right.literalWindow.value, 1);
assert.equal(right.wrap.state, "unmeasurable");
assert.equal(wrong.displayWindow.state, "unmeasurable");
assert.equal(wrong.literalWindow.value, 1);
save(join(dir, "results.json"), {
  version,
  words: expected.length,
  boxes: boxes.length,
  dimensions,
  anchors: [one.anchor, two.anchor, shifted.anchor, unmoved.anchor, moved.anchor],
  scores: { right, wrong },
  caught: ["page-count", "sheet-count", "sheet-label", "swapped-columns", "offset", "no-text-anchors"],
});
console.log(
  "PASS PDF rotation, hidden text, image boxes and size, CSV multiline cells, hidden axes, sheets and conflicting anchors",
);
