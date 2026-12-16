import { strict as assert } from "node:assert";
import { cpus, release, totalmem, arch, platform } from "node:os";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Browser } from "playwright-core";
import type { Format } from "../harness/shared.ts";
import {
  type Sample,
  type Selection,
  formats,
  read,
  checked,
  digest,
  hashes,
  list,
  jsonHash,
  loadSelection,
  root,
  here,
  fileOf,
  fetchOne,
  inspect,
  log,
  reason,
} from "./input.ts";
import { type Profile, type Declaration, type Trace, declare, pageFor, browserBuild } from "./browser.ts";
import { generate } from "./cases.ts";
import { checkPython, obtainNotices, prepareExport } from "./field.ts";
import type { description, calibration, grade, DualCheck } from "./truth.ts";
import type { Quality } from "./scores.ts";

export const suites = [
  "core",
  "fixtures",
  "online",
  "landing",
  "field",
  "confirm",
  "archive",
  "stability",
  "generated",
  "bad",
  "robust",
  "corpus-open",
] as const;
export type Suite = (typeof suites)[number];
export const fast = (s: Suite) => ["stability", "generated", "bad", "robust", "corpus-open"].includes(s);
export const manifests = (s: Suite) =>
  s === "core"
    ? ["fixtures", "revisit"]
    : s === "robust"
      ? ["stability", "generated", "bad"]
      : s === "corpus-open"
        ? ["archive"]
        : [s];
// Reconstruct each band's prefix and the untouched tail from the earlier published frame.
function verifyConfirmSelection({ samples, excluded, reserve, gaps }: Selection) {
  const previous = loadSelection("field");
  const other = ["fixtures", "revisit", "archive", "stability", "generated", "bad"].flatMap(
    (name) => loadSelection(name).samples,
  );
  const reserved = excluded.filter((v) => v.reason === "csv-holdout");
  const used = new Set(
    [...other, ...previous.samples, ...previous.excluded, ...reserved].map((v) => v.sha256),
  );
  const identity = (v: Pick<Sample, "id" | "fmt" | "band" | "source" | "sha256">) =>
    [v.id, v.fmt, v.band, v.source, v.sha256].join("/");
  assert.deepEqual(gaps, []);
  assert.equal(previous.reserve.length, 9282);
  assert.deepEqual(
    [...samples, ...excluded, ...reserve].map(identity).sort(),
    previous.reserve.map(identity).sort(),
    "every earlier reserve member must be accounted for",
  );
  for (const fmt of formats) {
    for (const band of ["Q1", "Q2", "Q3", "Q4"]) {
      const same = (s: Pick<Sample, "fmt" | "band">) => s.fmt === fmt && s.band === band;
      const original = previous.reserve.filter(same);
      const skip = fmt === "xlsx" ? 16 : 0;
      assert.deepEqual(reserved.filter(same).map(identity), original.slice(0, skip).map(identity));
      const selected = samples.filter(same);
      const omitted = excluded.filter(same).filter((v) => v.reason !== "csv-holdout");
      const failures = new Set(omitted.map((s) => s.id));
      const end = skip + 8 + omitted.length;
      const prefix = original.slice(skip, end);
      assert.equal(selected.length, 8);
      assert.equal(selected.at(-1)!.id, prefix.at(-1)!.id);
      assert.deepEqual(selected.map(identity), prefix.filter((s) => !failures.has(s.id)).map(identity));
      assert.deepEqual(reserve.filter(same).map(identity), original.slice(end).map(identity));
      for (const s of selected) {
        assert(s.group === "confirm" && s.officeExport && !used.has(s.sha256), s.id);
        used.add(s.sha256);
      }
    }
  }
}
export const loadSet = (s: Suite): Selection => {
  const sets = manifests(s).map(loadSelection);
  if (s === "confirm") verifyConfirmSelection(sets[0]);
  const items = sets.flatMap((v) => v.samples);
  const ids = new Set(items.map((t) => t.id));
  assert.equal(items.length, ids.size, "duplicate ids");
  assert.equal(items.length, new Set(items.map((t) => t.sha256)).size, "duplicate inputs");
  for (const x of items) {
    assert(/^[A-Z]{1,3}\d{1,5}$/.test(x.id) && formats.includes(x.fmt));
    assert(/^[a-f0-9]{64}$/.test(x.sha256) && x.bytes > 0 && x.bytes <= 40000000);
  }
  return {
    samples: items,
    excluded: sets.flatMap((v) => v.excluded),
    reserve: sets.flatMap((v) => v.reserve),
    gaps: sets.flatMap((v) => v.gaps),
  };
};
export const sampleSet = (suite: Suite, fmt?: Format, ids?: string[]) => {
  const all = loadSet(suite).samples;
  const chosen = all.filter((x) => (!fmt || x.fmt === fmt) && (!ids || ids.includes(x.id)));
  assert(chosen.length > 0 && (!ids || ids.length === chosen.length), "unknown or duplicate sample");
  return chosen;
};
export async function prepare(samples: Sample[], cache: string) {
  mkdirSync(cache, { recursive: true });
  const ledger = join(cache, "acquisition-" + Date.now() + ".jsonl");
  if (samples.some((s) => s.group === "field" || s.group === "confirm")) {
    if (samples.some((s) => s.officeExport?.type === "pdf")) checkPython();
    await obtainNotices(cache, ledger, [...new Set(samples.map((s) => s.fmt))]);
  }
  let index = 0,
    failed = 0;
  const worker = async () => {
    while (index < samples.length) {
      const s = samples[index++];
      try {
        const file = fileOf(s, cache);
        if (s.group === "generated" || s.group === "bad") {
          const bytes = await generate(s.fmt, s.group, Number(s.id.slice(2)));
          assert.equal(digest(bytes), s.sha256);
          if (!existsSync(file)) writeFileSync(file, bytes, { flag: "wx" });
          log(ledger, { time: new Date().toISOString(), id: s.id, via: "generate", sha256: s.sha256 });
        } else await fetchOne(s, cache, ledger);
        const b = checked(file, s);
        if (s.group !== "bad") await inspect(b, s.fmt, true);
        if (s.group === "field" || s.group === "confirm") await prepareExport(s, b, cache, ledger);
      } catch (e) {
        failed++;
        log(ledger, { time: new Date().toISOString(), id: s.id, failed: reason(e) });
        console.error(s.id, reason(e));
      }
      if (index % 100 === 0) console.log(index, "/", samples.length);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  console.log(samples.length - failed, "verified,", failed, "gaps");
  assert.equal(failed, 0, "missing or altered input. Inspect the acquisition log. No substitutions.");
}
export { hashes, folderHash } from "./input.ts";
export function components() {
  const files = [
    "LEVELS.md",
    "PROTOCOL.md",
    "package.json",
    "package-lock.json",
    "harness/shared.ts",
    "harness/png.ts",
    "harness/ooxml.ts",
    "harness/py/pdf_chars.py",
    "harness/py/pdf_images.py",
    "harness/py/pdf_raster.py",
    "harness/py/selftest_pdf.py",
    "validation/FIELD-SELECTION.md",
    "validation/LANDING-SELECTION.md",
    "validation/CONFIRM-SELECTION.md",
    "validation/GRID-SELECTION.md",
    "validation/grid.ts",
    "validation/observations.ts",
    "validation/exports.ts",
    "validation/audit.ts",
    "validation/reconcile.ts",
    "validation/study.ts",
    "validation/history.ts",
    "validation/overview.ts",
    "validation/statistics.ts",
    "validation/tsconfig.json",
    ...list(here)
      .filter((k) => k !== "freeze.json")
      .map((k) => "standard/" + k),
  ];
  return hashes(root, files);
}
export function verifyFrozen() {
  const expected = read<{ files: Record<string, string>; created: string }>(join(here, "freeze.json"));
  const current = components();
  assert.deepEqual(current, expected.files, "frozen code, references, or plan changed");
  return jsonHash(expected);
}
export function sealInputs(samples: Sample[], cache: string) {
  for (const s of samples) checked(fileOf(s, cache), s);
  return jsonHash(samples.map((s) => [s.id, s.sha256]));
}
export const environment = async (browser: Browser) => {
  const room = await pageFor(browser, { width: 1280, height: 900 });
  try {
    const runtime = await room.page.evaluate(async () => {
      await document.fonts.ready;
      const ctx = document.createElement("canvas").getContext("2d")!;
      const fontWidths = [
        "Arial",
        "Calibri",
        "Times New Roman",
        "Microsoft YaHei",
        "SimSun",
        "sans-serif",
      ].map((s) => {
        ctx.font = "16px " + s;
        return [s, ctx.measureText("Annual report 123.00 布局测试").width];
      });
      const frames: number[] = [];
      for (let i = 0; i < 8; i++)
        frames.push(await new Promise<number>((resolve) => requestAnimationFrame(resolve)));
      return {
        fontWidths,
        language: navigator.language,
        zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        scale: devicePixelRatio,
        frameMs: frames.slice(1).map((x, i) => x - frames[i]),
      };
    });
    return {
      platform: platform(),
      release: release(),
      arch: arch(),
      node: process.version,
      cpu: cpus()[0].model.trim(),
      logical: cpus().length,
      memoryGiB: Math.round(totalmem() / 2 ** 30),
      browser: browser.version(),
      browserKit: browserBuild(),
      ...runtime,
    };
  } finally {
    await room.context.close();
  }
};
export type Machine = Awaited<ReturnType<typeof environment>>;
export const profiles: Profile[] = [
  { width: 1280, height: 900 },
  { width: 1280, height: 900 },
  { width: 900, height: 720 },
];
export const roster = (samples: Sample[], libraries: string[], lite?: string) => {
  const entries: Partial<Record<Format, Declaration[]>> = {};
  for (const fmt of formats)
    if (samples.some((s) => s.fmt === fmt)) {
      entries[fmt] = declare(fmt, libraries, lite);
      assert(entries[fmt]!.length > 0, "no selected engine supports " + fmt);
    }
  const flat = Object.values(entries).flat();
  for (const name of libraries)
    assert(
      flat.some((d) => d.name === name),
      "unknown library " + name,
    );
  return entries;
};
export type Plan = {
  schema: 2;
  started: string;
  purpose: "official" | "pilot" | "control";
  suite: Suite;
  freeze: string;
  inputs: string;
  selection: string;
  samples: Sample[];
  libraries: ReturnType<typeof roster>;
  host: Machine;
  privateReference?: string;
  publicReference?: string;
};
export type ReferenceLog = {
  id: string;
  expected: ReturnType<typeof description>;
  cross: DualCheck;
  calibration: Awaited<ReturnType<typeof calibration>> | null;
};
export type Stage = "fresh" | "prime" | "warm" | "quality" | "open";
export type Task = {
  index: number;
  id: string;
  fmt: Format;
  engine: string;
  round: number;
  slot: number;
  stage: Stage;
  trial: number;
};
export type Trial = Task & {
  time: string;
  trace: Trace;
  q?: Quality;
  coverage?: Awaited<ReturnType<typeof grade>>["coverage"];
};
export const idKey = (t: Task) => [t.id, t.engine, t.round, t.stage, t.trial].join("/");
export const phase = (suite: Suite, round: number): Stage[] => {
  if (fast(suite)) return ["open"];
  const cold: Stage[] = round === 3 ? ["fresh"] : ["fresh", "fresh", "fresh"];
  const warm: Stage[] =
    round === 3 ? ["prime", "warm", "warm"] : ["prime", "warm", "warm", "warm", "warm", "warm", "warm"];
  return [...(round === 2 ? [...warm, ...cold] : [...cold, ...warm]), "quality"];
};
export const rounds = (suite: Suite) => (fast(suite) ? [1] : [1, 2, 3]);
// Library position is a property of the scheduled slot. No scoring operation looks at the name.
export function schedule(plan: Plan): Task[] {
  const tasks: Task[] = [];
  for (const round of rounds(plan.suite)) {
    const rows = plan.samples
      .map((s, i) => ({ ...s, i, key: digest("rc2-" + round + "-" + s.sha256) }))
      .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    for (const { id, fmt, i } of rows) {
      const libs = plan.libraries[fmt]!;
      const n = libs.length;

      const start = (i + (round === 3 ? 1 : 0)) % n;
      for (let slot = 0; slot < n; slot++) {
        const engine = libs[(start + (round === 2 ? n - slot - 1 : slot)) % n].name;
        const counters = new Map<Stage, number>();
        for (const stage of phase(plan.suite, round)) {
          const trial = (counters.get(stage) ?? 0) + 1;
          counters.set(stage, trial);
          tasks.push({ index: tasks.length + 1, id, fmt, engine, slot: slot + 1, round, stage, trial });
        }
      }
    }
  }
  return tasks;
}

export function requirePublishedLibraries(libs: Plan["libraries"]) {
  const pinned = read<Plan["libraries"]>(join(here, "engines.json"));
  for (const fmt of formats)
    if (libs[fmt]) {
      const entries = libs[fmt]!;
      const included = new Set(entries.map((d) => d.name));
      assert.deepEqual(
        entries,
        pinned[fmt]!.filter((d) => included.has(d.name)),
        "library version or bytes changed. Use --pilot for a version test.",
      );
    }
}
