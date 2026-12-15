import { strict as assert } from "node:assert";
import { parseArgs } from "node:util";
import { resolve } from "node:path";
import { existsSync } from "node:fs";
import { isFormat } from "../harness/shared.ts";
import { root, read, formats, jsonHash } from "./input.ts";
import {
  suites,
  prepare,
  verifyFrozen,
  requirePublishedLibraries,
  loadSet,
  sampleSet,
  type Suite,
} from "./plan.ts";
import { run } from "./run.ts";
import { comparison, verifyReport, publishReport, explain } from "./report.ts";
import { analyze } from "./analysis.ts";
const {
  values: v,
  positionals: [op, ...rest],
} = parseArgs({
  allowPositionals: true,
  strict: true,
  options: {
    suite: { type: "string", default: "core" },
    cache: { type: "string", default: "cache" },
    out: { type: "string" },
    lite: { type: "string" },
    office: { type: "string" },
    format: { type: "string" },
    libs: { type: "string" },
    ids: { type: "string" },
    pilot: { type: "boolean", default: false },
    resume: { type: "boolean", default: false },
    before: { type: "string" },
    after: { type: "string" },
    id: { type: "string" },
    metric: { type: "string" },
    help: { type: "boolean" },
  },
});
const help =
  "node standard/cli.ts verify | prepare | run | report | verify-report | explain | reproduce | version\n" +
  "  --suite " +
  suites.join("|") +
  " --cache CACHE --out DIR --format docx|pptx|xlsx --libs name,name --lite PACKAGE\n" +
  "  --id FD01 --metric pixels40 | --before DIR --after DIR | --pilot --ids FD01,FP01 | --resume";
if (!op || v.help) {
  console.log(help);
  process.exit(0);
}
assert(!rest.length && suites.includes(v.suite as Suite), help);
assert(v.format === undefined || isFormat(v.format), "format must be " + formats.join(", "));
const fmt = v.format;
const suite = v.suite as Suite;
const split = (s?: string) => s?.split(",").map((x) => x.trim());
const samples = () => sampleSet(suite, fmt || undefined, split(v.ids));
const path = (name: string | undefined) => {
  assert(name, "missing path");
  return resolve(name);
};
const dir = () => path(v.out);
const cache = path(v.cache);
const verifyPlan = (file: string) => {
  const raw = verifyReport(file);
  const p = raw.plan;
  if (p.purpose === "official") {
    requirePublishedLibraries(p.libraries);
    assert.equal(p.freeze, verifyFrozen(), "not the published tool");
    const active = loadSet(p.suite);
    assert.equal(jsonHash(active), p.selection);
    assert.deepEqual(
      p.samples,
      active.samples.filter((s) => !!p.libraries[s.fmt]),
    );
  }
  return raw;
};
if (op === "verify") {
  const hashes = verifyFrozen();
  const pkg = read<{
    version: string;
    dependencies: Record<string, string>;
    devDependencies: Record<string, string>;
  }>(resolve(root, "package.json"));
  const lock = read<{ packages: Record<string, { version: string; resolved?: string; integrity?: string }> }>(
    resolve(root, "package-lock.json"),
  );
  for (const [name, expected] of Object.entries({ ...pkg.dependencies, ...pkg.devDependencies })) {
    const folder = "node_modules/" + name;
    const entry = lock.packages[folder];
    assert(entry.integrity?.startsWith("sha512-"));
    assert.equal(expected.startsWith("https://") ? entry.resolved : entry.version, expected);
    assert.equal(read<{ version: string }>(resolve(root, folder, "package.json")).version, entry.version);
  }
  console.log("verified", pkg.version, hashes);
  for (const name of suites) {
    const sel = loadSet(name);
    console.log(
      name,
      "selected",
      sel.samples.length,
      "excluded",
      sel.excluded.length,
      "reserve",
      sel.reserve.length,
    );
  }
} else if (op === "prepare") {
  if (!v.pilot) verifyFrozen();
  await prepare(samples(), cache);
} else if (op === "run") {
  if (!v.pilot) verifyFrozen();
  const libraries = split(v.libs) ?? [];
  assert.equal(libraries.length, new Set(libraries).size, "duplicate library");
  if (v.lite) assert(existsSync(resolve(v.lite, "package.json")), "use --lite with the package folder");
  await run({
    suite,
    out: dir(),
    cache,
    fmt: fmt || undefined,
    ids: split(v.ids),
    libraries,
    lite: v.lite ? path(v.lite) : undefined,
    office: v.office ? path(v.office) : undefined,
    pilot: v.pilot,
    resume: v.resume,
  });
  const raw = publishReport(dir());
  const audit = analyze(raw).summary.audit;
  console.log(
    "reported",
    audit.tasks,
    "positions,",
    audit.failed,
    "non-completions,",
    audit.tool.length,
    "tool failures,",
    audit.conflicts.length,
    "reference conflicts",
  );
} else if (op === "report") {
  publishReport(dir());
} else if (op === "verify-report") {
  const raw = verifyPlan(dir());
  console.log("verified", raw.plan.purpose, raw.trials.length, "positions");
} else if (op === "explain") {
  assert(v.id, "supply --id");
  console.log(JSON.stringify(explain(verifyPlan(dir()), v.id, v.metric), null, 2));
} else if (op === "version" || op === "reproduce") {
  const summary = comparison(path(v.before), path(v.after), op, dir());
  console.log({
    files: summary.unique,
    positions: summary.positions,
    changes: summary.changes.length,
    readers: summary.readers.length,
    within: summary.timeWithin,
    over: summary.timeOver,
    unavailable: summary.timeUnavailable,
    classification: summary.classification,
  });
} else throw Error(help);
