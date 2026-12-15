import { strict as assert } from "node:assert";
import { fidelityOf, aspectMatched, lcsLength, type Token } from "../harness/shared.ts";
import { count, na, missing, type Reading, type Quality, type Detail } from "./scores.ts";
import type { Truth } from "./truth.ts";
import type { Observation } from "./browser.ts";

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
  const data: { common: number; ref: number; out: number; order: number; adj: number }[] = [];
  for (let i = 0; i < Math.max(source.length, rendered.length); i++) {
    const a = chars(source[i] ?? ""),
      b = chars(rendered[i] ?? "");
    data.push({
      ref: a.length,
      out: b.length,
      common: overlap(a, b),
      order: overlap(bigrams(a), bigrams(b)),
      adj: Math.max(0, a.length - 1),
    });
  }
  const ratio = (k: "common" | "order", base: "ref" | "out" | "adj"): Reading => {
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
  };
}
// Preserve all 1% matches before admitting candidates in the outer band.
function locations(ref: Token[], got: Token[]) {
  const pool = new Map<string, Token[]>();
  const key = (t: Token) => t.page + "\0" + t.text;
  for (const t of got) {
    const k = key(t);
    if (!pool.has(k)) pool.set(k, []);
    pool.get(k)!.push(t);
  }
  const used = new Set<Token>(),
    found = new Set<Token>(),
    pages = new Map<number, Detail>();
  for (const r of ref) {
    if (!pages.has(r.page))
      pages.set(r.page, { at: "page-" + (r.page + 1), expected: 0, got: 0, pass: 0, total: 0 });
    const d = pages.get(r.page)!;
    d.expected = Number(d.expected) + 1;
    d.total = d.total! + 1;
  }
  const hit = (eps: number) => {
    for (const r of ref) {
      if (found.has(r)) continue;
      let best: Token | undefined,
        dist = Infinity;
      for (const c of pool.get(key(r)) ?? []) {
        if (used.has(c)) continue;
        const dx = Math.abs(c.x - r.x),
          dy = Math.abs(c.y - r.y),
          dd = dx * dx + dy * dy;
        if (dx <= eps && dy <= eps && dd < dist) {
          best = c;
          dist = dd;
        }
      }
      if (best) {
        used.add(best);
        found.add(r);
        const page = pages.get(r.page)!;
        page.pass = page.pass! + 1;
        page.got = page.pass;
      }
    }
    return count(
      found.size,
      ref.length,
      [...pages.values()].map((v) => ({ ...v })),
    );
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
  assert.equal(q.layout1.state === "measured" && q.layout1.pass, f.layoutMatched);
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
