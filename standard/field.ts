// Download public independent references. Outside files and any decoded content stay in the local cache.
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { dirname, join, isAbsolute } from "node:path";
import { existsSync, readFileSync, renameSync, mkdirSync, mkdtempSync, rmdirSync } from "node:fs";
import { parse } from "csv-parse/sync";
import { type ExcelDump, type Format } from "../harness/shared.ts";
import {
  checked,
  digest,
  fetchNamed,
  formats,
  jsonHash,
  root,
  save,
  inspect,
  log,
  coord,
  spreadsheetText,
  type Sample,
  type Source,
} from "./input.ts";

export const corpus = "https://huggingface.co/datasets/happendev/office-render-corpus";
export const revision = "39314a8516bc5f49cafd6972ad603d21ccbf6b17";
export const publicFile = (path: string) => corpus + "/resolve/" + revision + "/" + path;
export const fieldCache = (cache: string) => join(cache, "office-export");
const notices = {
  docx: { bytes: 2644, sha256: "dedb900e2088e64f0070d55b63f68892a5a077bcdd50ab908d8a0052ccd67d6f" },
  pptx: { bytes: 2650, sha256: "7aa21e1d07711521e769595afdb8a5029182f6f8c5179a5e1635ba432d722c22" },
  xlsx: { bytes: 2645, sha256: "cb1cc7e2de7c0997fd08445838756a46f169fa9196bf614b722aee85d82bbcaf" },
};
export async function obtainNotices(cache: string, ledger: string, chosen: Format[] = formats) {
  for (const fmt of chosen) {
    const name = "NOTICE-" + fmt + ".md";
    await fetchNamed(
      { id: "notice-" + fmt, ...notices[fmt], url: publicFile("documents/" + fmt + "/napierone/NOTICE.md") },
      join(fieldCache(cache), name),
      ledger,
    );
  }
}
export function runPython(script: string, args: string[]) {
  const exe = process.env.ODB_PYTHON;
  if (exe) assert(isAbsolute(exe), "ODB_PYTHON must name a Python executable using an absolute path");
  const mode = script.includes("\n") ? ["-c", script] : [join(root, "harness/py", script)];
  const params = [...(exe ? [] : ["-3.12"]), "-I", "-B", "-X", "utf8", ...mode, ...args];
  try {
    return execFileSync(exe || "py", params, {
      encoding: "utf8",
      timeout: 90000,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 1024 * 1024,
    }).trim();
  } catch {
    throw Error("export-tool");
  }
}
export function checkPython() {
  const v = runPython(
    "import sys,pymupdf\nprint(sys.version.split()[0],pymupdf.VersionBind,pymupdf.VersionFitz)",
    [],
  );
  assert.equal(v, "3.12.10 1.28.2 1.28.2", "use the pinned 64-bit Windows Python and PyMuPDF environment");
  return v;
}
const pageName = (i: number) => "page-" + String(i + 1).padStart(3, "0") + ".png";
export function products(s: Sample) {
  const ref = s.officeExport!;
  return ref.type === "csv"
    ? [s.sha256 + ".cells.json"]
    : [
        s.sha256 + ".chars.json",
        s.sha256 + ".images.json",
        ...Array.from({ length: ref.units }, (_, i) => "raster/" + s.sha256 + "/" + pageName(i)),
      ];
}
function indexOf(paths: string[], dir: string) {
  return Object.fromEntries(paths.map((k) => [k, digest(readFileSync(join(dir, k)))]));
}
export const localExport = (s: Sample, dir: string) =>
  join(dir, "raw", s.id + (s.officeExport!.type === "pdf" ? ".pdf" : ".txt"));
export const referenceHashes = (samples: Sample[], cache: string) => {
  const dir = fieldCache(cache);
  const used = new Set(samples.map((s) => s.fmt));
  for (const fmt of used)
    checked(join(dir, "NOTICE-" + fmt + ".md"), { id: "notice-" + fmt, ...notices[fmt] });
  const index = samples.map((s) => {
    assert((s.group === "field" || s.group === "confirm") && s.officeExport);
    const v = s.officeExport;
    checked(localExport(s, dir), { id: s.id, ...v });
    const stored = indexOf(products(s), dir);
    assert.deepEqual(stored, v.products, "export products " + s.id);
    return [s.id, v.sha256, stored];
  });
  return jsonHash(index);
};

export type Anchor = { eligible: number; equal: number };
// The original selection digest uses the literal A1 export. For measurement keep the XML origin and verify every available text address.
export function csvCells(
  raw: Buffer,
  source: Source,
  units: number,
  mode: "selection" | "measurement" = "measurement",
) {
  const text = new TextDecoder("utf-8", { fatal: true }).decode(raw);
  const rows = text.split(/\r?\n/);
  const sections = new Map<string, string[]>();
  let data: string[] | undefined;
  for (const row of rows) {
    const m = /^\[Sheet (\d+) - (.+)\]$/.exec(row.replace(/^\uFEFF/, ""));
    if (m) {
      if (sections.has(m[2])) throw Error("export-label");
      data = [];
      sections.set(m[2], data);
    } else if (data) data.push(row);
    else if (row.trim()) throw Error("export-label");
  }
  if (sections.size !== units || units < 1) throw Error("export-label");
  const answers = [] as (ExcelDump & { anchor: Anchor })[];
  for (const sheet of source.sheets.slice(0, 2)) {
    const chunk = sections.get(sheet.name);
    if (!chunk) throw Error("export-label");
    const fields: string[][] = parse(chunk.join("\n"), {
      bom: true,
      relax_column_count: true,
      record_delimiter: "\n",
      max_record_size: 2500000,
    });
    const cells: ExcelDump["cells"] = [];
    const origin =
      mode === "selection" || !sheet.origin
        ? { row: 0, col: 0 }
        : (coord(sheet.origin) ?? { row: 200, col: 50 });
    let beyondArea = origin.row + fields.length > 200;
    const { hiddenRows, hiddenCols } = sheet;
    for (let r = origin.row; r < Math.min(200, origin.row + fields.length); r++) {
      const row = fields[r - origin.row];
      if (hiddenRows.includes(r)) continue;
      if (origin.col + row.length > 50) beyondArea = true;
      for (let c = origin.col; c < Math.min(50, origin.col + row.length); c++) {
        const text = row[c - origin.col];
        if (hiddenCols.includes(c) || !text.trim()) continue;
        cells.push({ r, c, text, kind: null, h: null, v: null, wrap: null, merge: null });
      }
    }
    const anchor = { eligible: 0, equal: 0 };
    for (const cell of sheet.cells) {
      const value = mode === "selection" ? cell.raw : spreadsheetText(cell.raw);
      if (cell.formula || !["s", "str", "inlineStr"].includes(cell.type) || !value.trim()) continue;
      const xy = coord(cell.addr);
      if (!xy || hiddenRows.includes(xy.row) || hiddenCols.includes(xy.col)) continue;
      anchor.eligible++;
      const at = fields[xy.row - origin.row]?.[xy.col - origin.col] ?? "";
      if (
        (mode === "selection" ? at : at.replace(/\r\n?/g, "\n")).trim() ===
        value.replace(/\r\n?/g, "\n").trim()
      )
        anchor.equal++;
    }
    answers.push({
      sheet: sheet.name,
      hiddenRows,
      hiddenCols,
      beyondArea,
      cells,
      merges: [],
      seconds: 0,
      anchor,
    });
  }
  return answers;
}

export function rasterize(input: string, out: string, sha: string, units: number) {
  const b = readFileSync(input);
  if (!b.subarray(0, 5).equals(Buffer.from("%PDF-")) || b.length > 6000000 || units < 1 || units > 16)
    throw Error("export-format");
  if (/\/(?:JavaScript|Launch|EmbeddedFile|RichMedia|Encrypt)\b/.test(b.toString("latin1")))
    throw Error("export-format");
  const valid = runPython(
    String.raw`import sys, math, pymupdf
with pymupdf.open(sys.argv[1],filetype="pdf") as doc:
    ok = doc.is_pdf and not doc.needs_pass and not doc.is_repaired and doc.embfile_count()==0 and len(doc)==int(sys.argv[2])
    if ok:
        for page in doc:
            w,h = (math.ceil(d*96/72) for d in (page.rect.width, page.rect.height))
            if min(w,h)<=0 or max(w,h)>12000 or w*h>12000000:
                ok=False
                break
    print("valid" if ok else "invalid")`,
    [input, String(units)],
  );
  if (valid !== "valid") throw Error("export-size");
  const prefix = join(out, sha);
  runPython("pdf_chars.py", [input, prefix + ".chars.json"]);
  runPython("pdf_images.py", [input, prefix + ".images.json"]);
  const pages = runPython("pdf_raster.py", [input, join(out, "raster", sha), "96"]);
  assert.equal(+pages, units);
}

export async function prepareExport(s: Sample, bytes: Buffer, cache: string, ledger: string) {
  const dir = fieldCache(cache),
    ref = s.officeExport;
  assert(
    ref && (s.group === "field" || s.group === "confirm") && ref.units > 0 && /^[a-f0-9]{64}$/.test(s.sha256),
  );
  const target = localExport(s, dir);
  const id = s.id + "-ref";
  await fetchNamed({ ...ref, id }, target, ledger);
  const b = checked(target, { ...ref, id });
  const paths = products(s);
  if (!paths.every((p) => existsSync(join(dir, p)))) {
    const work = mkdtempSync(join(dir, "build-"));
    if (ref.type === "csv") {
      const cells = csvCells(b, await inspect(bytes, "xlsx"), ref.units, "selection");
      save(join(work, paths[0]), cells);
    } else rasterize(target, work, s.sha256, ref.units);
    const got = indexOf(paths, work);
    if (ref.products) assert.deepEqual(got, ref.products, "reference computation changed");
    for (const p of paths) {
      const dest = join(dir, p);
      mkdirSync(dirname(dest), { recursive: true });
      if (existsSync(dest)) assert.equal(digest(readFileSync(dest)), got[p]);
      else renameSync(join(work, p), dest);
    }
    // Only remove empty directories allocated by this call, never existing cache contents.
    for (const item of [join(work, "raster", s.sha256), join(work, "raster"), work]) {
      if (existsSync(item)) {
        try {
          rmdirSync(item);
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== "ENOTEMPTY") throw e;
        }
      }
    }
  }
  const result = indexOf(paths, dir);
  if (ref.products) assert.deepEqual(result, ref.products, "wrong reference");
  log(ledger, { time: new Date().toISOString(), id, via: "derive", sha256: jsonHash(result) });
  return result;
}
