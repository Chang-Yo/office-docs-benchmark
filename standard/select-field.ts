// Optional audit of the public sampling frame. Running the benchmark only needs the pinned selection.
import { strict as assert } from "node:assert";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse } from "csv-parse/sync";
import {
  checkPython,
  obtainNotices,
  publicFile,
  prepareExport,
  csvCells,
  fieldCache,
  localExport,
} from "./field.ts";
import { type Format } from "../harness/shared.ts";
import {
  type Selection,
  type Sample,
  loadSelection,
  formats,
  save,
  checked,
  log,
  reason,
  fetchOne,
  fetchNamed,
  fileOf,
  inspect,
  jsonHash,
} from "./input.ts";

const [location, choice] = process.argv.slice(2);
assert(
  location && ["screen", "confirm", "pilot", "enumerate", "validate-csv", "grid"].includes(choice),
  "node --use-env-proxy standard/select-field.ts NEW_CACHE enumerate|pilot|screen|confirm|validate-csv|grid",
);
const dir = resolve(location);
mkdirSync(dir, { recursive: true });
const ledger = join(dir, "screen-" + Date.now() + ".jsonl");
const signatures = {
  documents: { bytes: 5543123, sha256: "faa70536405eecf09e6e1d1e417939d0d1c27cd0849bf4439c993021af51c2cb" },
  renders: { bytes: 3933669, sha256: "f5684a114673bd114388672e72572b6092a1e1610237ea63c7c9e6b4b0b68e72" },
  text: { bytes: 6002265, sha256: "29f3889e47becd360939cc2700febe4434237be3532734e188188675804e84f7" },
};
type Row = Record<string, string>;
async function records(id: keyof typeof signatures) {
  const file = join(dir, id + ".csv");
  const item = { ...signatures[id], id, url: publicFile("index/" + id + ".csv") };
  await fetchNamed(item, file, ledger);
  return (parse(checked(file, item), { bom: true, columns: true, skip_empty_lines: true }) as Row[]).filter(
    (v) => v.source === "napierone",
  );
}
const docs = await records("documents");
const renders = new Map(
  (await records("renders"))
    .filter((r) => r.method === (r.format === "pptx" ? "native" : "xps"))
    .map((r) => [r.document, r]),
);
const text = new Map((await records("text")).map((r) => [r.document, r]));
const selection: Selection = { samples: [], excluded: [], reserve: [], gaps: [] };
const all = new Set(
  ["fixtures", "revisit", "archive", "stability", "generated", "bad"].flatMap((n) =>
    loadSelection(n).samples.map((s) => s.sha256),
  ),
);
const bands: Sample[][] = Array.from({ length: 12 }, () => []);
const probes: Sample[] = [];
const ordinal = (a: Sample, b: Sample) =>
  a.sha256 === b.sha256 ? (a.url! < b.url! ? -1 : 1) : a.sha256 < b.sha256 ? -1 : 1;
for (const doc of docs) {
  const fmt = doc.format as Format;
  const i = formats.indexOf(fmt);
  assert(i >= 0);
  const x = fmt === "xlsx";
  const r = renders.get(doc.document),
    t = text.get(doc.document);
  const number = doc.document.split("/").at(-1)!.split("-")[0];
  const path = "documents/" + fmt + "/napierone/" + number + "-" + fmt;
  assert(/^\d{4}$/.test(number) && doc.document === path + "." + fmt);
  const id = ["ND", "NP", "NX"][i] + number;
  const base = { id, fmt, sha256: doc.document_sha256, source: "napierone" };
  const skipped = (reason: string) => selection.excluded.push({ ...base, reason });
  const reserved = Number(number) <= 10;
  if (reserved) skipped("probe");
  const length = x ? Number(t?.text_bytes) : Number(r?.pages);
  if (
    !r ||
    r.status !== "rendered" ||
    Number(r.hidden_slides) ||
    !doc.pdf ||
    doc.pdf_note ||
    Number(doc.document_bytes) > 4000000 ||
    !(Number(doc.pdf_bytes) > 0 && Number(doc.pdf_bytes) <= 6000000)
  ) {
    if (!reserved) skipped("not-in-export-frame");
    continue;
  }
  if (
    x &&
    (!t ||
      t.document_sha256 !== doc.document_sha256 ||
      t.status !== "exported" ||
      t.method !== "Excel UTF-8 CSV by worksheet")
  ) {
    if (!reserved) skipped("csv-unavailable");
    continue;
  }
  const upper = x ? [2048, 10000, 50000, 2500000] : [2, 4, 8, 16];
  const j = upper.findIndex((n) => length >= 1 && length <= n);
  if (!reserved && j === -1) {
    skipped("outside-length-bands");
    continue;
  }
  assert(doc.pdf === path + ".pdf");
  if (x) assert(t && t.text === "text/" + fmt + "/napierone/" + number + "-" + fmt + "." + fmt + ".txt");
  const sample: Sample = {
    ...base,
    group: choice === "confirm" ? "confirm" : "field",
    band: j < 0 ? "probe" : "Q" + (j + 1),
    bytes: Number(doc.document_bytes),
    url: publicFile(doc.document),
    officeExport: {
      url: publicFile(x ? t!.text : doc.pdf),
      sha256: x ? t!.text_sha256 : doc.pdf_sha256,
      bytes: Number(x ? t!.text_bytes : doc.pdf_bytes),
      units: Number(x ? t!.sections : r.pages),
      type: x ? "csv" : "pdf",
    },
  };
  assert(/^[0-9a-f]{64}$/.test(sample.sha256) && /^[0-9a-f]{64}$/.test(sample.officeExport!.sha256));
  if (reserved) probes.push(sample);
  else bands[i * 4 + j].push(sample);
}
assert.equal(docs.length, new Set(docs.map((r) => r.document)).size);
console.log(
  "Frame",
  docs.length,
  "eligible by band",
  bands.map((a) => a.length),
  "pre-excluded",
  selection.excluded.length,
);
if (choice === "enumerate") process.exit(0);
// Separate, unscored coordinate check. Do not replace any rejected candidate.
if (choice === "grid") {
  const out = join(dir, "selection.json");
  assert(!existsSync(out), "use an empty directory");
  const previous = loadSelection("confirm");
  for (const n of ["field", "confirm"]) {
    const prior = loadSelection(n);
    for (const v of [...prior.samples, ...prior.excluded]) all.add(v.sha256);
  }
  selection.excluded = [];
  await obtainNotices(dir, ledger, ["xlsx"]);
  const pool = bands.slice(8).flat();
  for (const band of ["Q1", "Q2", "Q3", "Q4"]) {
    const first = previous.reserve.filter((s) => s.fmt === "xlsx" && s.band === band).slice(0, 8);
    assert.equal(first.length, 8);
    for (const { id, fmt, sha256, source } of first) {
      const s = pool.find((t) => t.id === id);
      assert(s && s.band === band && s.sha256 === sha256 && s.fmt === fmt && s.source === source);
      const item: Sample = { id, fmt, sha256, source, band, bytes: s.bytes, url: s.url, group: "holdout" };
      let status = "selected";
      if (all.has(sha256)) status = "duplicate";
      else {
        all.add(sha256);
        try {
          await fetchOne(item, dir, ledger);
          await inspect(checked(fileOf(item, dir), item), fmt, true);
        } catch (e) {
          status = reason(e);
          if (status === "http-429") throw e;
        }
      }
      if (status === "selected") selection.samples.push(item);
      else selection.excluded.push({ id, fmt, sha256, source, band, reason: status });
      log(ledger, { id, band, decision: status, time: new Date().toISOString() });
    }
  }
  if (selection.excluded.length) selection.gaps.push("no substitutions: " + selection.excluded.length);
  save(out, selection);
  console.log("Grid", selection.samples.length, "eligible", selection.excluded.length, "excluded");
  process.exit(0);
}
// Reference-only holdout. Never run any renderer or reassign the original selection.
if (choice === "validate-csv") {
  const out = join(dir, "csv-audit.json");
  assert(!existsSync(out), "use a new directory for each validation");
  const original = loadSelection("field");
  const reserved = new Set(original.reserve.map((s) => s.id));
  const candidates = bands.slice(8).flatMap((b) =>
    b
      .filter((s) => reserved.has(s.id))
      .sort(ordinal)
      .slice(0, 16),
  );
  assert.equal(candidates.length, 64);
  for (const s of original.samples) all.add(s.sha256);
  await obtainNotices(dir, ledger, ["xlsx"]);
  const results = [];
  let failures = 0;
  for (const s of candidates) {
    const ref = s.officeExport!;
    const identity = { id: s.id, band: s.band, sha256: s.sha256, csv: ref.sha256 };
    if (all.has(s.sha256)) {
      results.push({ ...identity, status: "duplicate" });
      continue;
    }
    all.add(s.sha256);
    try {
      await fetchOne(s, dir, ledger);
      const source = await inspect(checked(fileOf(s, dir), s), "xlsx");
      const target = localExport(s, fieldCache(dir));
      await fetchNamed({ ...ref, id: s.id + "-ref" }, target, ledger);
      const raw = checked(target, { ...ref, id: s.id + "-ref" });
      const baseline = csvCells(raw, source, ref.units, "selection");
      const revised = csvCells(raw, source, ref.units);
      const sheets = revised.map((sheet, i) => ({
        index: i + 1,
        origin: source.sheets[i].origin ?? "A1",
        selection: baseline[i].anchor,
        measurement: sheet.anchor,
      }));
      assert(
        sheets.every((sh) => /^[A-Z]{1,3}[1-9][0-9]{0,6}$/.test(sh.origin)),
        "invalid-xml",
      );
      results.push({ ...identity, status: "verified", sheets });
    } catch (e) {
      const status = e instanceof Error && e.name === "CsvError" ? "export-parse" : reason(e);
      const temporary = /^(timeout|http-|digest|size|fetch failed|input-error|redirect)/.test(status);
      if (temporary) failures++;
      results.push({ ...identity, status });
      if (status === "http-429") throw e;
    }
  }
  const rows = results.flatMap((v) => ("sheets" in v && v.sheets ? v.sheets : []));
  const pass = (r: { eligible: number; equal: number }) => r.eligible > 0 && r.eligible === r.equal;
  const summary = {
    candidates: candidates.length,
    verified: results.filter((r) => r.status === "verified").length,
    sheets: rows.length,
    before: rows.filter((v) => pass(v.selection)).length,
    after: rows.filter((v) => pass(v.measurement)).length,
    gained: rows.filter((v) => !pass(v.selection) && pass(v.measurement)).length,
    lost: rows.filter((v) => pass(v.selection) && !pass(v.measurement)).length,
    withoutText: rows.filter((v) => !v.measurement.eligible).length,
    conflicts: rows.filter((v) => v.measurement.eligible !== v.measurement.equal).length,
    failures,
  };
  save(out, { summary, results });
  console.log(summary);
  assert.equal(failures, 0, "incomplete validation. Retain evidence and retry from a fresh directory");
  process.exit(0);
}
console.log(checkPython());
await obtainNotices(dir, ledger);
async function qualify(s: Sample) {
  await fetchOne(s, dir, ledger);
  const bytes = checked(fileOf(s, dir), s);
  await inspect(bytes, s.fmt);
  const ref = s.officeExport!;
  ref.products = await prepareExport(s, bytes, dir, ledger);
  return s;
}
if (choice === "pilot") {
  for (const s of probes.filter((s) => s.officeExport!.type === "csv" || s.officeExport!.units <= 16)) {
    try {
      await qualify(s);
      console.log("pilot", s.id, s.officeExport!.units, Object.keys(s.officeExport!.products!).length);
    } catch (e) {
      console.log(s.id, reason(e));
    }
  }
  process.exit(0);
}
const plan = join(dir, "selection.json");
assert(!existsSync(plan), "never replace an existing selection");
const quota = choice === "confirm" ? 8 : 16;
let population = docs.length;
if (choice === "confirm") {
  // The original, ordered reserve is the whole sampling frame for this check.
  const first = loadSelection("field");
  const remaining = new Set(first.reserve.map((r) => r.id));
  population = remaining.size;
  assert.equal(population, 9282);
  for (const v of [...first.samples, ...first.excluded]) all.add(v.sha256);
  selection.excluded = [];
  const held = first.reserve.filter((v) => v.fmt === "xlsx");
  for (let i = 0; i < bands.length; i++) {
    const candidates = bands[i].filter((s) => remaining.has(s.id)).sort(ordinal);
    const { fmt, band } = candidates[0];
    assert.deepEqual(
      candidates.map((v) => [v.id, v.sha256]),
      first.reserve.filter((v) => v.fmt === fmt && v.band === band).map((v) => [v.id, v.sha256]),
    );
    if (fmt === "xlsx") {
      const csv = held.filter((v) => v.band === band).slice(0, 16);
      assert.equal(csv.length, 16);
      for (const sample of csv) {
        selection.excluded.push({ ...sample, reason: "csv-holdout" });
        all.add(sample.sha256);
      }
      candidates.splice(0, csv.length);
    }
    bands[i] = candidates;
  }
}
const ranks = join(dir, "ranked-inputs.json");
const ids = bands.map((b) => b.sort(ordinal).map((s) => s.id));
if (existsSync(ranks)) assert.equal(jsonHash(JSON.parse(readFileSync(ranks, "utf8"))), jsonHash(ids));
else save(ranks, ids);
for (const list of bands) {
  const start = selection.samples.length;
  for (let p = 0; p < list.length;) {
    const n = Math.min(3, quota - (selection.samples.length - start));
    if (!n) {
      for (const { id, fmt, sha256, source, band } of list.slice(p))
        selection.reserve.push({ id, fmt, sha256, source, band, reason: "quota" });
      break;
    }
    const pending = list.slice(p, p + n);
    p += pending.length;
    const results = await Promise.all(
      pending.map(async (s) => {
        if (all.has(s.sha256)) return "duplicate";
        try {
          await qualify(s);
          return "";
        } catch (e) {
          if (reason(e) === "export-tool" || reason(e) === "http-429") throw e;
          return reason(e) === "input-error" && e instanceof Error && e.name === "CsvError"
            ? "export-parse"
            : reason(e);
        }
      }),
    );
    for (const [i, s] of pending.entries()) {
      const { id, fmt, sha256, source, band } = s;
      const why = all.has(s.sha256) ? "duplicate" : results[i];
      if (why) selection.excluded.push({ id, fmt, sha256, source, band, reason: why });
      else {
        all.add(s.sha256);
        selection.samples.push(s);
      }
      log(ledger, { time: new Date().toISOString(), id, decision: why || "selected", band });
    }
  }
  const got = selection.samples.length - start;
  if (got !== quota) selection.gaps.push(list[0].fmt + " " + list[0].band + " missing " + (quota - got));
  console.log(
    new Date().toISOString(),
    list[0].fmt,
    list[0].band,
    got,
    "eligible",
    selection.samples.length,
    "total",
  );
}
const selected = [...selection.samples, ...selection.excluded, ...selection.reserve];
assert.equal(selected.length, population);
assert.equal(new Set(selected.map((s) => s.id)).size, population);
save(plan, selection);
console.log(
  "Selected",
  selection.samples.length,
  "excluded",
  selection.excluded.length,
  "reserve",
  selection.reserve.length,
  "gaps",
  selection.gaps,
);
