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
import { analyze, compare, validate, intervals, difference, type Raw } from "./analysis.ts";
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
known(sign.display, 5, 6);
known(sign.negative, 0, 1);
known(sign.alignment, 6, 6);
const fraction = ledger(expectedCells.map((v, i) => (i === 1 ? { ...v, text: "-12.0" } : v)));
known(fraction.number, 3, 3);
known(fraction.display, 5, 6);
const left = ledger(expectedCells.map((v, i) => (i === 1 ? { ...v, hAlign: "left" } : v)));
known(left.horizontal, 5, 6);
known(left.vertical, 6, 6);
known(left.display, 6, 6);
const fail = ledger([], "wrong");
for (const k of keysFor("xlsx")) assert.equal(fail[k].value, 0, "empty Excel " + k);
for (const [s, v] of [
  ["(1,200.00)", -1200],
  ["-20%", -0.2],
  ["$34", null],
  ["1,00", null],
  ["01/02/03", null],
] as const)
  assert.equal(numberOnScreen(s), v);
assert.equal(canvasGrid([]).method, "unobserved");
pass(
  "Independent signed amounts, visible precision, styles, tabs, text cell types, formulas and address boundaries",
);
known(count(0, 1), 0, 1);
assert.equal(na("none").value, null);
assert.equal(missing("test").value, null);
rejects("impossible fraction", () => count(2, 1));
rejects("division by zero", () => count(0, 0));
assert.deepEqual(intervals([7, 7, 7]), [7, 7]);
assert.equal(intervals([1]), null);
for (const k of ["fresh", "warm"])
  for (const v of ["callback", "first", "ready"]) {
    const key = k + "-" + v + "-ms";
    assert.equal(difference(key, 100, 132), "unchanged");
    assert.equal(difference(key, 100, 132.01), "regressed");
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
  source: "analytic",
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
  await view.locator("article button").first().click();
  assert.match(await view.locator("#explain").innerText(), /"pass": 8000/);
  await view.locator("#close").click();
  await view.locator("#section").selectOption({ index: 1 });
  await view.locator("#metric").selectOption("pixels40");
  assert.match(await view.locator("#summary").innerText(), /有效 1 \/ 3/);
  assert((await view.locator("#pair").innerText()).includes(emptyPair));
  assert(await view.evaluate(() => document.documentElement.scrollWidth <= 390));
  await view.close();
  pass("1%, 20%, 80% sorting, measured zero vs missing vs rejection, disjoint quality, HTML and Markdown");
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
  // Deliberately adverse synthetic ledger. Both named engines succeed but one loses every score and time.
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
    ["P11", "pptx", "exact"],
    ["P12", "pptx", "replace"],
    ["P13", "pptx", "move"],
    ["P14", "pptx", "shrink"],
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
              host.innerHTML =
                '<table class="grid" style="text-align:right;white-space:nowrap"><tbody>' +
                '<tr><td colspan="2" style="vertical-align:bottom">Budget</td></tr><tr><td style="vertical-align:bottom;text-align:' +
                align +
                '">' +
                amount +
                "</td>" +
                '<td style="vertical-align:bottom">3.00</td><td style="vertical-align:bottom">25%</td><td style="vertical-align:bottom">2021-09-05</td></tr>' +
                "<tr><td></td></tr>".repeat(6) +
                '<tr><td></td><td></td><td></td><td></td><td style="vertical-align:bottom">End</td></tr></tbody></table>';
            };
            await w.sheet(0);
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
        } else {
          known(q.header, 0, 1);
          known(q.table, 0, 1);
          known(q.pdfTokens, 1, 3);
        }
      } else if (sample.fmt === "xlsx") {
        if (kind === "exact") for (const k of keysFor("xlsx")) assert.equal(q[k].value, 1, "browser " + k);
        if (kind === "negative") {
          known(q.number, 2, 3);
          known(q.display, 5, 6);
          known(q.negative, 0, 1);
        }
        if (kind === "decimals") {
          known(q.number, 3, 3);
          known(q.display, 5, 6);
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
        known(q.picture, Number(kind === "exact"), 1);
        known(q.overlap, Number(kind !== "move"), 1);
      }
    }
    examples.trials.push(tr);
  }
  await scene.context.close();
  const exampleDir = ledgerFiles(examples, "real-controls");
  const printed = readFileSync(join(exampleDir, "report.md"), "utf8");
  assert(printed.includes("P12 0.00%") && printed.includes("X12 83.33%") && printed.includes("D13 0.00%"));
  pass(
    "Browser columns, independent signed amounts, decimals, computed alignment, second tab, swapped bitmap, translation and shrink through the report",
  );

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
  for (const name of ["report.html", "report.md", "summary.json", "files.jsonl", "records.jsonl"]) {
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
    actualAttempts: raw.trials.length + examples.trials.length,
    actualCollector: true,
  });
  console.log("PASS", notes.length, "groups,", caught.length, "counterexamples");
} finally {
  await browser.close();
}
