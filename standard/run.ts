import { strict as assert } from "node:assert";
import { existsSync, readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Browser } from "playwright-core";
import { PNG } from "pngjs";
import { fieldCache, referenceHashes } from "./field.ts";
import { type Format } from "../harness/shared.ts";
import { type Sample, checked, read, log, save, fileOf, inspect, jsonHash } from "./input.ts";
import {
  launch,
  browserBuild,
  officialBrowser,
  kitHash,
  bounded,
  emptyTrace,
  pageFor,
  install,
  measure,
  reset,
  type Declaration,
  type Room,
} from "./browser.ts";
import { crossReference, description, calibration, truth, grade, type Truth } from "./truth.ts";
import { absent, incomplete, missing } from "./scores.ts";
import {
  type Plan,
  type Machine,
  type Trial,
  type ReferenceLog,
  type Task,
  type Suite,
  environment,
  schedule,
  sealInputs,
  roster,
  sampleSet,
  loadSet,
  fast,
  profiles,
  verifyFrozen,
  folderHash,
  components,
  hashes,
  requirePublishedLibraries,
} from "./plan.ts";
export const lines = <T>(file: string): T[] => {
  if (!existsSync(file)) return [];
  const text = readFileSync(file, "utf8");
  if (!text) return [];
  assert(text.endsWith("\n"), "incomplete line");
  return text
    .slice(0, -1)
    .split("\n")
    .map((row) => JSON.parse(row) as T);
};
type Parameters = {
  suite: Suite;
  cache: string;
  out: string;
  office?: string;
  lite?: string;
  fmt?: Format;
  ids?: string[];
  libraries: string[];
  pilot: boolean;
  resume: boolean;
};
const now = () => new Date().toISOString();
const separation = (host: Machine) => ({ ...host, frameMs: [] });
const fingerprint = (p: Parameters) => (p.pilot ? jsonHash(components()) : verifyFrozen());
const referencePath = (p: Parameters) =>
  p.suite === "field" || p.suite === "confirm" ? fieldCache(p.cache) : p.office;
const makePlan = (p: Parameters, samples: Sample[], host: Machine): Plan => ({
  schema: 2,
  started: now(),
  purpose: p.pilot ? "pilot" : "official",
  suite: p.suite,
  freeze: fingerprint(p),
  inputs: sealInputs(samples, p.cache),
  selection: jsonHash(loadSet(p.suite)),
  samples,
  libraries: roster(samples, p.libraries, p.lite),
  host,
  ...(p.office ? { privateReference: folderHash(p.office) } : {}),
  ...(p.suite === "field" || p.suite === "confirm"
    ? { publicReference: referenceHashes(samples, p.cache) }
    : {}),
});
export const planFiles = ["plan.json", "records.jsonl", "references.jsonl", "events.jsonl"];
function saveRaw(out: string) {
  const content = hashes(out, planFiles);
  save(join(out, "raw.sha256.json"), { finished: now(), content });
}
export function loadRaw(out: string) {
  const receipts = read<{ content: Record<string, string> }>(join(out, "raw.sha256.json"));
  assert.deepEqual(receipts.content, hashes(out, planFiles), "a raw file changed");
  const plan = read<Plan>(join(out, "plan.json"));
  const trials = lines<Trial>(join(out, "records.jsonl"));
  const refs = lines<ReferenceLog>(join(out, "references.jsonl"));
  return { plan, trials, refs };
}
export async function snapshot(room: Room) {
  const b = await room.page.screenshot({
    animations: "disabled",
    caret: "hide",
    timeout: 5000,
  });
  const png = PNG.sync.read(b);
  const px = png.data;
  assert.deepEqual(room.page.viewportSize(), { width: png.width, height: png.height });
  assert(png.width >= 800 && png.height >= 600);
  // Same instant, two regions. Pixels outside the original corner may carry
  // all the contrast. Neither count identifies readable text.
  let ink = 0,
    viewportInk = 0;
  for (let y = 0; y < png.height; y++) {
    for (let x = 0, i = 4 * y * png.width; x < png.width; x++, i += 4) {
      if (Math.max(Math.abs(px[i] - px[0]), Math.abs(px[i + 1] - px[1]), Math.abs(px[i + 2] - px[2])) <= 20)
        continue;
      viewportInk++;
      if (x < 800 && y < 600) ink++;
    }
  }
  return { ink, viewportInk };
}
async function references(p: Parameters, plan: Plan, events: string) {
  const ledger = join(p.out, "references.jsonl");
  if (fast(p.suite)) {
    if (!existsSync(ledger)) writeFileSync(ledger, "", { flag: "wx" });
    return;
  }
  const rows = lines<ReferenceLog>(ledger);
  assert.deepEqual(
    rows.map((r) => r.id),
    plan.samples.slice(0, rows.length).map((s) => s.id),
  );
  const browser = await launch();
  try {
    for (const s of plan.samples.slice(rows.length)) {
      const b = checked(fileOf(s, p.cache), s);
      const t = await truth(s, b, referencePath(p));
      const cross = await crossReference(browser, b, t);
      const check = await calibration(t);
      const entry: ReferenceLog = { id: s.id, expected: description(t), cross, calibration: check };
      log(ledger, entry);
      if (cross.status === "conflict") log(events, { time: now(), event: "reference-conflict", id: s.id });
      if (s === plan.samples.at(-1) || plan.samples.indexOf(s) % 25 === 0)
        console.log("reference", s.id, cross.status);
    }
  } finally {
    await browser.close();
  }
}
async function closeRoom(room: Room) {
  await bounded(room.context.close(), 12000, "context-close");
}
export async function run(p: Parameters) {
  assert(!p.office || p.suite === "archive", "private reader only for archive");
  assert(p.pilot || !p.ids, "specified ids are diagnostic only");
  assert(p.resume === existsSync(p.out), "use a new output path or explicitly resume an interrupted run");
  if (!p.pilot) assert.equal(browserBuild(), kitHash, "see README: set ODB_CHROME before formal measurement");
  if (!p.resume) mkdirSync(p.out, { recursive: true });
  const samples = sampleSet(p.suite, p.fmt, p.ids);
  const name = join(p.out, "plan.json"),
    records = join(p.out, "records.jsonl"),
    events = join(p.out, "events.jsonl");
  assert(!existsSync(join(p.out, "raw.sha256.json")), "completed runs are immutable");
  const device = await launch();
  let host: Machine;
  try {
    host = await environment(device);
    if (!p.pilot) assert.equal(host.browser, officialBrowser);
  } finally {
    await device.close();
  }
  const draft = makePlan(p, samples, host);
  if (!p.pilot) requirePublishedLibraries(draft.libraries);
  const plan = p.resume ? read<Plan>(name) : draft;
  if (p.resume) {
    assert.deepEqual(
      { ...draft, started: plan.started, host: separation(draft.host) },
      { ...plan, host: separation(plan.host) },
      "cannot resume a different plan",
    );
  } else save(name, plan);
  log(events, { time: now(), event: p.resume ? "resumed" : "start", host });
  console.log("input", plan.inputs, "samples", samples.length);
  await references(p, plan, events);
  const tasks = schedule(plan),
    previous = lines<Trial>(records);
  assert(previous.length <= tasks.length);
  previous.forEach((v, i) =>
    assert(
      Object.entries(tasks[i]).every(([k, x]) => v[k as keyof Task] === x),
      "wrong task sequence",
    ),
  );
  const byId = new Map(samples.map((s) => [s.id, s]));
  const verification = lines<ReferenceLog>(join(p.out, "references.jsonl"));
  const refs = new Map(verification.map((r) => [r.id, r]));
  let browser: Browser | undefined, room: Room | undefined, blocked: string | undefined;
  let current = "",
    d: Declaration | undefined,
    bytes: Buffer | undefined,
    reference: Truth | undefined;
  let needsBrowser = true;
  let lastPrint = 0;
  const print = (r: Trial) => {
    if (Date.now() - lastPrint > 30000 || r.index === tasks.length) {
      console.log(now(), r.index + "/" + tasks.length, r.id, r.engine, r.stage, r.trace.status);
      lastPrint = Date.now();
    }
  };
  const shutdown = async () => {
    if (room) {
      try {
        await closeRoom(room);
      } catch {
        needsBrowser = true;
      }
      room = undefined;
    }
  };
  try {
    for (const task of tasks.slice(previous.length)) {
      const s = byId.get(task.id)!;
      const instant = s.id + "-" + task.round;
      if (instant !== current) {
        current = instant;
        bytes = checked(fileOf(s, p.cache), s);
        reference = undefined;
        if (fast(p.suite) && s.group !== "bad") await inspect(bytes, s.fmt, true);
      }
      if (task.stage !== "warm") await shutdown();
      if (task.stage === "warm" && !room && !blocked) blocked = "warm-session-lost";
      const time = now();
      if (task.stage === "warm" && blocked) {
        const failure = blocked === "warm-session-lost" || blocked === "tool";
        const row = {
          ...task,
          time,
          trace: emptyTrace(failure ? "tool" : "error", failure ? "warm-session-lost" : "blocked-" + blocked),
        };
        log(records, row);
        print(row);
        continue;
      }
      if (!browser || needsBrowser || !browser.isConnected() || task.round !== tasks[task.index - 2]?.round) {
        await shutdown();
        if (browser) await bounded(browser.close(), 20000, "browser-close");
        browser = await launch();
        needsBrowser = false;
        const actual = await environment(browser);
        assert.deepEqual(separation(actual), separation(plan.host));
        log(events, { time: now(), event: "browser", round: task.round, index: task.index, host: actual });
      }
      assert(bytes);
      d = plan.libraries[s.fmt]!.find((v) => v.name === task.engine)!;
      const reporting = task.stage === "quality";
      if (reporting && !reference) {
        reference = await truth(s, bytes, referencePath(p));
        assert.deepEqual(
          JSON.parse(JSON.stringify(description(reference))),
          refs.get(s.id)?.expected,
          "reference changed",
        );
      }
      const row: Trial = { ...task, time, trace: emptyTrace("tool", "setup") };
      let stage = "setup";
      try {
        if (task.stage === "warm") {
          stage = "reset";
          assert(room);
          await bounded(reset(room.page), 12000, "reset-timeout");
        } else {
          blocked = undefined;
          room = await bounded(pageFor(browser, profiles[task.round - 1], d, p.lite), 30000, "setup-timeout");
          await bounded(install(room.page, d, s.fmt, bytes, reporting), 60000, "install-timeout");
        }
        stage = "capture";
        row.trace = await measure(room, d, fast(p.suite) ? 20000 : 60000, fast(p.suite));
        if (reporting && ["ok", "blank"].includes(row.trace.status)) {
          // Screen evidence is collected on the untimed quality run only.
          stage = "snapshot";
          try {
            row.coverage = { units: 0, tokens: 0, images: 0, ...(await snapshot(room)) };
          } catch {
            log(events, { time: now(), event: "snapshot-unavailable", index: task.index });
          }
        }
        if (reporting && row.trace.status === "ok") {
          stage = "grade";
          const { q, coverage } = await bounded(grade(room.page, d, reference!), 180000, "quality-timeout");
          row.coverage = { ...row.coverage, ...coverage };
          row.q =
            refs.get(s.id)!.cross.status === "conflict" ? absent(s.fmt, missing("reference-conflict")) : q;
        }
      } catch (e) {
        log(events, {
          time: now(),
          index: task.index,
          stage,
          event: "tool-error",
          name: e instanceof Error ? e.name : "other",
        });
        row.trace = emptyTrace("tool", stage);
        needsBrowser = true;
        if (row.q) delete row.q;
      }
      if (reporting && !row.q)
        row.q = absent(
          s.fmt,
          row.trace.status === "tool" ? missing("tool-" + row.trace.reason) : incomplete(row.trace.status),
        );
      if (["timeout", "crash", "tool"].includes(row.trace.status)) {
        blocked = row.trace.status;
        await shutdown();
      }
      log(records, row);
      print(row);
    }
  } finally {
    await shutdown();
    if (browser) await bounded(browser.close(), 20000, "browser-close");
  }
  assert.equal(browserBuild(true), plan.host.browserKit, "browser files changed during the run");
  const final = makePlan(p, samples, plan.host);
  assert.deepEqual(
    { ...final, started: plan.started },
    plan,
    "inputs, reader or tool changed during measurement",
  );
  log(events, {
    time: now(),
    event: "finish",
    tasks: tasks.length,
    freeze: final.freeze,
    inputs: final.inputs,
  });
  saveRaw(p.out);
}
