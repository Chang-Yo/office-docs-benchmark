import { strict as assert } from "node:assert";
import { parseArgs } from "node:util";
import { resolve } from "node:path";
import { existsSync } from "node:fs";
import { isFormat } from "../harness/shared.ts";
import { root, read, formats, checked, fileOf, save, inspect, reason, type Selection } from "./input.ts";
import { suites, prepare, verifyFrozen, loadSet, sampleSet, type Suite } from "./plan.ts";
import { run, lines } from "./run.ts";
import { comparison, verifyReport, publishReport, explain } from "./report.ts";
import { analyze } from "./analysis.ts";
import { relativeTo } from "./view.ts";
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
    baseline: { type: "string" },
    help: { type: "boolean" },
  },
});
const help =
  "node standard/cli.ts verify | screen-landing | prepare | run | report | verify-report | explain | relative | reproduce | version\n" +
  "  --suite " +
  suites.join("|") +
  " --cache CACHE --out DIR --format docx|pptx|xlsx --libs name,name --lite PACKAGE\n" +
  "  --id FD01 --metric pixels40 | --baseline NAME | --before DIR --after DIR | --pilot --ids FD01,FP01 | --resume";
if (!op || v.help) {
  console.log(help);
  process.exit(0);
}
assert(!rest.length && suites.includes(v.suite as Suite), help);
assert(v.baseline === undefined || op === "relative", "--baseline is an output option for relative only");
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
} else if (op === "screen-landing") {
  // Rebuild the initial availability group. A later survey cannot change the frozen inputs.
  const ledger = path(v.before);
  const failed = loadSet("online").excluded.filter((s) => s.reason === "http-403");
  const archived = loadSet("archive").samples.filter(
    (s) => s.source.startsWith("zenodo-") && failed.some((x) => x.id === s.id && x.sha256 === s.sha256),
  );
  assert.equal(archived.length, 108);
  const items = lines<{ id: string; step: string; status: string; sha256: string }>(ledger).filter(
    (r) => r.step === "item",
  );
  assert.deepEqual(
    items.map((r) => [r.id, r.sha256]),
    archived.map((s) => [s.id, s.sha256]),
  );
  const selected: Selection = { samples: [], reserve: [], excluded: [], gaps: [] };
  for (const [i, s] of archived.entries()) {
    const { id, fmt, source, sha256, language, band } = s;
    const record = /^https:\/\/zenodo\.org\/api\/records\/(\d+)\/files\/[^/?#]+\/content$/.exec(s.url!)!;
    const url = "https://zenodo.org/records/" + record[1];
    const state = items[i].status;
    assert(
      /^(verified|cache|file-(?:http-\d{3}|network)|page-(?:http-\d{3}|network)|no-unique-link|not-attempted|digest|length)$/.test(
        state,
      ),
    );
    if (state === "verified" || state === "cache") {
      const b = checked(fileOf(s, cache), s);
      try {
        await inspect(b, fmt, true);
      } catch (e) {
        selected.excluded.push({ id, fmt, source, sha256, band, url, reason: reason(e) });
        continue;
      }
      selected.samples.push({
        id,
        fmt,
        source,
        group: "landing",
        sha256,
        bytes: s.bytes,
        language,
        band,
        url,
      });
    } else selected.excluded.push({ id, fmt, source, sha256, band, url, reason: state });
  }
  if (selected.excluded.length) selected.gaps.push("unavailable " + selected.excluded.length);
  save(dir(), selected);
  console.log(
    "landing",
    selected.samples.length,
    "byte-identical, eligible;",
    selected.excluded.length,
    "gaps",
  );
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
  const raw = verifyReport(dir());
  console.log("verified", raw.plan.purpose, raw.trials.length, "positions");
} else if (op === "relative") {
  const base = v.baseline;
  assert(base, "supply --baseline");
  const { summary } = analyze(verifyReport(dir()));
  const comparisons = summary.sections
    .filter((s) => !fmt || s.fmt === fmt)
    .flatMap((s) =>
      s.measures.flatMap((m) =>
        m.pairs.flatMap((p) =>
          p.metrics.flatMap((metric) => {
            if (v.metric && v.metric !== metric.key) return [];
            const result = relativeTo(p.a, p.b, metric, base);
            return result ? [{ fmt: s.fmt, group: s.group, round: m.round, ...result }] : [];
          }),
        ),
      ),
    );
  assert(comparisons.length, "no pair for this baseline, format or metric");
  console.log(
    JSON.stringify(
      {
        plan: summary.plan,
        baseline: base,
        audit: {
          unique: summary.audit.unique,
          tasks: summary.audit.tasks,
          failed: summary.audit.failed,
          failedIds: summary.audit.failedIds,
          tool: summary.audit.tool,
        },
        comparisons,
      },
      null,
      2,
    ),
  );
} else if (op === "explain") {
  assert(v.id, "supply --id");
  console.log(JSON.stringify(explain(verifyReport(dir()), v.id, v.metric), null, 2));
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
