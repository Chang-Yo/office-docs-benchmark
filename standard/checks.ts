import { strict as assert } from "node:assert";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, appendFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { PNG } from "pngjs";
import { type ImageRect, type Token, type ExcelDump, type CellInfo } from "../harness/shared.ts";
import { diffShare, whiteRaster } from "../harness/png.ts";
import {
  launch,
  measure,
  reset,
  extractPage,
  pageFor,
  type Declaration,
  type Observation,
} from "./browser.ts";
import { relativeTo } from "./view.ts";
import { overview, type Observations, type Effect } from "../validation/overview.ts";
import { verifyStatistics } from "../validation/statistics.ts";
import { reconcile, sourceSensitivity } from "../validation/reconcile.ts";
import { gradeGrid, numberOnScreen, canvasGrid } from "./cells.ts";
import { type Sample, emptySource, digest, jsonHash, save, log, type Sheet } from "./input.ts";
import { schedule, environment, hashes, type Plan, type Trial } from "./plan.ts";
import { planFiles } from "./run.ts";
import { type Truth, grade } from "./truth.ts";
import { pictureScores, pageDiff, matching } from "./visual.ts";
import { charScores, words } from "./words.ts";
import {
  keysFor,
  count,
  missing,
  na,
  incomplete,
  absent,
  lower,
  type Quality,
  type Reading,
} from "./scores.ts";
import { analyze, compare, validate, intervals, difference, breakdown, type Raw } from "./analysis.ts";
import { publishReport, verifyReport, markdown, emptyPair } from "./report.ts";
const out = process.argv[2] ? resolve(process.argv[2]) : mkdtempSync(join(tmpdir(), "odb-checks-"));
if (process.argv[2]) {
  assert(!existsSync(out));
  mkdirSync(out, { recursive: true });
}
const notes: string[] = [];
const caught: string[] = [];
const pass = (s: string) => {
  notes.push(s);
  console.log("PASS", s);
};
const rejects = (label: string, fn: () => unknown) => {
  assert.throws(fn);
  caught.push(label);
};
const known = (x: Reading, p: number, t: number) => {
  assert.equal(x.state, "measured");
  assert.equal(x.pass, p);
  assert.equal(x.total, t);
  assert.equal(x.value, p / t);
};
const frame = { x: 0, y: 0, width: 100, height: 100 };
const empty = (): Observation => ({
  tokens: [],
  frames: [frame],
  images: [],
  tables: [],
  cells: [],
  text: [],
  draws: [],
  tabs: [],
  sheet: null,
});
const origin = (): Truth => ({
  fmt: "pptx",
  source: emptySource(),
  tables: [],
  headers: [],
  sheets: [],
  tokens: [],
  ratios: [1],
  pics: [],
  office: true,
});
const token = (text: string, x: number, y: number, page = 0): Token => ({
  text,
  x,
  y,
  page,
  top: y - 0.01,
  bottom: y + 0.01,
  left: x - 0.01,
  right: x + 0.01,
});
const ref = origin();
ref.fmt = "docx";
ref.source.paragraphs = ["AB", "CD"];
ref.tables = ["SS", "SS"];
ref.headers = ["head"];
ref.tokens = [token("head", 0.4, 0.04), token("a", 0.3, 0.35), token("b", 0.4, 0.35)];
const good = { ...empty(), text: ["AB CD"], tables: ["SS", "SS"], tokens: ref.tokens };
const off = {
  ...good,
  text: ["CDAB"],
  tables: ["SS", "S"],
  frames: [frame, frame],
  tokens: [token("head", 0.4, 0.5), token("b", 0.4, 0.6), token("z", 0.2, 0.4)],
};
const a = words(ref, good),
  b = words(ref, off);
for (const k of [
  "characters",
  "precision",
  "adjacent",
  "ordered",
  "table",
  "pages",
  "pdfTokens",
  "samePage",
  "layout1",
  "layout3",
  "header",
  "line",
])
  assert.equal(a[k].value, 1, "identical " + k);
known(b.characters, 4, 4);
known(b.adjacent, 2, 3);
known(b.ordered, 2, 4);
const turnsWithSamePairs = charScores(["ABACA"], ["ACABA"]);
known(turnsWithSamePairs.adjacent, 4, 4);
known(turnsWithSamePairs.ordered, 3, 5);
known(charScores(["e\u0301🙂中"], ["é🙂中"]).ordered, 3, 3);
known(charScores(["AB"], ["CAB"]).ordered, 2, 2);
known(charScores(["AB", "CD"], ["CD", "AB"]).ordered, 0, 4);
assert.equal(charScores(["X".repeat(6000)], ["Y".repeat(6000)]).ordered.state, "unmeasurable");
known(charScores(["X".repeat(6000)], ["X".repeat(6000)]).ordered, 6000, 6000);
known(b.table, 1, 2);
known(b.pages, 0, 1);
known(b.pdfTokens, 2, 3);
known(b.samePage, 2, 3);
known(b.header, 0, 1);
known(b.layout1, 0, 3);
known(b.layout3, 0, 3);
known(charScores(["AB"], ["ABAB"]).precision, 2, 4);
known(charScores(["AB"], ["A"]).characters, 1, 2);
assert.equal(charScores(["A"], ["A"]).adjacent.state, "not-applicable");
known(words(ref, { ...good, tokens: ref.tokens.map((t) => ({ ...t, page: 1 })) }).samePage, 0, 3);
const moved = { ...good, tokens: [token("head", 0.4, 0.04), token("a", 0.3, 0.35), token("b", 0.4, 0.8)] };
known(words(ref, moved).line, 1, 3);
const positioned = { ...ref, tokens: [token("a", 0, 0)] };
for (const [distance, left, right] of [
  [0.01, 1, 1],
  [0.010001, 0, 1],
  [0.03, 0, 1],
  [0.03001, 0, 0],
]) {
  const x = words(positioned, { ...good, tokens: [token("a", distance, 0)] });
  known(x.layout1, left, 1);
  known(x.layout3, right, 1);
}
// The first repeated token could take either position. Choosing the closest would leave the second unmatched.
const repeats = [token("x", 0.1, 0.2), token("x", 0.112, 0.2)];
for (const series of [repeats, [...repeats].reverse()]) {
  const got = words(
    { ...ref, tokens: series },
    { ...good, tokens: [token("x", 0.095, 0.2), token("x", 0.103, 0.2)] },
  );
  known(got.layout1, 2, 2);
  known(got.layout3, 2, 2);
}
// Independent oracle for short binary strings. Enumerate all subsequences rather than using a DP.
const strings: string[] = [""];
for (let n = 1; n <= 5; n++) {
  for (let mask = 0; mask < 2 ** n; mask++) strings.push(mask.toString(2).padStart(n, "0"));
}
const subsequences = strings.map((s) => {
  const set = new Set<string>();
  for (let mask = 0; mask < 2 ** s.length; mask++)
    set.add([...s].filter((_, i) => (mask & (1 << i)) !== 0).join(""));
  return set;
});
for (const [i, a] of strings.entries()) {
  for (const [j, b] of strings.entries()) {
    const longest = Math.max(
      ...[...subsequences[i]].filter((s) => subsequences[j].has(s)).map((s) => s.length),
    );
    const r = charScores([a], [b]);
    if (a.length) known(r.ordered, longest, a.length);
    else assert.equal(r.ordered.state, "not-applicable");
  }
}
pass("Ordered characters, 3969 independent subsequence checks, repeated words and resource limits");
const slide = origin();
slide.source.slides = ["AB", "CD"];
slide.ratios = [1, 1];
const turns = words(slide, {
  ...good,
  text: ["CD", "AB"],
  frames: [
    { ...frame, width: 101.99 },
    { ...frame, width: 102.001 },
  ],
});
known(turns.aspect, 1, 2);
for (const [width, hits] of [
  [102, 1],
  [98, 1],
  [102.0001, 0],
  [97.9999, 0],
]) {
  const got = words({ ...slide, ratios: [1] }, { ...good, frames: [{ ...frame, width, height: 100 }] });
  known(got.aspect, hits, 1);
}
known(turns.characters, 0, 4);
assert.equal(words(origin(), empty()).pdfTokens.state, "not-applicable");
pass(
  "Reading order, duplication, word positions, missing pages, line breaks, headers, table rows, slide identity and aspect",
);
const raster = whiteRaster(10, 10);
const pixels = whiteRaster(10, 10);
for (const [i, v] of [20, 21, 40, 41, 60, 61, 255].entries()) pixels.data[i * 3] = 255 - v;
assert.deepEqual(pageDiff(raster, pixels).values.slice(0, 3), [6, 4, 2]);
assert.equal(diffShare(raster, pixels, 40), 0.04);
assert.equal(pageDiff(raster, raster).values[3], 0);
assert.deepEqual(pageDiff(raster, null).values, [0, 0, 0, 0]);
const block = (n: number) => {
  const r = whiteRaster(10, 10);
  r.data.fill(0, 0, n * 3);
  return r;
};
const box: ImageRect = { page: 0, left: 0.1, right: 0.5, top: 0.1, bottom: 0.5 };
const item = { ...box, crop: raster };
const testPic = (change: Partial<typeof item>, expected: number[]) => {
  const q = pictureScores([item], [{ ...item, ...change }]);
  assert.deepEqual(
    ["overlap", "center", "size", "crop10", "crop20", "crop30", "picture"].map((k) => q[k].value),
    expected,
  );
};
testPic({}, [1, 1, 1, 1, 1, 1, 1]);
testPic({ crop: block(100) }, [1, 1, 1, 0, 0, 0, 0]);
testPic({ left: 0.5, right: 0.9 }, [0, 0, 1, 1, 1, 1, 0]);
testPic({ left: 0.2, right: 0.4, top: 0.2, bottom: 0.4 }, [1, 1, 0, 1, 1, 1, 0]);
testPic({ left: 0.12, right: 0.52 }, [1, 1, 1, 1, 1, 1, 1]);
testPic({ left: 0.1201, right: 0.5201 }, [1, 0, 1, 1, 1, 1, 0]);
testPic({ right: 0.52 }, [1, 1, 1, 1, 1, 1, 1]);
testPic({ right: 0.521 }, [1, 1, 0, 1, 1, 1, 0]);
for (const n of [10, 11, 20, 21, 30, 31]) {
  const q = pictureScores([item], [{ ...item, crop: block(n) }]);
  for (const threshold of [10, 20, 30]) known(q["crop" + threshold], Number(n <= threshold), 1);
}
known(pictureScores([item, item], [item]).picture, 1, 2);
known(pictureScores([item], [{ ...item, page: 1 }]).crop20, 0, 1);
assert.equal(pictureScores([box], [box]).crop20.state, "unmeasurable");
assert.equal(pictureScores([{ ...box, right: 0.109 }], []).picture.state, "not-applicable");
assert.equal(matching([[0, 1], [0]], 2), 2);
// Check all 512 bipartite graphs with three objects on each side by enumerating assignments.
for (let mask = 0; mask < 512; mask++) {
  const edges = [0, 1, 2].map((i) => [0, 1, 2].filter((j) => mask & (1 << (3 * i + j))));
  let best = 0;
  for (const a of [-1, ...edges[0]])
    for (const b of [-1, ...edges[1]])
      for (const c of [-1, ...edges[2]]) {
        const used = [a, b, c].filter((x) => x >= 0);
        if (new Set(used).size === used.length) best = Math.max(best, used.length);
      }
  assert.equal(matching(edges, 3), best);
}
// Decimal inputs on opposite sides of each inclusive threshold.
const thin = { ...item, right: 0.11, bottom: 0.11 };
known(pictureScores([thin], [thin]).picture, 1, 1);
assert.equal(pictureScores([{ ...thin, bottom: 0.109999 }], [thin]).picture.state, "not-applicable");
const anchor = { ...item, left: 0.01, right: 0.09 };
known(pictureScores([anchor], [{ ...anchor, left: 0.05, right: 0.13 }]).overlap, 1, 1);
known(pictureScores([anchor], [{ ...anchor, left: 0.050001, right: 0.130001 }]).overlap, 0, 1);
pass("Same-place replacement, movement, scale, pixel thresholds and unique image assignments");

const sheet: Sheet = {
  name: "report",
  path: "",
  outside: 0,
  hiddenCols: [],
  hiddenRows: [],
  merges: ["A1:B1"],
  cells: [
    { addr: "A1", type: "str", raw: "Budget", style: 0, formula: false },
    { addr: "A2", type: "n", raw: "-12", formula: false, style: 1 },
    { addr: "B2", type: "n", raw: "3", formula: true, style: 1 },
    { addr: "C2", type: "n", raw: "0.25", formula: false, style: 2 },
    { addr: "D2", type: "n", raw: "44444", formula: false, style: 3 },
    { addr: "E9", type: "inlineStr", raw: "End", formula: false, style: 0 },
  ],
};
const dump: ExcelDump = {
  sheet: "report",
  beyondArea: false,
  hiddenCols: [],
  hiddenRows: [],
  seconds: 0,
  merges: [[0, 0, 0, 1]],
  cells: [
    ["Budget", 0, 0],
    ["-12.00", 1, 0],
    ["3.00", 1, 1],
    ["25%", 1, 2],
    ["2021-09-05", 1, 3],
    ["End", 8, 4],
  ].map(([text, r, c], i) => ({
    r: Number(r),
    c: Number(c),
    text: String(text),
    kind: i === 0 || i === 5 ? "text" : "number",
    h: -4152,
    v: -4107,
    wrap: false,
    merge: i === 0 ? [0, 0, 0, 1] : null,
  })),
};
const expectedCells: CellInfo[] = [
  ["Budget", 0, 0],
  ["-12.00", 1, 0],
  ["3.00", 1, 1],
  ["25%", 1, 2],
  ["2021-09-05", 1, 3],
  ["End", 8, 4],
].map(([t, r, c], i) => ({
  row: Number(r),
  col: Number(c),
  text: String(t),
  merge: i === 0 ? { rows: [0], cols: [0, 1] } : null,
  hAlign: "right",
  vAlign: "bottom",
  wrap: false,
}));
const ledger = (cells: CellInfo[], name = "report") => {
  const grid = { cells, bounds: [200, 50] as [number, number], unmapped: 0, method: "dom" as const };
  return gradeGrid(sheet, grid, dump, name, { grid, dump, sheet });
};
const perfect = ledger(expectedCells);
for (const k of keysFor("xlsx")) assert.equal(perfect[k].value, 1, "Excel " + k);
known(perfect.displayWindow, 5, 5);
known(perfect.display, 6, 6);
known(perfect.literalWindow, 1, 1);
known(perfect.literal, 2, 2);
known(perfect.number, 3, 3);
known(perfect.negative, 1, 1);
const sign = ledger(expectedCells.map((v, i) => (i === 1 ? { ...v, text: "12.00" } : v)));
known(sign.number, 2, 3);
known(sign.numberText, 2, 3);
known(sign.display, 5, 6);
known(sign.negative, 0, 1);
known(sign.alignment, 6, 6);
const fraction = ledger(expectedCells.map((v, i) => (i === 1 ? { ...v, text: "-12.0" } : v)));
known(fraction.number, 3, 3);
known(fraction.negative, 0, 1);
known(fraction.numberText, 2, 3);
known(fraction.numberTextWindow, 2, 3);
known(fraction.display, 5, 6);
const left = ledger(expectedCells.map((v, i) => (i === 1 ? { ...v, hAlign: "left" } : v)));
known(left.horizontal, 5, 6);
known(left.vertical, 6, 6);
known(left.display, 6, 6);
const fail = ledger([], "wrong");
for (const k of keysFor("xlsx")) assert.equal(fail[k].value, 0, "empty Excel " + k);
for (const [s, v] of [
  ["(1,200.00)", "-1200"],
  ["-20%", "-0.2"],
  ["0.029%", "0.00029"],
  ["+000.2900", "0.29"],
  ["(0.00)", "0"],
  ["−007.0010", "-7.001"],
  ["9007199254740993", "9007199254740993"],
  ["9007199254740992", "9007199254740992"],
  ["$34", null],
  ["1,00", null],
  ["01/02/03", null],
] as const)
  assert.equal(numberOnScreen(s), v);
assert.equal(canvasGrid([]).method, "unobserved");
const letters = Array.from("ABCDEFGHIJKLMNOP");
const manyCells: Sheet = {
  ...sheet,
  cells: letters.map((ch) => ({ addr: ch + "1", raw: "value", style: 0, type: "s", formula: false })),
};
const longList = gradeGrid(
  manyCells,
  {
    method: "dom",
    bounds: [200, 50],
    unmapped: 0,
    cells: [{ ...expectedCells[0], text: "changed", row: 0, col: 12 }],
  },
  undefined,
  "report",
);
known(longList.literal, 0, 16);
assert(longList.literal.state === "measured");
assert.deepEqual(
  longList.literal.detail.flatMap((d) => d.at.split(",")).sort(),
  letters.map((ch) => "1!" + ch + "1"),
);
assert.equal(longList.literal.detail[12].got, "different");
assert.equal(longList.literal.detail[13].got, "absent");
pass(
  "Independent signed amounts, visible precision, styles, tabs, text cell types, formulas and address boundaries",
);
known(count(0, 1), 0, 1);
assert.equal(na("none").value, null);
assert.equal(missing("test").value, null);
rejects("impossible fraction", () => count(2, 1));
rejects("division by zero", () => count(0, 0));
assert.deepEqual(intervals([7, 7, 7]), [7, 7]);
// Independent integer sums for ranks 49/50/51 are 2704,2707,2715.
// Ranks 1949/1950/1951 give 35878,35891,35927. Both off-by-one errors are observable.
assert.deepEqual(intervals([-101, -47, -13, 0, 1, 3, 7, 15, 31, 63, 127, 255, 511, 1023, 2047, 4095, 8191]), [
  2707 / 17,
  35891 / 17,
]);
assert.deepEqual(intervals([-40, 4, 5, 11, 23]), [-104 / 5, 79 / 5]);
assert.equal(intervals([1]), null);
for (const k of ["fresh", "warm"])
  for (const v of ["callback", "first", "ready"]) {
    const key = k + "-" + v + "-ms";
    assert.equal(difference(key, 100, 132), "unchanged");
    assert.equal(difference(key, 100, 132.01), "regressed");
    assert.equal(difference(key, 100.3, 132.3), "unchanged");
    assert.equal(difference(key, 161.5, 193.8), "unchanged");
    assert.equal(difference(key, 500, 600), "unchanged");
    assert.equal(difference(key, 600.01, 500), "improved");
    assert.equal(difference(key, null, 100), "incomparable");
  }
for (const fmt of ["docx", "pptx", "xlsx"] as const)
  for (const k of keysFor(fmt)) {
    const down = k.startsWith("pixels") || k === "perceptual";
    assert.equal(lower(k), down);
    assert.equal(difference(k, 0.25, 0.27), "unchanged");
    assert.equal(difference(k, 0.25, 0.28), down ? "regressed" : "improved");
    assert.equal(difference(k, 0.28, 0.25), down ? "improved" : "regressed");
  }
pass("All units and directions, near and far tolerances, paired bootstrap boundaries");

// Run independent visual answers through the actual callback observer, screen grab, scoring,
// on-disk ledgers, paired statistics and both report formats. These are synthetic engines.
const answers = [
  { id: "P01", group: "fixture", a: 1, b: 0 },
  { id: "P02", group: "fixture", a: 20, b: 0 },
  { id: "P03", group: "fixture", a: 80, b: 0 },
  { id: "Z01", group: "challenge", a: 0, b: -1 },
  { id: "Z02", group: "challenge", a: -1, b: 20 },
  { id: "Z03", group: "challenge", a: -2, b: -2 },
] as const;
const browser = await launch();
const calibration = join(out, "answer");
mkdirSync(calibration);
const white = new PNG({ width: 100, height: 100 });
white.data.fill(255);
writeFileSync(join(calibration, "page-001.png"), PNG.sync.write(white));
const synthetic = (name: string): Declaration => ({
  name,
  code: "control-" + name,
  mode: "words",
  selector: ".paper",
  version: "control-1",
  assets: {},
});
const one = synthetic("office-lite"),
  two = synthetic("other");
const files: Sample[] = answers.map((s) => ({
  id: s.id,
  group: s.group,
  // This is a self-authored image with an explicit reference, like the other original fixtures.
  source: "original",
  fmt: "pptx",
  sha256: digest(JSON.stringify(s)),
  bytes: Buffer.byteLength(JSON.stringify(s)),
}));
const ledgerFiles = (raw: Raw, key: string) => {
  const directory = join(out, key);
  mkdirSync(directory);
  save(join(directory, "plan.json"), raw.plan);
  log(join(directory, "events.jsonl"), { event: "control" });
  for (const t of raw.trials) log(join(directory, "records.jsonl"), t);
  writeFileSync(join(directory, "references.jsonl"), "");
  save(join(directory, "raw.sha256.json"), { content: hashes(directory, planFiles) });
  publishReport(directory);
  verifyReport(directory);
  return directory;
};
try {
  const plan: Plan = {
    schema: 2,
    started: new Date().toISOString(),
    purpose: "control",
    freeze: digest("known-2"),
    inputs: jsonHash(files.map((s) => [s.id, s.sha256])),
    selection: jsonHash(answers),
    samples: files,
    suite: "fixtures",
    libraries: { pptx: [one, two] },
    host: await environment(browser),
  };
  save(join(out, "known.json"), answers);
  const raw: Raw = { plan, refs: [], trials: [] };
  const room = await pageFor(browser, { width: 1280, height: 900 });
  const page = room.page;
  const place = async (percent: number, delay = 0) => {
    await reset(page);
    await page.evaluate(
      ({ percent, delay }) => {
        const w = window as unknown as { odbTask: () => Promise<void> };
        w.odbTask = async () => {
          if (percent === -2) throw Error("controlled rejection");
          if (delay) await new Promise((r) => setTimeout(r, delay));
          const host = document.getElementById("host")!;
          const frac = percent < 0 ? 0 : percent;
          host.innerHTML =
            '<div class="paper" style="width:100px;height:' +
            (percent === -1 ? 12001 : 100) +
            'px;background:white"><svg width="100" height="100"><rect x="0" width="100" height="100" fill="white"/><rect width="' +
            frac +
            '" height="100" fill="black"/></svg></div>';
        };
      },
      { percent, delay },
    );
  };
  const target = origin();
  target.raster = calibration;
  for (const task of schedule(plan)) {
    const item = answers.find((s) => s.id === task.id)!;
    const value = task.engine === one.name ? item.a : item.b;
    const time = new Date().toISOString();
    await place(value);
    const trace = await measure(room, one, 4000);
    const trial: Trial = { ...task, time, trace };
    if (task.stage === "quality") {
      if (trace.status === "ok") {
        const actual = await grade(page, one, target);
        trial.q = actual.q;
        trial.coverage = actual.coverage;
        if (value === -1) assert.equal(trial.q.pixels40.state, "unmeasurable");
        else
          for (const key of ["pixels20", "pixels40", "pixels60", "perceptual"])
            known(trial.q[key], value * 100, 10000);
      } else {
        assert.equal(value, -2);
        assert.equal(trace.status, "error");
        trial.q = absent("pptx", incomplete(trace.status));
      }
    }
    raw.trials.push(trial);
  }
  const dir = ledgerFiles(raw, "capture");
  const findings = analyze(raw);
  verifyStatistics(findings);
  const file = readFileSync(join(dir, "report.md"), "utf8");
  assert(file.includes("P03 80.00% · P02 20.00% · P01 1.00%"));
  assert(file.includes(emptyPair));
  for (const m of findings.summary.sections[0].measures) {
    const metric = m.engines[0].metrics.pixels40;
    assert.deepEqual(
      metric.worst.map((x) => x.id),
      ["P03", "P02", "P01"],
    );
    assert.equal(metric.n, 3);
  }
  for (const m of findings.summary.sections[1].measures) {
    const v = m.engines[0].metrics.pixels40;
    assert.deepEqual([v.planned, v.n, v.mean, v.missing, v.incomplete], [3, 1, 0, 1, 1]);
    const pair = m.pairs[0].metrics.find((k) => k.key === "pixels40")!;
    assert.deepEqual([pair.n, pair.lead, pair.meanAminusB, pair.ci], [0, "none", null, null]);
  }
  const view = await browser.newPage({ viewport: { width: 390, height: 820 } });
  await view.goto(pathToFileURL(join(dir, "report.html")).href);
  await view.locator("#metric").selectOption("pixels40");
  assert.match(await view.locator("article button").first().innerText(), /P03.*80.00%/);
  const originalDisplay = await view.locator("#summary").innerText();
  await view.locator("#baseline").selectOption("other");
  assert.match(await view.locator("#pair").innerText(), /office-lite − other/);
  assert.match(await view.locator("#pair").innerText(), /33.67 个百分点/);
  await view.locator("#baseline").selectOption("office-lite");
  assert.match(await view.locator("#pair").innerText(), /other − office-lite/);
  assert.match(await view.locator("#pair").innerText(), /-33.67 个百分点/);
  assert.equal(await view.locator("#summary").innerText(), originalDisplay);
  const direct = findings.summary.sections[0].measures[0].pairs[0].metrics.find((k) => k.key === "pixels40")!;
  const reversed = relativeTo("office-lite", "other", direct, "office-lite")!;
  assert.equal(reversed.q.meanAminusB, -direct.meanAminusB!);
  assert(
    reversed.q.ci && Math.abs(reversed.q.ci[0] + 0.8) < 1e-12 && Math.abs(reversed.q.ci[1] + 0.01) < 1e-12,
  );
  assert.deepEqual(reversed.q.ids, ["P01", "P02", "P03"]);
  assert.deepEqual([reversed.q.aWins, reversed.q.same, reversed.q.bWins], [2, 1, 0]);
  assert.deepEqual(relativeTo(reversed.a, reversed.b, reversed.q, "other")!.q, direct);
  assert.equal(relativeTo("office-lite", "other", direct, "unused"), null);
  verifyReport(dir);
  pass("Switching either participant to the baseline reverses differences and interval ends only");
  await view.locator("article button").first().click();
  assert.match(await view.locator("#explain").innerText(), /"pass": 8000/);
  assert.match(await view.locator("#label").innerText(), /P03.*office-lite control-1/);
  assert.match(await view.locator("#reading").innerText(), /80\.00%.*差异 8000 \/ 10000/);
  assert.match(await view.locator("#activity").innerText(), /全部 11 个计划位置完成/);
  await view.locator("#close").click();
  await view.locator("#section").selectOption({ index: 1 });
  await view.locator("#metric").selectOption("pixels40");
  assert.match(await view.locator("#summary").innerText(), /读数覆盖 · 有效 1 \/ 3/);
  const failureRow = view.locator("tbody tr").filter({ hasText: "Z03" });
  await failureRow.locator("button").first().click();
  assert.match(await view.locator("#reading").innerText(), /未完成/);
  assert.match(await view.locator("#activity").innerText(), /质量采集.*api-rejected/);
  await view.locator("#close").click();
  assert((await view.locator("#pair").innerText()).includes(emptyPair));
  assert(await view.evaluate(() => document.documentElement.scrollWidth <= 390));
  await view.close();
  pass("1%, 20%, 80% sorting, measured zero vs missing vs rejection, disjoint quality, HTML and Markdown");
  // The final comparison must distinguish a retained direction, a withdrawal and no clear result.
  const baseCase = {
    a: "library-left",
    b: "library-right",
    fmt: "pptx",
    group: "fixture",
    key: "pixels40",
    n: 5,
    repeatN: 5,
    first: "stable",
    second: "stable",
    firstReversal: false,
    secondReversal: false,
  };
  const effects: Effect[] = [1, 2, 3].map((round) => ({ round, delta: -0.1, ci: [-0.14, -0.06] }));
  const auditExample: Observations = {
    name: "three",
    positions: 1512,
    count: 20,
    incomplete: [4, 3],
    tools: [0, 1],
    fixed: 1,
    timing: [510, 20, 10],
    accepted: [
      {
        ...baseCase,
        lead: "A",
        ids: ["P31", "P32", "P33", "P34", "P35"],
        firstEffect: effects,
        repeatEffect: effects,
      },
    ],
    withdrawn: [
      {
        ...baseCase,
        fmt: "docx",
        second: "conditional",
        secondReversal: true,
        reasons: ["not-stable-in-both", "direction-changed", "fixed-observation-changed"],
        failures: [342],
        extraIds: [],
        refGaps: [],
        tool: [],
        outside: [],
      },
    ],
    insufficient: [
      {
        ...baseCase,
        fmt: "xlsx",
        key: "displayWindow",
        n: 0,
        repeatN: 0,
        first: "insufficient",
        second: "insufficient",
      },
    ],
  };
  const totals = {
    positions: auditExample.positions,
    distinct: 20,
    retained: 1,
    withdrawn: 1,
    insufficient: 1,
    supplementary: "measured",
  };
  const reversedLabel = structuredClone(auditExample);
  reversedLabel.accepted[0].lead = "B";
  rejects("reversed retained direction", () => overview([reversedLabel], totals));
  const decisions = await browser.newPage({ viewport: { width: 390, height: 820 } });
  await decisions.setContent(overview([auditExample], totals));
  assert.equal(await decisions.locator("summary").count(), 3);
  assert.equal(await decisions.locator("#coverage td").nth(2).innerText(), "4 / 3");
  assert(await decisions.evaluate(() => document.documentElement.scrollWidth <= 390));
  await decisions.locator("#states .accepted").click();
  assert.equal(await decisions.locator("summary").count(), 1);
  await decisions.locator("summary").click();
  await decisions.getByText(/共同文件 P31/).waitFor({ timeout: 3000 });
  assert.match(await decisions.locator(".more").innerText(), /-10\.00 个百分点/);
  assert.match(await decisions.locator("summary span").nth(3).innerText(), /library-left/);
  await decisions.locator("#reset").click();
  await decisions.locator("#reversed").check();
  assert.equal(await decisions.locator("summary").count(), 1);
  await decisions.locator("summary").click();
  await decisions.getByText(/行号 342/).waitFor({ timeout: 3000 });
  assert.match(await decisions.locator(".more").innerText(), /仅一次达到组内稳定/);
  await decisions.locator("#reset").click();
  await decisions.locator("#format").selectOption("xlsx");
  assert.equal(await decisions.locator("summary").count(), 1);
  assert.match(await decisions.locator("#list").innerText(), /不判优势/);
  await decisions.locator("#states .accepted").click();
  assert.equal(await decisions.locator("summary").count(), 0);
  await decisions.locator("#reset").click();
  assert.equal(await decisions.locator("summary").count(), 3);
  await decisions.close();
  pass("Cross-run report shows retained, withdrawn, reversal and insufficient evidence, not reversed leads");
  await reset(page);
  await page.evaluate(() => {
    (window as unknown as { odbTask: () => Promise<void> }).odbTask = async () => {
      setTimeout(() => {
        document.getElementById("host")!.innerHTML = '<div class="paper">Delayed visible text</div>';
      }, 100);
    };
  });
  const delayed = await measure(room, one, 3000);
  assert.equal(delayed.status, "ok");
  assert(delayed.first! > delayed.callback! + 75 && delayed.ready! >= 90);
  const body = await extractPage(page, one);
  assert.equal(body.text[0], "Delayed visible text");
  save(join(out, "delay.json"), delayed);
  await reset(page);
  await page.evaluate(() => {
    (window as unknown as { odbTask: () => Promise<void> }).odbTask = async () => {};
  });
  const blank = await measure(room, one, 3000);
  assert.equal(blank.status, "blank");
  assert.equal(blank.ready, null);
  await reset(page);
  await page.evaluate(() => {
    (window as unknown as { odbTask: () => Promise<void> }).odbTask = () => new Promise(() => {});
  });
  const timeout = await measure(room, one, 180, true);
  assert.equal(timeout.status, "timeout");
  save(join(out, "failures.json"), { blank, timeout });
  await room.context.close();
  pass("Actual early callback, blank return and timed-out render");
  const offline = await pageFor(browser, { width: 980, height: 720 });
  try {
    await offline.page.evaluate(() => {
      (window as unknown as { odbTask: () => Promise<void> }).odbTask = async () => {
        document.getElementById("host")!.innerHTML =
          '<div class="paper">Local text <img src="https://resource.invalid/unavailable.png"></div>';
      };
    });
    const check = await measure(offline, one, 4000);
    assert(check.denied >= 1 && check.broken === 1 && check.status === "ok");
    save(join(out, "offline.json"), check);
    pass("An inert external image request is blocked while local text remains measurable");
  } finally {
    await offline.context.close();
  }
  const mixedFiles: Sample[] = files.slice(0, 4).map((s) => ({ ...s, group: "bad" as const }));
  const mixed: Raw = {
    plan: {
      ...plan,
      suite: "bad",
      samples: mixedFiles,
      libraries: { pptx: [one] },
      inputs: jsonHash(mixedFiles.map((s) => [s.id, s.sha256])),
    },
    refs: [],
    trials: [],
  };
  for (const task of schedule(mixed.plan)) {
    const room = await pageFor(browser, { width: 1280, height: 900 });
    try {
      const noisy = task.id === "P02" || task.id === "Z01";
      const reject = task.id === "P01" || task.id === "P02";
      await room.page.evaluate(
        ({ noisy, reject }) => {
          (window as unknown as { odbTask: () => Promise<void> }).odbTask = async () => {
            if (noisy) {
              setTimeout(() => {
                throw Error("controlled observer event");
              }, 0);
              await new Promise((resolve) => setTimeout(resolve, 80));
            }
            if (reject) throw Error("controlled rejection");
          };
        },
        { noisy, reject },
      );
      const time = new Date().toISOString();
      const trace = await measure(room, one, 4000, true);
      assert.equal(trace.uncaught, Number(noisy));
      assert.equal(trace.reason, reject ? "api-rejected" : "no-content-signal");
      mixed.trials.push({ ...task, time, trace });
    } finally {
      await room.context.close();
    }
  }
  const events = analyze(mixed).summary.sections[0].measures[0].engines[0].abnormal;
  assert.deepEqual(events, { rejected: 1, rendered: 0, noSignal: 1, risk: 2, unknown: 0 });
  ledgerFiles(mixed, "events");
  pass("Observed errors take priority over simultaneous rejection or no signal, with no double counting");
  const exchanged = structuredClone(raw);
  const swap = (name: string) => (name === one.name ? two.name : one.name);
  for (const d of exchanged.plan.libraries.pptx!) d.name = swap(d.name);
  for (const r of exchanged.trials) r.engine = swap(r.engine);
  const flipped = analyze(exchanged);
  assert.deepEqual(
    flipped.files.map((f) => ({ ...f, engine: swap(f.engine) })),
    findings.files,
  );
  for (const [i, x] of flipped.summary.sections.entries()) {
    const base = findings.summary.sections[i];
    assert.deepEqual(
      x.measures.map((v) => v.pairs.map((p) => p.metrics)),
      base.measures.map((v) => v.pairs.map((p) => p.metrics)),
    );
    assert.deepEqual(
      x.sensitivity.map((v) => v.tests),
      base.sensitivity.map((v) => v.tests),
    );
  }
  ledgerFiles(exchanged, "exchange");
  pass("Exchanging names and corresponding declarations leaves populations and file measurements invariant");
  const splitGroup = structuredClone(raw);
  for (const sample of splitGroup.plan.samples) sample.band = sample.id.endsWith("3") ? "end" : "early";
  const cuts = breakdown(splitGroup, analyze(splitGroup));
  assert.equal(cuts.length, 12);
  const many = cuts.find((x) => x.group === "fixture" && x.round === 1 && x.value === "early")!;
  assert.equal(many.main, "pixels40");
  assert.deepEqual(many.ids, ["P01", "P02"]);
  assert.equal(many.pairs[0].metrics.find((v) => v.key === "pixels40")?.n, 2);
  assert(Math.abs(many.engines[0].metrics.pixels40.mean! - 0.105) < 1e-10);
  assert.equal(
    cuts.find((x) => x.group === "fixture" && x.round === 2 && x.value === "end")?.engines[0].metrics.pixels40
      .mean,
    0.8,
  );
  ledgerFiles(splitGroup, "strata");
  pass("Strata recover the 1% and 20% pair, and separately the 80% file");
  // First isolate score and time losses. Then introduce a prime failure to cover completion as well.
  const adverse = structuredClone(raw);
  for (const r of adverse.trials) {
    const slower = r.engine === one.name;
    const time = slower ? 600 : 50;
    r.trace = {
      status: "ok",
      reason: "",
      wall: time + 15,
      callback: time,
      first: time + 2,
      ready: time + 12,
      visible: true,
      units: 1,
      broken: 0,
      denied: 0,
      uncaught: 0,
    };
    if (r.stage === "quality") {
      const q: Quality = {};
      for (const key of keysFor("pptx")) q[key] = count(Number(slower === lower(key)), 1);
      r.q = q;
    }
  }
  const loss = analyze(adverse);
  assert(
    loss.summary.sections.every((s) =>
      s.measures.every((m) =>
        m.pairs[0].metrics.every((k) => k.key === "complete" || (k.bWins === 3 && k.aWins === 0)),
      ),
    ),
  );
  assert(markdown(adverse, loss).includes("0 / 0 / 3"));
  ledgerFiles(adverse, "all-loss");
  const every = structuredClone(adverse);
  for (const r of every.trials) {
    if (r.stage === "prime" && r.engine === one.name) {
      r.trace = {
        ...r.trace,
        status: "error",
        reason: "api-rejected",
        callback: null,
        first: null,
        ready: null,
        units: 0,
        visible: false,
      };
    }
  }
  const fullLoss = analyze(every);
  assert(
    fullLoss.summary.sections.every((s) =>
      s.measures.every((m) =>
        m.pairs[0].metrics.every((k) => k.n === 3 && k.bWins === 3 && !k.aWins && !k.same),
      ),
    ),
  );
  assert.equal(fullLoss.summary.audit.failed, 18);
  assert.deepEqual(fullLoss.summary.audit.failedIds, ["P01", "P02", "P03", "Z01", "Z02", "Z03"]);
  ledgerFiles(every, "all-loss-complete");
  pass(
    "Each pair favours the other engine, including whole-task completion after a controlled prime failure",
  );
  // Hand-specified differences across formats. Large file effects cancel only with correct pairing.
  const pairedSamples: Sample[] = (["docx", "pptx", "xlsx"] as const).flatMap((fmt, index) =>
    [1, 2, 3, 4, 5].map((i) => {
      const id = ["D", "P", "X"][index] + (20 + i);
      return { id, fmt, group: "fixture", source: "original", sha256: digest(id), bytes: id.length };
    }),
  );
  const pairedRaw: Raw = {
    plan: {
      ...plan,
      samples: pairedSamples,
      inputs: jsonHash(pairedSamples.map((s) => [s.id, s.sha256])),
      selection: jsonHash(pairedSamples),
      libraries: { docx: [one, two], pptx: [one, two], xlsx: [one, two] },
    },
    refs: [],
    trials: [],
  };
  for (const task of schedule(pairedRaw.plan)) {
    const weak = task.engine === one.name;
    const slower = task.round === 3 ? !weak : weak;
    const time = 50 * Number(task.id.slice(-1)) + (slower ? 100 : 0) + task.trial * 2;
    const failed = weak && task.stage === "prime";
    const t: Trial = {
      ...task,
      time: new Date().toISOString(),
      trace: {
        status: failed ? "error" : "ok",
        reason: failed ? "api-rejected" : "",
        first: failed ? null : time + 1,
        callback: failed ? null : time,
        ready: failed ? null : time + 8,
        wall: time + 10,
        units: failed ? 0 : 1,
        visible: !failed,
        denied: 0,
        broken: 0,
        uncaught: 0,
      },
    };
    if (task.stage === "quality") {
      const scores: Quality = {};
      for (const key of keysFor(task.fmt)) {
        const penalty = ["pixels20", "pixels40", "pixels60", "perceptual"].includes(key);
        const pass = Number(weak === penalty);
        const at = key.startsWith("second") ? "2!A1" : "1!A1";
        scores[key] = {
          state: "measured",
          pass,
          total: 1,
          value: pass,
          detail:
            task.fmt === "xlsx" && !pass && key !== "initialSheet"
              ? [{ at, expected: "control", got: "different" }]
              : [],
        };
      }
      t.q = scores;
    }
    pairedRaw.trials.push(t);
  }
  const pairedFacts = analyze(pairedRaw);
  for (const part of pairedFacts.summary.sections) {
    for (const r of part.measures) {
      for (const k of r.pairs[0].metrics) {
        const ms = k.key.endsWith("-ms");
        const delta = ms
          ? r.round === 3
            ? -100
            : 100
          : ["pixels20", "pixels40", "pixels60", "perceptual"].includes(k.key)
            ? 1
            : -1;
        assert.deepEqual(
          [k.n, k.meanAminusB, k.ci, k.lead],
          [5, delta, [delta, delta], ms && r.round === 3 ? "A" : "B"],
        );
        if (ms) {
          assert.deepEqual([k.joint, k.similarMain, k.tradeoff], [5, 0, r.round === 3 ? 5 : 0]);
          const summary = r.engines[0].metrics[k.key];
          assert.equal(summary.betweenFileMAD, 50);
          assert.equal(summary.worst[0].id.endsWith("25"), true);
          if (r.round === 1) assert.equal(summary.withinFileMAD, k.key.startsWith("fresh") ? 2 : 3);
        }
      }
    }
    for (const test of part.sensitivity[0].tests) {
      const reversed = test.key.endsWith("-ms");
      assert.equal(test.reversal, reversed);
      assert.equal(test.result, reversed ? "conditional" : "stable");
    }
  }
  const docSection = pairedFacts.summary.sections.find((s) => s.fmt === "docx")!;
  const controls = pairedSamples.map(({ id }) => ({
    id,
    cross: { reference: digest(["D21", "D22", "P21"].includes(id) ? "same" : id) },
  }));
  const subset = sourceSensitivity(docSection, pairedFacts.files, controls);
  assert.deepEqual(subset[0].repeated, [["D21", "D22"]]);
  assert.equal(subset[0].tests.length, 13);
  for (const t of subset[0].tests) {
    assert.deepEqual(t.ids, ["D23", "D24", "D25"]);
    assert.deepEqual([t.result, t.n, t.persists], ["insufficient", 3, false]);
    if (t.key === "characters")
      assert(t.cells.every((c) => c.delta === -1 && !c.clear && c.ci?.every((a) => a === -1)));
  }
  assert.deepEqual(
    sourceSensitivity(
      pairedFacts.summary.sections.find((s) => s.fmt === "pptx")!,
      pairedFacts.files,
      controls,
    ),
    [],
  );
  const extraTwo = ["D26", "D27"].flatMap((id) =>
    pairedFacts.files.filter((f) => f.id === "D25").map((f) => ({ ...f, id })),
  );
  const expanded = structuredClone(docSection);
  for (const t of expanded.sensitivity[0].tests) {
    t.ids.push("D26", "D27");
    t.n += 2;
  }
  const enlarged = sourceSensitivity(
    expanded,
    [...pairedFacts.files, ...extraTwo],
    [...controls, ...["D26", "D27"].map((id) => ({ id, cross: { reference: digest(id) } }))],
  );
  for (const t of enlarged[0].tests) {
    assert.deepEqual(t.ids, ["D23", "D24", "D25", "D26", "D27"]);
    assert.equal(t.persists, !t.key.endsWith("-ms"));
  }
  const changedMembership = structuredClone(docSection);
  changedMembership.sensitivity[0].tests[0].ids.pop();
  rejects("unaccounted paired member during repeated-field check", () =>
    sourceSensitivity(changedMembership, pairedFacts.files, controls),
  );
  assert.equal(verifyStatistics(pairedFacts, subset).verifiedStability, 36 + 13);
  const badRetain = structuredClone(subset);
  badRetain[0].tests[0].persists = true;
  rejects("retaining an underpowered repeated-field check", () => verifyStatistics(pairedFacts, badRetain));
  const tabSubset = sourceSensitivity(
    pairedFacts.summary.sections.find((s) => s.fmt === "xlsx")!,
    pairedFacts.files,
    controls.map((r) => ({
      ...r,
      expected: { gridTabs: [{ position: r.id === "X21" ? 2 : 1, edgeSpace: r.id === "X22" }] },
    })),
  );
  assert.deepEqual(tabSubset[0].specialTabs, ["X21", "X22"]);
  assert.deepEqual(tabSubset[0].repeated, []);
  assert.equal(tabSubset[0].tests.length, 10);
  for (const test of tabSubset[0].tests) {
    assert.deepEqual(test.ids, ["X23", "X24", "X25"]);
    assert.deepEqual([test.result, test.n, test.persists], ["insufficient", 3, false]);
  }
  assert.equal(verifyStatistics(pairedFacts, tabSubset).verifiedStability, 36 + 10);
  const lostTab = structuredClone(tabSubset);
  lostTab[0].specialTabs.pop();
  rejects("missing chart or whitespace tab exclusion", () => verifyStatistics(pairedFacts, lostTab));
  pass("Chart tabs and edge spaces require a second, independently checked comparison");
  save(join(out, "repeats.json"), { purpose: "control", subset, enlarged, tabSubset });
  pass(
    "Omitting repeated fields keeps three insufficient, preserves five stable files and never drops a different format",
  );
  const stats = verifyStatistics(pairedFacts);
  assert.equal(stats.verifiedStability, 13 + 13 + 10);
  const wrongEstimate = structuredClone(pairedFacts);
  wrongEstimate.summary.sections[0].measures[0].pairs[0].metrics[0].ci = [9, 11];
  rejects("altered paired interval", () => verifyStatistics(wrongEstimate));
  const wrongStability = structuredClone(pairedFacts);
  const timeFlip = wrongStability.summary.sections[0].sensitivity[0].tests.find(
    (v) => v.key === "warm-ready-ms",
  )!;
  assert.equal(timeFlip.reversal, true);
  timeFlip.reversal = false;
  rejects("hidden timing reversal", () => verifyStatistics(wrongStability));
  pass(
    "Independent integer redraws verify varying intervals, all-round file intersections and changing directions",
  );
  // This artificial pair is generated entirely from the control inputs. No measured run is used here.
  const comparisonCase = structuredClone(pairedRaw);
  const exactBoundaries = (t: Trial, second: boolean) => {
    if (t.stage !== "fresh" || t.engine !== two.name || t.round !== 1 || !["X22", "X23"].includes(t.id))
      return;
    const delay = t.id === "X22" ? (second ? 132.3 : 100.3) : second ? 193.8 : 161.5;
    Object.assign(t.trace, { first: delay, callback: delay, ready: delay, wall: delay + 10 });
  };
  for (const t of comparisonCase.trials) {
    if (t.stage === "fresh") {
      const delay = t.engine === one.name ? 400 : 100;
      Object.assign(t.trace, { first: delay + 1, callback: delay, ready: delay + 8, wall: delay + 10 });
    }
    exactBoundaries(t, false);
    if (t.stage === "quality") t.coverage = { units: 1, tokens: 1, images: 0, ink: 10 };
  }
  const controlData = (raw: Raw) => {
    assert.equal(raw.plan.purpose, "control");
    return {
      raw,
      ...analyze(raw),
      attempts: jsonHash(raw.trials),
      receipt: jsonHash(raw),
      events: jsonHash(raw.plan.started),
    };
  };
  const earlier = controlData(comparisonCase);
  const adverseCase = structuredClone(comparisonCase);
  adverseCase.plan.started = new Date(Date.parse(comparisonCase.plan.started) + 1000).toISOString();
  rejects("copy with new start", () => reconcile(earlier, controlData(adverseCase)));
  for (const t of adverseCase.trials) {
    exactBoundaries(t, true);
    if (t.engine !== one.name || t.round !== 1) continue;
    if (t.id === "D21" && t.stage === "quality") t.trace.units = 2;
    if (t.id === "P21" && t.stage === "quality") t.coverage!.ink = 11;
    if (t.id === "X21" && t.stage === "fresh")
      Object.assign(t.trace, { first: 491, callback: 490, ready: 498, wall: 500 });
  }
  const decided = reconcile(earlier, controlData(adverseCase));
  const decision = decided.result;
  assert.equal(decision.within, 537);
  assert.deepEqual(
    [decision.changedAttempts, decision.auxiliaryDifferences, decision.over, decision.unavailable],
    [1, 1, 3, 0],
  );
  assert.deepEqual(
    [decision.accepted.length, decision.withdrawn.length, decision.insufficient.length],
    [4, 23, 9],
  );
  assert(
    decision.accepted.every((item) => item.fmt === "xlsx" && !item.key.endsWith("-ms") && item.lead === "B"),
  );
  assert(
    decision.insufficient.every(
      (item) => item.key.startsWith("warm-") && item.firstReversal && item.secondReversal,
    ),
  );
  assert(
    decided.timings.every(
      (t) => t.id === "X21" && t.difference === 90 && t.tolerance! >= 80 && t.tolerance! < 82,
    ),
  );
  for (const [fmt, n, reason] of [
    ["docx", 10, "fixed-observation-changed"],
    ["pptx", 10, "auxiliary-coverage-changed"],
    ["xlsx", 3, "timing-outside-or-unavailable"],
  ] as const) {
    const lost = decision.withdrawn.filter((r) => r.fmt === fmt);
    assert.equal(lost.length, n);
    for (const d of lost) assert.deepEqual(d.reasons, [reason]);
  }
  save(join(out, "decisions.json"), { purpose: "control", source: "paired", ...decided });
  pass(
    "Known controls through the reconciliation rules reject copied attempts and separate fixed, auxiliary and timing withdrawals",
  );
  const renamed = structuredClone(pairedRaw);
  for (const d of new Set(Object.values(renamed.plan.libraries).flat())) d.name = swap(d.name);
  for (const t of renamed.trials) t.engine = swap(t.engine);
  const reread = analyze(renamed);
  assert.deepEqual(
    reread.files.map((f) => ({ ...f, engine: swap(f.engine) })),
    pairedFacts.files,
  );
  for (const [index, part] of reread.summary.sections.entries())
    assert.deepEqual(part.sensitivity[0].tests, pairedFacts.summary.sections[index].sensitivity[0].tests);
  const pairedDir = ledgerFiles(pairedRaw, "paired");
  const diagnostic = await browser.newPage({ viewport: { width: 390, height: 820 } });
  await diagnostic.goto(pathToFileURL(join(pairedDir, "report.html")).href);
  await diagnostic
    .locator("#section")
    .selectOption(String(pairedFacts.summary.sections.findIndex((s) => s.fmt === "xlsx")));
  await diagnostic.locator("#metric").selectOption("initialSheet");
  assert.match(await diagnostic.locator("#direction").innerText(), /仅作记录/);
  assert.match(await diagnostic.locator("#basis").innerText(), /保存时的活动标签/);
  assert.match(await diagnostic.locator("#pair").innerText(), /左高.*右高/);
  assert.match(await diagnostic.locator("#summary").innerText(), /最低读数/);
  await diagnostic.locator("#metric").selectOption("literalWindow");
  assert.match(await diagnostic.locator("#direction").innerText(), /越大越好/);
  await diagnostic.close();
  pass("Tab-name agreement describes the starting position without treating it as a winner");
  pass(
    "All three formats, file-paired intervals and MAD, reversal, speed-quality tradeoff, name exchange and loss on every measure",
  );
  const updated = structuredClone(raw);
  updated.plan.libraries.pptx![0].version = "control-2";
  for (const row of updated.trials.filter((r) => r.engine === one.name && r.stage === "quality")) {
    if (row.id === "P01" || row.id === "P03") {
      const result = await pageFor(browser, { width: 1280, height: 900 });
      try {
        await result.page.evaluate(() => {
          (window as unknown as { odbTask: () => Promise<void> }).odbTask = async () => {
            document.getElementById("host")!.innerHTML =
              '<div class="paper" style="width:100px;height:100px"><svg height="100" width="100"><rect width="15" height="100" fill="black"/></svg></div>';
          };
        });
        row.trace = await measure(result, one, 3000);
        const resultGrade = await grade(result.page, one, target);
        row.q = resultGrade.q;
        row.coverage = resultGrade.coverage;
      } finally {
        await result.context.close();
      }
    }
  }
  const change = compare(raw, updated, "version");
  const changed = change.deltas.filter((d) => d.key === "pixels40" && d.round === 1 && d.engine === one.name);
  for (const [id, want] of Object.entries({
    P01: "regressed",
    P03: "improved",
    P02: "unchanged",
    Z02: "incomparable",
  }))
    assert.equal(changed.find((v) => v.id === id)!.result, want);
  save(join(out, "version-delta.json"), changed);
  ledgerFiles(updated, "version");
  rejects("version mismatch in reproduction", () => compare(raw, updated, "reproduce"));
  pass("All-loss scenario still reports; same-rule version trace classifies all four outcomes");

  // Inspect realistic positioned HTML, two worksheets and raster images through the same production extractors.
  const scenarios = [
    ["D11", "docx", "exact"],
    ["D12", "docx", "columns"],
    ["D13", "docx", "omission"],
    ["X11", "xlsx", "exact"],
    ["X12", "xlsx", "negative"],
    ["X13", "xlsx", "decimals"],
    ["X14", "xlsx", "alignment"],
    ["X15", "xlsx", "formatting"],
    ["X16", "xlsx", "data"],
    ["X17", "xlsx", "second"],
    ["X18", "xlsx", "initial"],
    ["X19", "xlsx", "first-text"],
    ["P11", "pptx", "exact"],
    ["P12", "pptx", "replace"],
    ["P13", "pptx", "move"],
    ["P14", "pptx", "shrink"],
    ["P15", "pptx", "extra-frame"],
    ["P16", "pptx", "wide-frame"],
  ] as const;
  const cases: Sample[] = scenarios.map(([id, fmt, feature]) => ({
    id,
    fmt,
    feature,
    group: "fixture",
    source: "analytic",
    bytes: feature.length,
    sha256: digest(id + feature),
  }));
  const documentDemo = synthetic("probe");
  const bookDemo = { ...synthetic("probe"), code: "sheetjs", mode: "cells" as const, selector: ".grid" };
  const examples: Raw = {
    plan: {
      ...plan,
      samples: cases,
      inputs: jsonHash(cases.map((c) => [c.id, c.sha256])),
      selection: jsonHash(scenarios),
      libraries: { docx: [documentDemo], pptx: [documentDemo], xlsx: [bookDemo] },
    },
    refs: [],
    trials: [],
  };
  const scene = await pageFor(browser, { width: 1280, height: 900 });
  const draw = join(out, "raster");
  mkdirSync(draw);
  const referencePicture = new PNG({ width: 100, height: 100 });
  referencePicture.data.fill(255);
  for (let r = 10; r < 50; r++)
    for (let c = 10; c < 50; c++) referencePicture.data.fill(0, (r * 100 + c) * 4, (r * 100 + c) * 4 + 3);
  writeFileSync(join(draw, "page-001.png"), PNG.sync.write(referencePicture));
  const dot = new PNG({ width: 20, height: 20 });
  dot.data.fill(255);
  for (let i = 0; i < 400; i++) dot.data.fill(0, i * 4, i * 4 + 3);
  const black = PNG.sync.write(dot).toString("base64"),
    plain = PNG.sync.write(white).toString("base64");
  const demoTruth = (s: Sample) => {
    const t = origin();
    t.fmt = s.fmt;
    if (s.fmt === "docx") {
      t.headers = ["h"];
      t.tables = ["SS"];
      t.tokens = [token("h", 0.103, 0.055), token("a", 0.103, 0.355), token("b", 0.603, 0.355)];
      t.source.paragraphs = ["H", "A", "B"];
    } else if (s.fmt === "xlsx") {
      t.sheets = [dump, { ...dump, sheet: "check" }];
      t.source.sheets = [sheet, { ...sheet, name: "check" }];
    } else {
      t.resources = ["data:image/png;base64," + black];
      t.raster = draw;
      t.pics = [box];
      t.source.slides = [""];
    }
    return t;
  };
  for (const task of schedule(examples.plan)) {
    const sample = cases.find((s) => s.id === task.id)!,
      kind = sample.feature!;
    const decl = task.fmt === "xlsx" ? bookDemo : documentDemo;
    await reset(scene.page);
    await scene.page.evaluate(
      ({ kind, fmt, plain, black }) => {
        const w = window as unknown as {
          odbTask: () => Promise<void>;
          tabs: string[];
          sheetName: string;
          sheet: (i: number) => Promise<void>;
        };
        const host = document.getElementById("host")!;
        w.odbTask = async () => {
          if (fmt === "docx") {
            const el = (s: string, x: number, y: number) =>
              '<span style="position:absolute;left:' + x + "px;top:" + y + 'px">' + s + "</span>";
            host.innerHTML =
              '<section class="paper" style="position:relative;width:1000px;height:1000px;font:10px/10px monospace">' +
              el(kind === "omission" ? "Z" : "H", 100, 50) +
              (kind === "columns"
                ? el("B", 600, 350) + el("A", 100, 350)
                : el("A", 100, 350) + (kind === "omission" ? "" : el("B", 600, 350))) +
              "<table><tr><td></td>" +
              (kind === "omission" ? "" : "<td></td>") +
              "</tr></table></section>";
          } else if (fmt === "xlsx") {
            w.tabs = ["report", "check"];
            w.sheet = async (i) => {
              w.sheetName = w.tabs[i];
              const align = kind === "alignment" ? "left" : "right";
              const amount = kind === "negative" ? "12.00" : kind === "decimals" ? "-12.0" : "-12.00";
              const badStyle = kind === "formatting";
              const stale = kind === "data";
              const incorrect = (i === 1 && kind === "second") || (i === 0 && kind === "first-text");
              host.innerHTML =
                '<table class="grid" style="text-align:right;white-space:nowrap"><tbody>' +
                '<tr><td colspan="' +
                (badStyle ? 1 : 2) +
                '" style="vertical-align:' +
                (badStyle ? "top;white-space:normal" : "bottom") +
                '">' +
                (incorrect ? "Plan" : "Budget") +
                '</td></tr><tr><td style="vertical-align:bottom;text-align:' +
                align +
                '">' +
                amount +
                "</td>" +
                '<td style="vertical-align:bottom">' +
                (stale ? "6.00" : "3.00") +
                '</td><td style="vertical-align:bottom">' +
                (stale ? "35%" : "25%") +
                '</td><td style="vertical-align:bottom">' +
                (stale ? "2021-09-06" : "2021-09-05") +
                "</td></tr>" +
                "<tr><td></td></tr>".repeat(6) +
                '<tr><td></td><td></td><td></td><td></td><td style="vertical-align:bottom">End</td></tr></tbody></table>';
            };
            await w.sheet(kind === "initial" ? 1 : 0);
          } else {
            const x = kind === "move" ? 55 : kind === "shrink" ? 20 : 10,
              y = kind === "shrink" ? 20 : 10,
              n = kind === "shrink" ? 20 : 40;
            host.innerHTML =
              '<section class="paper" style="width:100px;height:100px;position:relative;background:white"><img alt="" style="position:absolute;top:' +
              y +
              "px;left:" +
              x +
              "px;height:" +
              n +
              "px;width:" +
              n +
              'px" src="data:image/png;base64,' +
              (kind === "replace" ? plain : black) +
              '"></section>';
            if (kind === "extra-frame")
              host.insertAdjacentHTML(
                "beforeend",
                '<section class="paper" style="width:100px;height:100px;background:white"></section>',
              );
            if (kind === "wide-frame") host.querySelector<HTMLElement>(".paper")!.style.width = "103px";
          }
        };
      },
      { fmt: sample.fmt, kind, plain, black },
    );
    const time = new Date().toISOString();
    const trace = await measure(scene, decl, 3000);
    assert.equal(trace.status, "ok", sample.id);
    const tr: Trial = { ...task, time, trace };
    if (task.stage === "quality") {
      const obtained = await grade(scene.page, decl, demoTruth(sample));
      const q = obtained.q;
      tr.q = q;
      tr.coverage = obtained.coverage;
      if (sample.fmt === "docx") {
        if (kind === "exact")
          for (const k of [
            "characters",
            "precision",
            "adjacent",
            "ordered",
            "layout1",
            "samePage",
            "line",
            "table",
            "header",
            "pages",
          ])
            assert.equal(q[k].value, 1, "browser " + k);
        else if (kind === "columns") {
          known(q.characters, 3, 3);
          known(q.adjacent, 0, 2);
          known(q.ordered, 2, 3);
        } else {
          known(q.header, 0, 1);
          known(q.table, 0, 1);
          known(q.pdfTokens, 1, 3);
        }
      } else if (sample.fmt === "xlsx") {
        if (kind === "exact") for (const k of keysFor("xlsx")) assert.equal(q[k].value, 1, "browser " + k);
        if (kind === "negative") {
          known(q.number, 2, 3);
          known(q.numberTextWindow, 2, 3);
          known(q.display, 5, 6);
          known(q.negative, 0, 1);
        }
        if (kind === "decimals") {
          known(q.number, 3, 3);
          known(q.numberTextWindow, 2, 3);
          known(q.display, 5, 6);
        }
        if (kind === "formatting") {
          known(q.display, 6, 6);
          known(q.wrap, 5, 6);
          known(q.vertical, 5, 6);
          known(q.alignment, 5, 6);
          known(q.merge, 0, 1);
        }
        if (kind === "initial") {
          known(q.initialSheet, 0, 1);
          known(q.secondDisplay, 5, 5);
          known(q.display, 6, 6);
        }
        if (kind === "first-text") {
          known(q.literal, 1, 2);
          known(q.literalWindow, 0, 1);
          known(q.display, 5, 6);
          known(q.displayWindow, 4, 5);
          known(q.secondLiteral, 1, 1);
          known(q.secondDisplay, 5, 5);
        }
        if (kind === "second") {
          known(q.initialSheet, 1, 1);
          known(q.literal, 2, 2);
          known(q.display, 6, 6);
          known(q.secondLiteral, 0, 1);
          known(q.secondDisplay, 4, 5);
        }
        if (kind === "data") {
          known(q.numberWindow, 1, 3);
          known(q.numberText, 1, 3);
          known(q.display, 3, 6);
          known(q.displayWindow, 2, 5);
          known(q.formula, 0, 1);
          known(q.percent, 0, 1);
          known(q.date, 0, 1);
        }
        if (kind === "alignment") {
          known(q.display, 6, 6);
          known(q.horizontal, 5, 6);
          known(q.vertical, 6, 6);
        }
      } else {
        known(q.center, Number(kind !== "move"), 1);
        known(q.size, Number(kind !== "shrink"), 1);
        known(q.bitmap, Number(kind !== "replace"), 1);
        known(q.crop20, Number(kind !== "replace"), 1);
        known(q.picture, Number(["exact", "extra-frame", "wide-frame"].includes(kind)), 1);
        known(q.pages, Number(kind !== "extra-frame"), 1);
        known(q.aspect, Number(kind !== "wide-frame"), 1);
        if (kind === "extra-frame") {
          known(q.pixels40, 0, 10000);
          assert.deepEqual(q.pages.state === "measured" && q.pages.detail, [
            { at: "file", expected: 1, got: 2 },
          ]);
        }
        known(q.overlap, Number(kind !== "move"), 1);
      }
    }
    examples.trials.push(tr);
  }
  await scene.context.close();
  const exampleDir = ledgerFiles(examples, "real-controls");
  // Every quality field must reach the report on at least one exact and one
  // deviating observation in each round. Missing values cannot count for either.
  const verifiedExamples = verifyReport(exampleDir);
  const fields = new Set((["docx", "pptx", "xlsx"] as const).flatMap(keysFor));
  assert.equal(fields.size, 45);
  for (const round of [1, 2, 3]) {
    const observed = verifiedExamples.trials.filter((t) => t.round === round && t.stage === "quality");
    assert.equal(observed.length, 18);
    for (const key of fields) {
      const values = observed.flatMap((t) => {
        const item = t.q?.[key];
        return item?.state === "measured" ? [item.value] : [];
      });
      const exact = lower(key) ? 0 : 1;
      assert(values.includes(exact) && values.some((v) => v !== exact), "missing contrast for " + key);
    }
  }
  pass("All 45 quality fields have observed agreement and disagreement in every browser control round");
  const printed = readFileSync(join(exampleDir, "report.md"), "utf8");
  assert(printed.includes("P12 0.00%") && printed.includes("X12 83.33%") && printed.includes("D13 0.00%"));
  pass(
    "Browser columns, independent signed amounts, decimals, computed alignment, second tab, swapped bitmap, translation and shrink through the report",
  );

  const incompleteAddresses = structuredClone(examples);
  const amount = incompleteAddresses.trials.find((t) => t.id === "X16" && t.q)?.q?.display;
  assert(amount?.state === "measured");
  amount.detail.pop();
  rejects("omitted cell difference", () => validate(incompleteAddresses));
  const broken = (label: string, fn: (r: Raw) => void) => {
    const copy = structuredClone(raw);
    fn(copy);
    rejects(label, () => validate(copy));
  };
  broken("removed failed record", (r) => {
    r.trials.splice(
      r.trials.findIndex((t) => t.trace.status === "error"),
      1,
    );
  });
  broken("incorrect status", (r) => {
    r.trials.find((t) => t.trace.status === "error")!.trace.status = "ok";
  });
  broken("duplicate attempt", (r) => {
    r.trials[1] = r.trials[0];
  });
  broken("input digest", (r) => {
    r.plan.samples[0].sha256 = digest("different");
  });
  broken("impossible timestamp", (r) => {
    r.trials.find((t) => t.trace.status === "ok")!.trace.ready = -1;
  });
  broken("bad denominator", (r) => {
    const q = r.trials.find((t) => t.q?.pixels40.state === "measured")!.q!.pixels40;
    if (q.state === "measured") q.total++;
  });
  broken("unmeasurable as failure", (r) => {
    r.trials.find((t) => t.q?.pixels40.state === "unmeasurable")!.q!.pixels40 = incomplete("error");
  });
  for (const name of [
    "report.html",
    "report.md",
    "summary.json",
    "files.jsonl",
    "strata.md",
    "strata.jsonl",
    "records.jsonl",
  ]) {
    const path = join(dir, name),
      bytes = readFileSync(path);
    const seal = join(dir, "sha256.json"),
      signatures = readFileSync(seal);
    appendFileSync(path, name.endsWith("jsonl") ? "{}\n" : " ");
    const changed = JSON.parse(signatures.toString());
    changed[name] = digest(readFileSync(path));
    writeFileSync(seal, JSON.stringify(changed));
    rejects("modified " + name + " and outer checksum", () => verifyReport(dir));
    writeFileSync(path, bytes);
    writeFileSync(seal, signatures);
  }
  verifyReport(dir);
  save(join(out, "negative.json"), caught);
  pass("Tampering, misclassification, missing and duplicate attempts fail the integrity checks");
  save(join(out, "results.json"), {
    date: new Date().toISOString(),
    tests: notes,
    counterexamples: caught,
    analyticAttempts: raw.trials.length,
    scenarioAttempts: examples.trials.length,
    eventAttempts: mixed.trials.length,
    actualAttempts: raw.trials.length + examples.trials.length + mixed.trials.length,
    actualCollector: true,
  });
  console.log("PASS", notes.length, "groups,", caught.length, "counterexamples");
} finally {
  await browser.close();
}
