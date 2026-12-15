import { strict as assert } from "node:assert";
import { fidelityOf, aspectMatched, lcsLength, type Token } from "../harness/shared.ts";
import { count, na, missing, type Reading, type Quality, type Detail } from "./scores.ts";
import type { Truth } from "./truth.ts";
import type { Observation } from "./browser.ts";
import { matching } from "./visual.ts";

const chars = (s: string) => Array.from(s.normalize("NFC").replace(/\s/gu, ""));
function overlap(a: string[], b: string[]) {
  const avail = new Map<string, number>();
  for (const s of b) avail.set(s, (avail.get(s) ?? 0) + 1);
  let n = 0;
  for (const s of a) {
    const left = avail.get(s) ?? 0;
    if (left) {
      n++;
      avail.set(s, left - 1);
    }
  }
  return n;
}
const bigrams = (a: string[]) => a.slice(1).map((s, i) => a[i] + s);
export function charScores(source: string[], rendered: string[]) {
  let budget = 30_000_000;
  const data: {
    common: number;
    ref: number;
    out: number;
    order: number;
    adj: number;
    subsequence: number;
  }[] = [];
  for (let i = 0; i < Math.max(source.length, rendered.length); i++) {
    const a = chars(source[i] ?? ""),
      b = chars(rendered[i] ?? "");
    // Matching ends always belong to some longest common subsequence. Bound the remaining work.
    let prefix = 0,
      suffix = 0;
    const shorter = Math.min(a.length, b.length);
    while (prefix < shorter && a[prefix] === b[prefix]) prefix++;
    while (prefix + suffix < shorter && a[a.length - 1 - suffix] === b[b.length - 1 - suffix]) suffix++;
    const left = a.length - prefix - suffix,
      right = b.length - prefix - suffix;
    budget -= left * right;
    const inside =
      budget < 0 || !left || !right
        ? 0
        : lcsLength(a.slice(prefix, prefix + left), b.slice(prefix, prefix + right));
    data.push({
      subsequence: prefix + suffix + inside,
      ref: a.length,
      out: b.length,
      common: overlap(a, b),
      order: overlap(bigrams(a), bigrams(b)),
      adj: Math.max(0, a.length - 1),
    });
  }
  const ratio = (k: "common" | "order" | "subsequence", base: "ref" | "out" | "adj"): Reading => {
    const d = data.map((v, i) => ({
      at: "unit-" + (i + 1),
      expected: v.ref,
      got: v.out,
      pass: v[k],
      total: v[base],
    }));
    const total = d.reduce((s, x) => s + x.total, 0);
    return total
      ? count(
          d.reduce((s, x) => s + x.pass, 0),
          total,
          d,
        )
      : na("empty-" + base);
  };
  return {
    characters: ratio("common", "ref"),
    precision: ratio("common", "out"),
    adjacent: ratio("order", "adj"),
    ordered: budget < 0 ? missing("character-matrix-limit") : ratio("subsequence", "ref"),
  };
}
// Token identity includes its page. Match without privileging the input traversal order.
function locations(ref: Token[], got: Token[]) {
  const groups = new Map<string, { page: number; source: Token[]; output: Token[] }>();
  const pageCounts = new Map<number, number>();
  const id = (v: Token) => v.page + "\0" + v.text;
  for (const r of ref) {
    const k = id(r);
    if (!groups.has(k)) groups.set(k, { page: r.page, source: [], output: [] });
    groups.get(k)!.source.push(r);
    pageCounts.set(r.page, (pageCounts.get(r.page) ?? 0) + 1);
  }
  for (const t of got) groups.get(id(t))?.output.push(t);
  const hit = (eps: number) => {
    const totals = new Map<number, number>();
    let found = 0;
    for (const { page, source, output } of groups.values()) {
      if (!output.length) continue;
      if (source.length * output.length > 500_000) return missing("word-matrix-limit");
      const near = (r: Token, c: Token) => Math.max(Math.abs(c.x - r.x), Math.abs(c.y - r.y)) <= eps + 1e-12;
      const pairs =
        source.length === 1
          ? Number(output.some((c) => near(source[0], c)))
          : matching(
              source.map((r) => output.flatMap((c, i) => (near(r, c) ? [i] : []))),
              output.length,
            );
      found += pairs;
      totals.set(page, (totals.get(page) ?? 0) + pairs);
    }
    const details: Detail[] = Array.from(pageCounts, ([page, total]) => ({
      at: "page-" + (page + 1),
      expected: total,
      got: totals.get(page) ?? 0,
      pass: totals.get(page) ?? 0,
      total,
    }));
    return count(found, ref.length, details);
  };
  return { layout1: hit(0.01), layout3: hit(0.03) };
}

export function words(t: Truth, obs: Observation): Quality {
  const word = t.fmt === "docx";
  const source = word ? [t.source.paragraphs.join("")] : t.source.slides;
  const dom = word ? [obs.text.join("")] : obs.text;
  const q: Quality = charScores(source, dom);
  const pages = t.office ? t.ratios.length : word ? null : t.source.slides.length;
  const observed = obs.frames.length;
  q.pages =
    pages === null
      ? missing("no-pagination-reference")
      : count(Number(pages === observed), 1, [{ at: "file", expected: pages, got: observed }]);
  const aspect = obs.frames.map((p) => (p.height > 0 ? p.width / p.height : 0));
  if (word) {
    const expected = t.tables.length;
    q.table =
      expected === 0
        ? na("no-outer-table")
        : expected * obs.tables.length > 30000000
          ? missing("row-matrix-limit")
          : count(lcsLength(t.tables, obs.tables), expected, [
              { at: "file", expected, got: obs.tables.length },
            ]);
  } else if (t.office) {
    const m = aspectMatched(t.ratios, aspect);
    q.aspect = count(
      m.matched,
      m.total,
      t.ratios.map((v, i) => ({ at: "slide-" + (i + 1), expected: v, got: aspect[i] ?? "absent" })),
    );
  } else q.aspect = missing("no-office-size");
  const n = t.tokens.length;
  if (!n) {
    for (const k of ["pdfTokens", "samePage", "line", "layout1", "layout3", ...(word ? ["header"] : [])])
      q[k] = t.office ? na("no-pdf-text") : missing("no-office-layout");
    return q;
  }
  const f = fidelityOf(t.tokens, obs.tokens, word ? t.headers : undefined);
  const detail = [{ at: "file", expected: n, got: obs.tokens.length }];
  q.pdfTokens = count(f.textMatched, n, detail);
  q.samePage = count(f.samePageMatched, n, detail);
  q.line = count(f.lineBreakMatched, n, detail);
  Object.assign(q, locations(t.tokens, obs.tokens));
  if (q.layout1.state === "measured") {
    assert(q.layout1.pass >= f.layoutMatched);
    assert(q.layout3.state === "measured" && q.layout3.pass >= q.layout1.pass);
  }
  if (word)
    q.header = f.headerFooter
      ? count(f.headerFooter.matched, f.headerFooter.tokens, [
          { at: "file", expected: f.headerFooter.tokens, got: f.headerFooter.matched },
        ])
      : t.headers.length
        ? missing("header-lines-not-identifiable")
        : na("no-header-footer");
  return q;
}
