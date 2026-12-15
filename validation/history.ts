// Compare measurement behavior, never compare the renderer rankings of unlike experiments.
import { strict as assert } from "node:assert";
import { join } from "node:path";
import { read, hashes, jsonHash } from "../standard/input.ts";
import { lines, planFiles } from "../standard/run.ts";
import { loadSet, verifyFrozen, type Plan, type Trial } from "../standard/plan.ts";
import type { Findings } from "../standard/analysis.ts";

const previous = "0f0af8dc9021f7f36e2663bca0912636d55da8deea80877d0fbcc187cd09c817";
const roots = process.argv.slice(2);
assert(roots.length && roots.length <= 3, "node validation/history.ts earlier [author [review]]");
const settings = new Map<string, string>();
for (const [i, root] of roots.entries()) {
  const freeze = i ? verifyFrozen() : previous;
  const results = [];
  for (const [name, suite, n] of [
    ["three", "core", 3645],
    ["more", "online", 4617],
    ["robust", "robust", 11910],
  ] as const) {
    const path = join(root, name);
    const raw = read<{ content: Record<string, string> }>(join(path, "raw.sha256.json"));
    assert.deepEqual(raw.content, hashes(path, planFiles));
    const expectedFiles = [
      ...planFiles,
      "raw.sha256.json",
      "summary.json",
      "files.jsonl",
      "report.md",
      "report.html",
      ...(i ? ["strata.md", "strata.jsonl"] : []),
    ];
    assert.deepEqual(read(join(path, "sha256.json")), hashes(path, expectedFiles), "changed report " + name);
    const plan = read<Plan>(join(path, "plan.json"));
    assert.equal(plan.freeze, freeze);
    assert.equal(plan.suite, suite);
    assert(!plan.privateReference && plan.purpose === "official");
    assert.deepEqual(plan.samples, loadSet(suite).samples);
    if (!i) settings.set(name, jsonHash(plan.libraries));
    else assert.equal(settings.get(name), jsonHash(plan.libraries));
    const all = lines<Trial>(join(path, "records.jsonl"));
    const summary = read<Findings["summary"]>(join(path, "summary.json"));
    assert.equal(all.length, n);
    assert.equal(summary.plan, jsonHash(plan));
    assert.equal(summary.audit.tasks, all.length);
    const bad = new Set(plan.samples.filter((v) => v.group === "bad").map((v) => v.id));
    const events = [];
    const addresses = [];
    let failed = 0,
      tool = 0,
      timeout = 0,
      blocked = 0;
    for (const [line, r] of all.entries()) {
      assert.equal(r.index, line + 1);
      const t = r.trace;
      if (t.status === "tool") tool++;
      else if (t.status !== "ok") failed++;
      if (t.status === "timeout") timeout++;
      if (t.reason.startsWith("blocked-")) blocked++;
      const info = { id: r.id, index: r.index, engine: r.engine, round: r.round };
      if (
        bad.has(r.id) &&
        !t.denied &&
        t.uncaught > 0 &&
        (t.status === "blank" || t.reason === "api-rejected")
      ) {
        events.push({ ...info, status: t.status, reason: t.reason, uncaught: t.uncaught });
      }
      if (r.fmt !== "xlsx" || !r.q) continue;
      for (const [key, q] of Object.entries(r.q)) {
        if (q.state !== "measured" || key === "initialSheet" || q.total - q.pass <= 12) continue;
        const cells = q.detail.flatMap((d) => d.at.split(","));
        const missing = q.total - q.pass;
        assert.equal(new Set(cells).size, cells.length);
        assert.equal(cells.length, i ? missing : 12);
        addresses.push({ ...info, key, missing, listed: cells.length, unlisted: missing - cells.length });
      }
    }
    if (suite === "robust") {
      for (const s of summary.sections.filter((g) => g.group === "bad")) {
        for (const e of s.measures[0].engines) {
          const affected = all.filter((t) => bad.has(t.id) && t.engine === e.name && t.fmt === s.fmt);
          const risk = affected.filter(
            ({ trace: t }) =>
              t.status !== "tool" &&
              (t.denied > 0 || t.uncaught > 0 || t.status === "crash" || t.status === "timeout"),
          ).length;
          const extra: number = events.filter(
            (t) => t.engine === e.name && all[t.index - 1].fmt === s.fmt,
          ).length;
          assert.equal(e.abnormal!.risk + (i ? 0 : extra), risk);
        }
      }
    }
    results.push({
      name,
      positions: all.length,
      failed,
      tool,
      timeout,
      blocked,
      concurrent: events,
      overTwelve: addresses.length,
      filesWithLongLists: new Set(addresses.map((v) => v.id)).size,
      missingAddressEntries: addresses.reduce((s, v) => s + v.missing, 0),
      unlistedAddressEntries: addresses.reduce((s, v) => s + v.unlisted, 0),
      first: addresses[0],
    });
  }
  console.log(JSON.stringify({ role: ["earlier", "author", "review"][i], freeze, results }));
}
