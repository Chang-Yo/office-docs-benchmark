import { strict as assert } from "node:assert";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Browser, Page } from "playwright-core";
import {
  tokensFromPdf,
  imagesFromPdf,
  imagesCounted,
  excelDumpToCells,
  htmlToCells,
  type Token,
  type PdfChars,
  type PdfImages,
  type ExcelDump,
  type ImageRect,
  type HtmlTable,
  type Format,
} from "../harness/shared.ts";
import { docxTableShapes, docxHeaderFooterShapes, docxImageBlocker, pptxPictures } from "../harness/ooxml.ts";
import { type Sample, type Source, here, read, inspect, jsonHash, checked } from "./input.ts";
import { type Declaration, extractPage, selectSheet, pageFor, type Observation } from "./browser.ts";
import { gradeGrid, gridOf, type Grid } from "./cells.ts";
import { words } from "./words.ts";
import { screen, comparePages, sourcePictures, decodedPictures } from "./visual.ts";
import { keysFor, type Quality } from "./scores.ts";
import { decodePng } from "../harness/png.ts";
import { readFileSync } from "node:fs";
import { pageName } from "./visual.ts";
import { csvCells, localExport, type Anchor } from "./field.ts";
export type Truth = {
  fmt: Format;
  source: Source;
  tables: string[];
  headers: string[];
  sheets: ExcelDump[];
  tokens: Token[];
  ratios: number[];
  pics: ImageRect[];
  resources?: string[] | null;
  blocked?: string;
  raster?: string;
  office: boolean;
  base?: string;
  control?: string;
  exportType?: "pdf" | "csv";
  anchors?: Anchor[];
  selectionAnchors?: Anchor[];
};
export const original = (s: Sample) => s.source === "original";
export async function truth(s: Sample, b: Buffer, archiveOffice?: string) {
  const { fmt } = s;
  const source = await inspect(b, fmt);
  const known = original(s),
    office = known || !!archiveOffice;
  if (archiveOffice) assert(s.group === "archive" || s.group === "field" || s.group === "confirm");
  if (s.group === "field" || s.group === "confirm") assert(archiveOffice && s.officeExport);
  const prefix = known ? join(here, "refs", s.id) : archiveOffice ? join(archiveOffice, s.sha256) : undefined;
  const out: Truth = {
    fmt,
    source,
    tables: [],
    headers: [],
    sheets: [],
    tokens: [],
    ratios: [],
    pics: [],
    office,
    base: prefix,
    exportType: s.officeExport?.type,
    control: prefix ? (known ? prefix + ".lo" : join(archiveOffice!, "raster-lo", s.sha256)) : undefined,
  };
  if (fmt === "xlsx") {
    if (prefix) {
      const data = read<ExcelDump | ExcelDump[]>(prefix + ".cells.json");
      out.sheets = Array.isArray(data) ? data : [data];
      if (s.group === "field" || s.group === "confirm") {
        assert.equal(out.sheets.length, Math.min(2, source.sheets.length));
        assert(out.sheets.every((sh, i) => sh.sheet === source.sheets[i].name));
        const ref = s.officeExport!;
        const exported = checked(localExport(s, archiveOffice!), { ...ref, id: s.id });
        out.selectionAnchors = (out.sheets as (ExcelDump & { anchor: Anchor })[]).map((v) => v.anchor);
        const adjusted = csvCells(exported, source, ref.units);
        out.anchors = adjusted.map((v) => v.anchor);
        out.sheets = adjusted;
      }
      if (known) {
        assert.equal(out.sheets.length, source.sheets.length);
        assert(out.sheets.every((sh, i) => sh.sheet === source.sheets[i].name));
      }
    }
    return out;
  }
  if (prefix) {
    const pdf = read<PdfChars>(prefix + ".chars.json");
    assert(pdf.pages.length > 0);
    out.tokens = tokensFromPdf(pdf);
    out.ratios = pdf.pages.map((p) => p.width / p.height);
    out.raster = known ? prefix : join(archiveOffice!, "raster", s.sha256);
  }
  out.resources = await sourcePictures(b, fmt === "docx");
  if (fmt === "docx") {
    out.tables = await docxTableShapes(b);
    out.headers = await docxHeaderFooterShapes(b);
    if (prefix) {
      const pdfImages = read<PdfImages>(prefix + ".images.json");
      assert.equal(pdfImages.pages.length, out.ratios.length);
      out.pics = imagesFromPdf(pdfImages);
      if (await docxImageBlocker(b, imagesCounted(out.pics), out.ratios.length))
        out.blocked = "ambiguous-word-picture-source";
    } else out.blocked = "no-position-reference";
  } else {
    try {
      const ppt = await pptxPictures(b);
      out.pics = ppt.images;
      if (ppt.slides !== source.slides.length || (prefix && ppt.slides !== out.ratios.length))
        out.blocked = "slide-count-conflict";
    } catch {
      out.blocked = "missing-picture-geometry";
    }
  }
  return out;
}
export const description = (t: Truth) => ({
  bytesUnpacked: t.source.unpacked,
  entries: t.source.entries,
  externalLinks: t.source.externalLinks,
  structure: jsonHash(t.source),
  sourceUnits:
    t.fmt === "xlsx"
      ? t.source.sheets.map((s) => s.cells.length)
      : t.fmt === "pptx"
        ? t.source.slides.length
        : t.source.paragraphs.length,
  beyond: t.source.sheets.map((s) => s.outside > 0),
  office: t.office,
  exportType: t.exportType,
  gridTabs:
    t.fmt === "xlsx"
      ? t.source.sheets
          .slice(0, 2)
          .map((s) => ({ position: s.visibleTab, edgeSpace: s.name.trim() !== s.name }))
      : undefined,
  anchors: t.anchors,
  selectionAnchors: t.selectionAnchors,
  csvOrigins: t.anchors ? t.source.sheets.slice(0, 2).map((s) => s.origin ?? "A1") : undefined,
  csvAddresses: t.anchors ? jsonHash(t.sheets) : undefined,
  officeUnits: t.fmt === "xlsx" ? t.sheets.map((s) => s.cells.length) : t.ratios.length,
  pictures: imagesCounted(t.pics),
  directBitmaps: t.resources?.length ?? null,
  blocked: t.blocked,
  tables: t.tables.length,
  referenceTokens: t.tokens.length,
});
export type DualCheck = {
  status: "agree" | "conflict";
  pages: number;
  cells: number;
  sheets: number;
  scope: string;
  reference?: string;
  independent?: string;
};
export async function crossReference(browser: Browser, b: Buffer, t: Truth): Promise<DualCheck> {
  const scope = "body t / visible slide t / visible worksheet tab positions and A1:AX200 incl. formulas";

  const { page, context } = await pageFor(browser, { width: 1280, height: 900 });
  try {
    await page.addScriptTag({ url: "https://odb.invalid/audit/zip.js" });
    const result = await page.evaluate(
      async ({ data, fmt }) => {
        type Zip = { file: (name: string) => { async: (as: string) => Promise<string> } | null };
        const api = (window as unknown as { JSZip: { loadAsync: (bytes: Uint8Array) => Promise<Zip> } })
          .JSZip;
        const zip = await api.loadAsync(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));
        const parse = async (path: string) => {
          const doc = new DOMParser().parseFromString(
            await zip.file(path)!.async("string"),
            "application/xml",
          );
          if (doc.querySelector("parsererror")) throw Error("XML parser error");
          return doc;
        };
        const nodes = (doc: Document | Element, name: string) =>
          Array.from(doc.getElementsByTagNameNS("*", name));
        const texts = (node: Document | Element) =>
          nodes(node, "t")
            .filter((m) => m.parentElement?.localName !== "rPh")
            .map((n) => n.textContent)
            .join("");
        const links = async (path: string) => {
          const rels = await parse(path.replace("/", "/_rels/") + ".rels");
          const map = new Map(
            nodes(rels, "Relationship").map((n) => [n.getAttribute("Id"), n.getAttribute("Target")!]),
          );
          return (el: Element) => {
            const id = Array.from(el.attributes).find((a) => a.localName === "id" && a.prefix)?.value;
            if (!id) throw Error("missing rel");
            return decodeURIComponent(new URL(map.get(id)!, location.origin + "/" + path).pathname).slice(1);
          };
        };
        const pages: string[] = [];
        const sheets: {
          name: string;
          visibleTab: number;
          origin?: string;
          cells: [string, string, string, boolean][];
        }[] = [];
        if (fmt === "docx") {
          const body = nodes(await parse("word/document.xml"), "body")[0];
          pages.push(
            nodes(body, "t")
              .map((n) => n.textContent)
              .join(""),
          );
        } else if (fmt === "pptx") {
          const path = "ppt/presentation.xml",
            presentation = await parse(path),
            resolve = await links(path);
          for (const ref of nodes(presentation, "sldId")) {
            if (!ref.parentElement || ref.parentElement.localName !== "sldIdLst") continue;
            const slide = await parse(resolve(ref));
            if (!["0", "false"].includes(slide.documentElement.getAttribute("show") ?? ""))
              pages.push(
                nodes(slide, "t")
                  .map((n) => n.textContent)
                  .join(""),
              );
          }
        } else {
          const path = "xl/workbook.xml",
            book = await parse(path),
            resolve = await links(path);
          const shared = zip.file("xl/sharedStrings.xml")
            ? nodes(await parse("xl/sharedStrings.xml"), "si").map(texts)
            : [];
          let visibleTab = 0;
          for (const ref of nodes(book, "sheet")) {
            if (!["visible", ""].includes(ref.getAttribute("state") ?? "")) continue;
            visibleTab++;
            const sheet = await parse(resolve(ref));
            if (sheet.documentElement.localName !== "worksheet") continue;
            const cells: [string, string, string, boolean][] = [];
            for (const el of nodes(sheet, "c")) {
              const addr = el.getAttribute("r") ?? "";
              if (!/^(?:[A-Z]|A[A-X])(?:[1-9]|[1-9]\d|1\d\d|200)$/.test(addr)) continue;
              const type = el.getAttribute("t") ?? "n",
                formula = nodes(el, "f").length > 0;
              const v = nodes(el, "v")[0]?.textContent ?? "";
              const value =
                type === "inlineStr" ? texts(el) : type === "s" && v ? (shared[Number(v)] ?? "") : v;
              if (value || formula) cells.push([addr, type, value, formula]);
            }
            sheets.push({
              name: ref.getAttribute("name") ?? "",
              visibleTab,
              origin: nodes(sheet, "dimension")[0]?.getAttribute("ref")?.split(":")[0],
              cells,
            });
          }
        }
        return { pages, sheets };
      },
      { data: b.toString("base64"), fmt: t.fmt },
    );
    const source = t.source;
    const expected = {
      pages: t.fmt === "docx" ? [source.paragraphs.join("")] : source.slides,
      sheets: source.sheets.map((s) => ({
        name: s.name,
        visibleTab: s.visibleTab,
        origin: s.origin,
        cells: s.cells.map((c) => [c.addr, c.type, c.raw, c.formula]),
      })),
    };
    const clean = (x: unknown) =>
      jsonHash(JSON.stringify(x).replaceAll("\\r\\n", "\\n").replaceAll("\\r", "\\n"));
    const reference = clean(expected),
      independent = clean(result);
    return {
      status: reference === independent ? "agree" : "conflict",
      scope,
      pages: result.pages.length,
      cells: result.sheets.reduce((a, c) => a + c.cells.length, 0),
      sheets: result.sheets.length,
      reference,
      independent,
    };
  } finally {
    await context.close();
  }
}
const noGrid: Grid = { method: "unobserved", cells: [], bounds: [0, 0], unmapped: 0 };
export async function grade(page: Page, d: Declaration, t: Truth) {
  const observed = await extractPage(page, d);
  const office = t.office;
  const coverage: {
    units: number;
    tokens: number;
    images: number;
    grid?: { method: string; bounds: number[]; ambiguous: number; cells: number }[];
    draws?: number;
    tabs?: number;
    initialMatch?: boolean;
    ink?: number;
    viewportInk?: number;
  } = {
    units: observed.frames.length,
    tokens: observed.tokens.length,
    images: imagesCounted(observed.images),
  };
  let q: Quality;
  if (t.fmt === "xlsx") {
    coverage.draws = observed.draws.length;
    coverage.tabs = observed.tabs.length;
    const initial = observed.sheet;
    if (initial !== null) coverage.initialMatch = initial === t.source.sheets[0].name;
    const firstTwo: Grid[] = [];
    for (const [ordinal, sh] of t.source.sheets.slice(0, 2).entries()) {
      let grid = noGrid;
      try {
        const view =
          ordinal === 0 && initial === sh.name
            ? observed
            : (await selectSheet(page, d, sh.name))
              ? await extractPage(page, d)
              : undefined;
        if (view?.sheet === sh.name) grid = gridOf(view, d.mode === "canvas");
      } catch {
        grid = noGrid;
      }
      firstTwo.push(grid);
    }
    coverage.grid = firstTwo.map((g) => ({
      method: g.method,
      ambiguous: g.unmapped,
      bounds: g.bounds,
      cells: g.cells.length,
    }));
    const second =
      firstTwo.length === 2 ? { sheet: t.source.sheets[1], grid: firstTwo[1], dump: t.sheets[1] } : undefined;
    q = gradeGrid(t.source.sheets[0], firstTwo[0], t.sheets[0], initial, second, t.anchors);
  } else {
    q = {
      ...words(t, observed),
      bitmap: await decodedPictures(page, d.selector, t.resources ?? (t.resources === null ? null : [])),
      ...(await comparePages(
        t.pics,
        observed,
        t.blocked,
        office ? t.ratios.length : null,
        t.raster,
        screen(page, d.selector),
      )),
    };
  }
  assert.deepEqual(Object.keys(q).sort(), keysFor(t.fmt).sort());
  return { q, coverage };
}
export async function calibration(t: Truth) {
  if (!t.base || t.exportType) return null;
  const prefix = t.base + ".lo";
  if (t.fmt === "xlsx") {
    const file = prefix + ".cells.json";
    if (!existsSync(file)) return { status: "no-second-reader" };
    const doc = read<HtmlTable>(file);
    const dump = t.sheets[0];
    const cells = htmlToCells(doc, dump);
    const refs = excelDumpToCells(dump);
    const table = new Map(cells.map((c) => [c.row + "," + c.col, c.text]));
    const target = refs.filter((c) => c.text !== "");
    return {
      status: "comparison",
      sheet: doc.sheet === null ? "not-labelled" : doc.sheet === dump.sheet ? "agree" : "conflict",
      cells: target.length,
      equal: target.filter((c) => table.get(c.row + "," + c.col) === c.text).length,
    };
  }
  if (!existsSync(prefix + ".chars.json")) return { status: "no-second-reader" };
  const pdf = read<PdfChars>(prefix + ".chars.json");
  const tokens = tokensFromPdf(pdf);
  const obs: Observation = {
    tokens,
    frames: pdf.pages.map((p) => ({ x: 0, y: 0, width: p.width, height: p.height })),
    images: [],
    draws: [],
    tables: [],
    cells: [],
    tabs: [],
    text: [],
    sheet: null,
  };
  const q = words(t, obs);
  const pages = await comparePages([], obs, "reader", t.ratios.length, t.raster, async (i) => {
    const file = join(t.control!, pageName(i));
    return existsSync(file) ? decodePng(readFileSync(file)) : null;
  });
  return {
    status: "comparison",
    pages: pdf.pages.length,
    referencePages: t.ratios.length,
    tokens: tokens.length,
    pdfTokens: q.pdfTokens,
    layout1: q.layout1,
    pixels40: pages.pixels40,
  };
}
