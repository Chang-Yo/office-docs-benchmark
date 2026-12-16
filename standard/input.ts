import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import {
  existsSync,
  readFileSync,
  writeFileSync,
  appendFileSync,
  mkdirSync,
  readdirSync,
  statSync,
} from "node:fs";
import { join, posix, dirname } from "node:path";
import { crc32 } from "node:zlib";
import sax from "sax";
import yauzl, { type Entry } from "yauzl";
import { type Format } from "../harness/shared.ts";

export const root = join(import.meta.dirname, "..");
export const here = import.meta.dirname;
export const digest = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex");
export const jsonHash = (data: unknown) => digest(JSON.stringify(data));
export const list = (dir: string) =>
  readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((f) => statSync(join(dir, f)).isFile())
    .map((f) => f.replaceAll("\\", "/"))
    .sort();
export const hashes = (dir: string, files: string[]) =>
  Object.fromEntries([...files].sort().map((k) => [k, digest(readFileSync(join(dir, k)))]));
export const folderHash = (dir: string) => jsonHash(hashes(dir, list(dir)));
export const read = <T>(path: string): T => JSON.parse(readFileSync(path, "utf8"));
export const save = (path: string, item: unknown) =>
  writeFileSync(path, JSON.stringify(item, null, 2) + "\n", { flag: "wx" });
export const log = (path: string, item: unknown) => appendFileSync(path, JSON.stringify(item) + "\n");
export const formats: Format[] = ["docx", "pptx", "xlsx"];
export type Group =
  | "fixture"
  | "challenge"
  | "stress"
  | "revisit"
  | "holdout"
  | "field"
  | "confirm"
  | "archive"
  | "landing"
  | "projects"
  | "generated"
  | "bad";
export type Sample = {
  id: string;
  fmt: Format;
  group: Group;
  sha256: string;
  bytes: number;
  source: string;
  url?: string;
  band?: string;
  language?: string;
  feature?: string;
  case?: string;
  officeExport?: {
    url: string;
    bytes: number;
    sha256: string;
    units: number;
    type: "pdf" | "csv";
    products?: Record<string, string>;
  };
};
export type Exclusion = Pick<Sample, "id" | "fmt" | "sha256" | "source"> & {
  reason: string;
  url?: string;
  gitBlob?: string;
  band?: string;
};
export type Selection = { samples: Sample[]; excluded: Exclusion[]; reserve: Exclusion[]; gaps: string[] };
export const loadSelection = (name: string) => read<Selection>(join(here, "sets", name + ".json"));
export const fileOf = (s: Sample, cache: string) =>
  join(
    ["fixture", "challenge", "stress"].includes(s.group) ? join(here, "fixtures") : cache,
    s.id + "." + s.fmt,
  );
export function checked(file: string, s: Pick<Sample, "bytes" | "sha256" | "id">) {
  const b = readFileSync(file);
  assert.equal(b.length, s.bytes, s.id + " byte count");
  assert.equal(digest(b), s.sha256, s.id + " SHA-256");
  return b;
}
export const nameOf = (r: number, c: number) =>
  (c < 26 ? "" : String.fromCharCode(64 + Math.floor(c / 26))) + String.fromCharCode(65 + (c % 26)) + (r + 1);
export function coord(addr: string) {
  const et = /^([A-Z]{1,2})(\d{1,7})$/.exec(addr);
  if (!et) return null;
  let c = 0;
  for (const a of et[1]) c = c * 26 + a.charCodeAt(0) - 64;
  const row = Number(et[2]) - 1;
  return row >= 0 && row < 200 && c <= 50 ? { row, col: c - 1 } : null;
}
export type SourceCell = {
  addr: string;
  raw: string;
  type: string;
  style: number;
  formula: boolean;
  fmt?: string;
};
// Decode once. An escaped leading underscore must not introduce another escape.
export const spreadsheetText = (raw: string) =>
  raw
    .replace(/\r\n?/g, "\n")
    .replace(/_x([a-fA-F0-9]{4})_/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
export type Sheet = {
  visibleTab?: number;
  origin?: string;
  name: string;
  path: string;
  cells: SourceCell[];
  merges: string[];
  hiddenRows: number[];
  hiddenCols: number[];
  outside: number;
};
export type Source = {
  paragraphs: string[];
  slides: string[];
  sheets: Sheet[];
  externalLinks: number;
  unpacked: number;
  entries: number;
};
export const emptySource = (): Source => ({
  paragraphs: [],
  slides: [],
  sheets: [],
  externalLinks: 0,
  unpacked: 0,
  entries: 0,
});
const tag = (name: string) => name.slice(name.lastIndexOf(":") + 1);
export function parse(
  text: string,
  start: (n: string, a: Record<string, string>) => void,
  end?: (n: string, t: string) => void,
) {
  const parser = sax.parser(true);
  let depth = 0,
    buf = "";
  parser.ondoctype = () => {
    throw Error("doctype");
  };
  parser.onopentag = (x) => {
    if (++depth > 160) throw Error("xml-depth");
    buf = "";
    start(tag(x.name), (x as sax.Tag).attributes);
  };
  parser.ontext = parser.oncdata = (v) => {
    buf += v;
  };
  parser.onclosetag = (x) => {
    end?.(tag(x), buf);
    buf = "";
    depth--;
  };
  parser.write(text).close();
}
function utf8(b: Buffer) {
  const raw =
    b[0] === 255 && b[1] === 254
      ? b.toString("utf16le")
      : new TextDecoder("utf-8", { fatal: true }).decode(b);
  if (
    /<!DOCTYPE|<!ENTITY|macroEnabled|vbaProject|o:OLEObject|<w:altChunk\b|<w:object\b|<p:oleObj\b/i.test(raw)
  )
    throw Error("active-xml");
  return raw;
}
export function reason(err: unknown) {
  const code = err instanceof Error ? err.message : "other";
  return /^(missing-landing-input|export-format|export-size|export-label|export-tool|export-parse|bad-member|active-xml|zip-limit|bad-zip|external|xml-depth|missing-main|invalid-xml|digest|size|no-visible-sheet|crc|redirect|http-\d{3}|timeout|fetch failed|no-slides|zip-name|duplicate|non-https)$/.test(
    code,
  )
    ? code
    : "input-error";
}
// Read from memory only. Never follow relationships, load external XML or extract a filesystem path.
export async function inspect(bytes: Buffer, fmt: Format, checkOnly = false) {
  if (!bytes.length || bytes.length > 40_000_000) throw Error("zip-limit");
  const source = emptySource();
  const zip = await new Promise<yauzl.ZipFile>((resolve, reject) =>
    yauzl.fromBuffer(bytes, { lazyEntries: true, strictFileNames: true }, (e, z) =>
      e ? reject(Error("bad-zip")) : resolve(z),
    ),
  );
  const parts = new Map<string, Buffer>(),
    names = new Set<string>();
  const main = { docx: "word/document.xml", pptx: "ppt/presentation.xml", xlsx: "xl/workbook.xml" }[fmt];
  try {
    if (zip.entryCount > 4096) throw Error("zip-limit");
    await new Promise<void>((resolve, reject) => {
      zip.once("error", () => reject(Error("bad-zip")));
      zip.once("end", resolve);
      zip.on("entry", async (e: Entry) => {
        try {
          const name = e.fileName;
          if (!name || /^[\\/]|[\\:\x00]|(?:^|\/)\.\.(?:\/|$)/.test(name)) throw Error("zip-name");
          if (names.has(name)) throw Error("duplicate");
          names.add(name);
          if (name.endsWith("/") && e.uncompressedSize === 0 && !e.isEncrypted()) {
            zip.readEntry();
            return;
          }
          if (
            e.isEncrypted() ||
            (/embeddings\/|activeX\/|vbaProject|oleObject|externalLinks\/|customUI\/|\.exe$|\.bin$|macrosheets\/|^xl\/connections\.xml$|^xl\/queryTables\//i.test(
              name,
            ) &&
              !/printerSettings\/[^/]+\.bin$/i.test(name))
          )
            throw Error("bad-member");
          source.unpacked += e.uncompressedSize;
          source.entries++;
          if (source.unpacked > 256_000_000 || e.uncompressedSize > 155_000_000) throw Error("zip-limit");
          if (/\.(xml|rels)$/i.test(name)) {
            const chunks: Buffer[] = [];
            let used = 0;
            const stream = await new Promise<NodeJS.ReadableStream>((res, rej) =>
              zip.openReadStream(e, (err, st) => (err ? rej(err) : res(st))),
            );
            for await (const b of stream) {
              used += b.length;
              if (used > e.uncompressedSize) throw Error("zip-limit");
              chunks.push(b as Buffer);
            }
            const b = Buffer.concat(chunks);
            if (used !== e.uncompressedSize || crc32(b) !== e.crc32) throw Error("crc");
            const xml = utf8(b);
            if (/\.rels$/i.test(name)) {
              parse(xml, (n, a) => {
                if (n !== "Relationship") return;
                if (a.TargetMode === "External" || /^\s*(?:[a-z]+:|\/\/|\\\\)/i.test(a.Target)) {
                  // A passive, relative hyperlink is not a dependency. No reader interaction follows it.
                  const relative = /^(?:\.\.\/)+[^:\\\x00-\x1F]+$/u.test(a.Target);
                  if (
                    !a.Type.endsWith("/hyperlink") ||
                    (!/^(?:https?:|mailto:|#)/i.test(a.Target) && !relative)
                  )
                    throw Error("external");
                  source.externalLinks++;
                }
              });
            }
            if (
              !checkOnly &&
              (name === main ||
                /^ppt\/slides\/slide\d+\.xml$|^(ppt|xl)\/_rels\/(workbook|presentation)\.xml\.rels$|^xl\/(styles|sharedStrings)\.xml$|^xl\/worksheets\/[^/]+\.xml$/i.test(
                  name,
                ))
            )
              parts.set(name, b);
          }
          zip.readEntry();
        } catch (e) {
          reject(e);
        }
      });
      zip.readEntry();
    });
  } finally {
    zip.close();
  }
  if (!names.has(main) || !names.has("[Content_Types].xml")) throw Error("missing-main");
  if (checkOnly) return source;
  const xml = (n: string) => utf8(parts.get(n) ?? Buffer.alloc(0));
  const body = xml(main);
  if (fmt === "docx") {
    let para = "",
      inBody = false;
    parse(
      body,
      (n) => {
        if (n === "body") inBody = true;
      },
      (n, t) => {
        if (n === "t" && inBody) para += t;
        if (n === "p" && para) {
          source.paragraphs.push(para);
          para = "";
        }
      },
    );
    return source;
  }
  const paths = new Map<string, string>();
  parse(xml(main.replace("/", "/_rels/") + ".rels"), (n, a) => {
    if (n === "Relationship") paths.set(a.Id, posix.resolve("/" + posix.dirname(main), a.Target).slice(1));
  });
  const refs: { path: string; name: string; visibleTab: number }[] = [];
  let visibleTab = 0;
  parse(body, (n, a) => {
    if (n !== (fmt === "xlsx" ? "sheet" : "sldId") || (a.state && a.state !== "visible")) return;
    // Count visible tabs even when the target is a chart sheet and has no data grid.
    visibleTab++;
    const rid = Object.entries(a).find(([k]) => k.endsWith(":id"))?.[1];
    const path = rid ? paths.get(rid) : undefined;
    if (!path || !parts.has(path)) return;
    refs.push({ path, name: a.name ?? "", visibleTab });
  });
  if (fmt === "pptx") {
    for (const { path } of refs) {
      let text = "",
        visible = true;
      parse(
        xml(path),
        (n, a) => {
          if (n === "sld" && ["0", "false"].includes(a.show)) visible = false;
        },
        (n, t) => {
          if (n === "t") text += t;
        },
      );
      if (visible) source.slides.push(text);
    }
    if (!source.slides.length) throw Error("no-slides");
    return source;
  }
  if (!refs.length) throw Error("no-visible-sheet");
  const shared: string[] = [],
    styles: string[] = [],
    codes = new Map<number, string>();
  if (parts.has("xl/sharedStrings.xml")) {
    let str = "",
      phonetic = false;
    parse(
      xml("xl/sharedStrings.xml"),
      (n) => {
        if (n === "rPh") phonetic = true;
      },
      (n, t) => {
        if (n === "t" && !phonetic) str += t;
        if (n === "rPh") phonetic = false;
        if (n === "si") {
          shared.push(str);
          str = "";
        }
      },
    );
  }
  if (parts.has("xl/styles.xml")) {
    let inFormats = false;
    parse(
      xml("xl/styles.xml"),
      (n, a) => {
        if (n === "numFmt") codes.set(+a.numFmtId, a.formatCode);
        if (n === "cellXfs") inFormats = true;
        if (n === "xf" && inFormats) styles.push(codes.get(+a.numFmtId) ?? a.numFmtId ?? "0");
      },
      (n) => {
        if (n === "cellXfs") inFormats = false;
      },
    );
  }
  for (const { path, name, visibleTab } of refs) {
    const sheet: Sheet = {
      name,
      path,
      visibleTab,
      cells: [],
      hiddenRows: [],
      hiddenCols: [],
      merges: [],
      outside: 0,
    };
    let c: SourceCell | undefined;
    // The report states the address limits. Do not parse megabytes outside the observed area twice.
    let sheetXml = xml(path);
    if (sheetXml.length > 5_000_000) {
      const stop = /<(?:\w+:)?row\b[^>]*\br="(?:20[1-9]|2[1-9]\d|[3-9]\d\d|\d{4,7})"/.exec(sheetXml);
      const end = sheetXml.lastIndexOf("</sheetData>");
      if (stop && end > stop.index) {
        sheetXml = sheetXml.slice(0, stop.index) + sheetXml.slice(end);
        sheet.outside++;
      }
    }
    parse(
      sheetXml,
      (n, a) => {
        if (n === "dimension" && a.ref) {
          const origin = a.ref.split(":")[0];
          if (!/^[A-Z]{1,3}[1-9]\d{0,6}$/.test(origin)) throw Error("invalid-xml");
          sheet.origin = origin;
        }
        if (n === "row" && ["1", "true"].includes(a.hidden) && +a.r <= 200) sheet.hiddenRows.push(+a.r - 1);
        if (n === "col" && ["1", "true"].includes(a.hidden))
          for (let j = +a.min; j <= Math.min(50, +a.max); j++) sheet.hiddenCols.push(j - 1);
        if (n === "mergeCell" && coord(a.ref.split(":")[0])) sheet.merges.push(a.ref);
        if (n === "c") {
          if (!coord(a.r)) {
            sheet.outside++;
            c = undefined;
            return;
          }
          c = {
            addr: a.r,
            raw: "",
            type: a.t ?? "n",
            style: +(a.s ?? 0),
            formula: false,
            fmt: styles[+(a.s ?? 0)] ?? "0",
          };
        }
        if (c && n === "f") c.formula = true;
      },
      (n, t) => {
        if (!c) return;
        if (n === "v") c.raw = c.type === "s" ? (shared[+t] ?? "") : t;
        if (n === "t" && c.type === "inlineStr") c.raw += t;
        if (n === "c") {
          if (c.raw !== "" || c.formula) sheet.cells.push(c);
          c = undefined;
        }
      },
    );
    source.sheets.push(sheet);
  }
  return source;
}

export async function fetchOne(s: Sample, cache: string, logPath: string) {
  if (s.group === "landing" && !existsSync(fileOf(s, cache))) {
    throw Error("missing-landing-input");
  }
  return fetchNamed(s, fileOf(s, cache), logPath);
}
export async function fetchNamed(
  s: Pick<Sample, "id" | "bytes" | "sha256" | "url">,
  target: string,
  logPath: string,
) {
  if (existsSync(target)) {
    checked(target, s);
    log(logPath, { time: new Date().toISOString(), id: s.id, sha256: s.sha256, via: "cache" });
    return;
  }
  assert(s.url);
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const signal = AbortSignal.timeout(45000);
      let u = new URL(s.url);
      for (let hop = 0; hop < 6; hop++) {
        if (
          u.protocol !== "https:" ||
          u.username ||
          u.password ||
          u.port ||
          !u.hostname.includes(".") ||
          /^(?:\[|\d+\.)|\.(?:local|internal|localhost|invalid)$/i.test(u.hostname)
        )
          throw Error("non-https");
        const response = await fetch(u, { signal, redirect: "manual" });
        const next = response.headers.get("location");
        if (next && response.status >= 300 && response.status < 400) {
          await response.body?.cancel();
          u = new URL(next, u);
          continue;
        }
        if (!response.ok || !response.body) {
          await response.body?.cancel();
          if (response.status === 429) {
            const seconds = Number(response.headers.get("retry-after") ?? 300);
            await new Promise((r) =>
              setTimeout(r, (Number.isFinite(seconds) ? Math.max(1, Math.min(seconds, 1800)) : 300) * 1000),
            );
          }
          throw Error("http-" + response.status);
        }
        let size = 0;
        const chunks: Buffer[] = [];
        for await (const b of response.body) {
          size += b.length;
          if (size > s.bytes) throw Error("size");
          chunks.push(Buffer.from(b));
        }
        const file = Buffer.concat(chunks);
        if (digest(file) !== s.sha256 || size !== s.bytes) throw Error("digest");
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, file, { flag: "wx" });
        log(logPath, { time: new Date().toISOString(), id: s.id, attempt, via: "url", sha256: s.sha256 });
        return;
      }
      throw Error("redirect");
    } catch (e) {
      log(logPath, { time: new Date().toISOString(), id: s.id, attempt, error: reason(e) });
      if (attempt === 3 || /^(http-4(?!29)|digest|size)/.test(reason(e))) throw e;
      await new Promise((r) => setTimeout(r, attempt * 1500));
    }
  }
}
