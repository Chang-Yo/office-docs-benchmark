/// <reference lib="dom" />
/// <reference lib="dom.iterable" />
import { strict as assert } from "node:assert";
import { readFileSync, readdirSync } from "node:fs";
import { join, isAbsolute, basename, dirname } from "node:path";
import { stripTypeScriptTypes } from "node:module";
import { chromium, type Page, type Browser } from "playwright-core";
import { digest as hash, root, read, folderHash } from "./input.ts";
import type { Format, ContentRule, Token, ImageRect, CellInfo, PageRect } from "../harness/shared.ts";
import type * as Extract from "./extract.ts";
export type Declaration = {
  name: string;
  code: string;
  version: string;
  assets: Record<string, string>;
  mode: "words" | "cells" | "canvas";
  selector: string;
};
export type Profile = { width: number; height: number };
export type Outcome = "ok" | "blank" | "timeout" | "crash" | "error" | "tool";
export type Trace = {
  status: Outcome;
  reason: string;
  callback: number | null;
  first: number | null;
  ready: number | null;
  units: number;
  visible: boolean;
  wall: number;
  denied: number;
  uncaught: number;
  broken: number;
};
export const emptyTrace = (status: Outcome, reason: string): Trace => ({
  status,
  reason,
  callback: null,
  first: null,
  ready: null,
  units: 0,
  visible: false,
  wall: 0,
  denied: 0,
  uncaught: 0,
  broken: 0,
});
const vue = ["vue/dist/vue.global.prod.js", "vue-demi/lib/index.iife.js"];
const supported = {
  docx: {
    "docx-preview": ["jszip/dist/jszip.min.js", "docx-preview/dist/docx-preview.min.js"],
    "vue-office": [
      ...vue,
      "@vue-office/docx/lib/v3/vue-office-docx.umd.js",
      "@vue-office/docx/lib/v3/index.css",
    ],
  },
  pptx: {
    pptxjs: ["@meshesha/pptxjs/dist/pptxjs.umd.js"],
    "vue-office": [...vue, "@vue-office/pptx/lib/v3/vue-office-pptx.umd.js"],
  },
  xlsx: {
    sheetjs: ["xlsx/dist/xlsx.full.min.js"],
    "vue-office": [
      ...vue,
      "@vue-office/excel/lib/v3/vue-office-excel.umd.js",
      "@vue-office/excel/lib/v3/index.css",
    ],
  },
};
export function declare(fmt: Format, options: string[], lite?: string) {
  const conf: Record<string, string[]> = { ...supported[fmt] };
  if (lite && (!options.length || options.includes("office-lite"))) {
    conf["office-lite"] = readdirSync(lite, { recursive: true, encoding: "utf8" })
      .filter((k) => k.endsWith(".js"))
      .map((k) => k.replaceAll("\\", "/"))
      .sort();
    assert(conf["office-lite"].includes(fmt + "/index.js"), "Office Lite 入口缺失");
  }
  const selectors: Record<string, string> =
    fmt === "docx"
      ? { "docx-preview": "section.docx", "vue-office": "section.docx", "office-lite": ".dl-page" }
      : fmt === "pptx"
        ? {
            "vue-office": ".pptx-preview-slide-wrapper",
            pptxjs: ".pptxjs-slide-wrap",
            "office-lite": ".pl-slide",
          }
        : { "vue-office": "canvas.x-spreadsheet-table", sheetjs: "table", "office-lite": ".xl-grid" };
  const names = Object.keys(conf)
    .filter((code) => !options.length || options.includes(code))
    .sort();
  return names.map((code): Declaration => {
    assert(Object.hasOwn(conf, code), "不支持 " + code + " " + fmt);
    const base = code === "office-lite" ? lite! : join(root, "node_modules");
    const pkg =
      code === "office-lite"
        ? ""
        : code === "pptxjs"
          ? "@meshesha/pptxjs"
          : code === "sheetjs"
            ? "xlsx"
            : code === "vue-office"
              ? "@vue-office/" + (fmt === "xlsx" ? "excel" : fmt)
              : code;
    const assets = Object.fromEntries(conf[code].map((file) => [file, hash(readFileSync(join(base, file)))]));
    const { version } = read<{ version: string }>(join(base, pkg, "package.json"));
    if (code === "office-lite")
      assert.equal(read<{ name: string }>(join(base, pkg, "package.json")).name, "office-lite");
    const mode = fmt !== "xlsx" ? "words" : code === "vue-office" ? "canvas" : "cells";
    return { name: code, code, version, assets, mode, selector: selectors[code] };
  });
}
export const officialBrowser = "159.0.8154.59";
export const kitHash = "b4499afb0be8a69316288d176134f71b80c2184a08099d2dd41d8adb65108dae";
let verifiedRoot: string | undefined;
export function browserBuild(refresh = false) {
  const path = process.env.ODB_CHROME;
  if (!path) return null;
  assert(
    isAbsolute(path) && basename(path) === "chrome.exe",
    "set ODB_CHROME to the pinned Chrome for Testing executable",
  );
  const dir = dirname(path);
  if (refresh || verifiedRoot !== dir) {
    assert.equal(
      folderHash(dir),
      kitHash,
      "Chrome for Testing tree does not match the official pinned version",
    );
    verifiedRoot = dir;
  }
  return kitHash;
}
export function launch() {
  const pinned = browserBuild();
  return chromium.launch({
    channel: "chrome",
    ...(pinned ? { executablePath: process.env.ODB_CHROME } : {}),
    headless: true,
    chromiumSandbox: true,
    args: ["--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND"],
  });
}

const origin = "https://odb.invalid/";
const fileCache = new Map<string, Buffer>();
function resource(file: string, expected: string) {
  const key = file + expected;
  let buf = fileCache.get(key);
  if (!buf) {
    buf = readFileSync(file);
    assert.equal(hash(buf), expected, "asset changed");
    fileCache.set(key, buf);
  }
  return buf;
}
const moduleSource = (path: string) =>
  stripTypeScriptTypes(readFileSync(join(root, "harness", path), "utf8"));
const shared = moduleSource("shared.ts");
const extract = moduleSource("../standard/extract.ts").replace("../harness/shared.ts", "./shared.js");
assert(extract.includes("./shared.js"));
export async function pageFor(browser: Browser, p: Profile, d?: Declaration, lite?: string) {
  const context = await browser.newContext({
    viewport: p,
    locale: "en-US",
    timezoneId: "UTC",
    deviceScaleFactor: 1,
    serviceWorkers: "block",
    acceptDownloads: false,
    permissions: [],
  });
  let denied = 0,
    uncaught = 0,
    crash = false;
  const assets = d?.assets ?? {};
  const base = d?.code === "office-lite" ? lite! : join(root, "node_modules");
  const csp =
    "default-src 'none'; script-src 'self'; base-uri 'none'; form-action 'none'; style-src 'unsafe-inline' 'self' blob:; font-src blob: data:; img-src blob: data:; media-src blob: data:; connect-src blob: data:; worker-src blob:";
  try {
    await context.route("**/*", async (route) => {
      const url = route.request().url();
      const js = (body: string | Buffer) => route.fulfill({ contentType: "text/javascript", body });
      if (url === origin)
        return route.fulfill({
          contentType: "text/html",
          headers: { "Content-Security-Policy": csp },
          body: '<!doctype html><html lang="en"><meta charset="utf-8"><style>html,body{margin:0;padding:0}#host{width:100vw;height:100vh}</style><div id="host"></div></html>',
        });
      if (url.startsWith(origin)) {
        const name = url.slice(origin.length);
        if (name === "shared.js") return js(shared);
        if (name === "extract.js") return js(extract);
        if (name === "audit/zip.js")
          return js(readFileSync(join(root, "node_modules/jszip/dist/jszip.min.js")));
        if (Object.hasOwn(assets, name))
          return route.fulfill({
            contentType: name.endsWith(".css") ? "text/css" : "text/javascript",
            body: resource(join(base, name), assets[name]),
          });
      }
      denied++;
      await route.abort();
    });
    await context.routeWebSocket("**/*", async (ws) => {
      denied++;
      await ws.close();
    });
    const page = await context.newPage();
    context.on("page", async (other) => {
      if (other !== page) {
        denied++;
        await other.close().catch(() => {});
      }
    });
    page.on("crash", () => {
      crash = true;
    });
    page.on("pageerror", () => {
      uncaught++;
    });
    page.on("dialog", async (dialog) => {
      denied++;
      await dialog.dismiss().catch(() => {});
    });
    page.setDefaultTimeout(12000);
    await page.goto(origin);
    await context.setOffline(true);
    await page.evaluate(() => {
      const w = window as unknown as Web;
      w.blocked = 0;
      document.addEventListener("securitypolicyviolation", () => {
        w.blocked++;
      });
    });
    return { context, page, stats: () => ({ denied, uncaught, crash }) };
  } catch (err) {
    await context.close();
    throw err;
  }
}
export type Room = Awaited<ReturnType<typeof pageFor>>;

export type Draw = {
  t: string;
  x: number;
  y: number;
  w: number;
  a: string;
  b: string;
  px: number;
  clip?: number[];
};
type Instance = { destroy?: () => void; setSheet?: (index: number) => Promise<void> };
type Web = {
  blocked: number;
  process?: { env: { NODE_ENV: string } };
  odbTask: () => Promise<void>;
  reset?: () => void;
  sheet?: (i: number) => Promise<void>;
  sheetName?: string;
  tabs?: string[];
  drawings?: WeakMap<HTMLCanvasElement, Draw[]>;
  extract: typeof Extract;
  docx: { renderAsync: (bytes: ArrayBuffer, node: Element) => Promise<void> };
  PPTXjs: { PptxViewer: new (el: Element) => Instance & { load: (bytes: ArrayBuffer) => Promise<void> } };
  Vue: {
    createApp: (render: () => unknown) => {
      config: { errorHandler: (e: unknown) => void };
      mount: (el: Element) => void;
      unmount: () => void;
    };
    h: (t: unknown, p: object) => unknown;
  };
  XLSX: {
    read: (b: ArrayBuffer) => {
      SheetNames: string[];
      Sheets: Record<string, unknown>;
      Workbook?: { Sheets?: { Hidden?: number }[] };
    };
    utils: { sheet_to_html: (sheet: unknown) => string };
  };
};
export async function install(page: Page, d: Declaration, fmt: Format, bytes: Buffer, watch = false) {
  if (d.code === "vue-office")
    await page.evaluate(() => {
      (window as unknown as Web).process = { env: { NODE_ENV: "production" } };
    });
  if (d.code !== "office-lite")
    for (const file of Object.keys(d.assets)) {
      const url = origin + file;
      if (file.endsWith(".css")) await page.addStyleTag({ url });
      else await page.addScriptTag({ url });
    }
  if (watch && d.mode === "canvas") await page.evaluate(watchCanvas);
  await page.evaluate(
    async ({ code, fmt, b64 }) => {
      const w = window as unknown as Web;
      const host = document.getElementById("host")!;
      const input = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;
      if (code === "office-lite") {
        const entry = "/" + fmt + "/index.js";
        const mod = await import(entry);
        const render = mod[{ docx: "renderDocx", pptx: "renderPptx", xlsx: "renderXlsx" }[fmt]];
        if (!render) throw Error("missing entry");
        w.odbTask = async () => {
          const inst: Instance = await render(host, input.slice(0));
          w.reset = () => inst.destroy?.();
          if (inst.setSheet) w.sheet = async (i) => inst.setSheet!(i);
        };
      } else if (code === "docx-preview" && w.docx?.renderAsync)
        w.odbTask = () => w.docx.renderAsync(input.slice(0), host);
      else if (code === "pptxjs" && w.PPTXjs?.PptxViewer) {
        w.odbTask = async () => {
          const instance = new w.PPTXjs.PptxViewer(host);
          w.reset = () => instance.destroy?.();
          await instance.load(input.slice(0));
        };
      } else if (code === "sheetjs" && w.XLSX?.utils) {
        w.odbTask = async () => {
          const book = w.XLSX.read(input.slice(0));
          w.tabs = book.SheetNames.filter((_, i) => !book.Workbook?.Sheets?.[i]?.Hidden);
          w.sheet = async (i) => {
            const sheet = w.tabs![i];
            w.sheetName = sheet;
            host.innerHTML = w.XLSX.utils.sheet_to_html(book.Sheets[sheet]);
          };
          await w.sheet(0);
        };
      } else if (code === "vue-office" && w.Vue) {
        const component = (window as unknown as Record<string, unknown>)[
          "vue-office-" + (fmt === "xlsx" ? "excel" : fmt)
        ];
        if (!component) throw Error("missing component");
        w.odbTask = () =>
          new Promise((resolve, reject) => {
            const src = input.slice(0);
            const app = w.Vue.createApp(() =>
              w.Vue.h(component, {
                src,
                style: { height: "100vh" },
                onRendered: () => resolve(),
                onError: reject,
              }),
            );
            app.config.errorHandler = reject;
            w.reset = () => app.unmount();
            app.mount(host);
          });
      } else throw Error("missing API");
    },
    { code: d.code, fmt, b64: bytes.toString("base64") },
  );
}

// A second, untimed page observes drawing commands. Timing runs do not change any Canvas API.
function watchCanvas() {
  const w = window as unknown as Web;
  const log = new WeakMap<HTMLCanvasElement, Draw[]>();
  w.drawings = log;
  const proto = CanvasRenderingContext2D.prototype;
  const last = new WeakMap<CanvasRenderingContext2D, number[]>();
  const rect = proto.rect;
  proto.rect = function (x, y, width, height) {
    rect.call(this, x, y, width, height);
    const m = this.getTransform();
    last.set(this, [x * m.a + m.e, y * m.d + m.f, width * m.a, height * m.d]);
  };
  const clear = proto.clearRect;
  proto.clearRect = function (x, y, width, height) {
    clear.call(this, x, y, width, height);
    if (x <= 0 && y <= 0 && width >= this.canvas.width * 0.8 && height >= this.canvas.height * 0.8)
      log.set(this.canvas, []);
  };
  for (const op of ["fillText", "strokeText"] as const) {
    const original = proto[op];
    proto[op] = function (text, x, y, maxWidth) {
      original.call(this, text, x, y, maxWidth);
      const canvas = this.canvas;
      if (!log.has(canvas)) log.set(canvas, []);
      const marks = log.get(canvas)!;
      if (marks.length >= 30000) return;
      const m = this.getTransform();
      const point = new DOMPoint(x, y).matrixTransform(m);
      const size = this.measureText(text).width;
      marks.push({
        t: String(text),
        x: point.x,
        y: point.y,
        w: Math.min(maxWidth ?? size, size) * m.a,
        a: this.textAlign,
        b: this.textBaseline,
        px: parseFloat(this.font) || 12,
        clip: last.get(this),
      });
    };
  }
}
export const reset = async (page: Page) => {
  await page.evaluate(() => {
    const w = window as unknown as Web;
    w.reset?.();
    w.reset = undefined;
    w.sheet = undefined;
    w.sheetName = undefined;
    w.tabs = undefined;
    const host = document.getElementById("host")!;
    host.replaceChildren();
    host.removeAttribute("style");
    host.removeAttribute("class");
    window.scrollTo(0, 0);
    w.blocked = 0;
  });
};
export async function bounded<T>(task: Promise<T>, limit: number, sentinel: string) {
  let handle: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      task,
      new Promise<never>((_, reject) => {
        handle = setTimeout(() => reject(Error(sentinel)), limit);
      }),
    ]);
  } finally {
    clearTimeout(handle);
  }
}
export async function measure(room: Room, d: Declaration, limit: number, quick = false): Promise<Trace> {
  const { page, stats } = room;
  const before = stats();
  const start = performance.now();
  let result: Trace;
  try {
    const reply = await bounded(
      page.evaluate(
        async ({ selector, mode, quick }) => {
          const w = window as unknown as Web;
          const host = document.getElementById("host")!;
          const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
          const start = performance.now();
          const elapsed = () => performance.now() - start;
          const visible = (el: Element, view: boolean) => {
            const rect = el.getBoundingClientRect();
            return (
              rect.width > 0 &&
              rect.height > 0 &&
              (!view ||
                (rect.bottom > 0 && rect.right > 0 && rect.top < innerHeight && rect.left < innerWidth)) &&
              el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
            );
          };
          const hasContent = (unit: Element, view: boolean) => {
            if (!visible(unit, view)) return false;
            // A canvas response only means that a canvas was painted. Readable body content is checked separately.
            if (unit instanceof HTMLCanvasElement) {
              if (!unit.width || !unit.height) return false;
              const ctx = unit.getContext("2d");
              if (!ctx) return false;
              try {
                const pix = ctx.getImageData(
                  0,
                  0,
                  Math.min(unit.width, 480),
                  Math.min(unit.height, 260),
                ).data;
                for (let i = 0; i < pix.length; i += 4)
                  if (pix[i + 3] && Math.min(pix[i], pix[i + 1], pix[i + 2]) < 215) return true;
                return false;
              } catch {
                return false;
              }
            }
            const walker = document.createTreeWalker(unit, NodeFilter.SHOW_TEXT);
            const range = document.createRange();
            for (let t = walker.nextNode(); t; t = walker.nextNode()) {
              if (!t.nodeValue?.trim()) continue;
              const e = t.parentElement;
              if (
                !e ||
                e.closest("style,script,template,.rowhead,thead .colhead") ||
                !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })
              )
                continue;
              if (mode === "cells" && !e.closest("td:not(.rowhead)")) continue;
              range.selectNodeContents(t);
              for (const b of range.getClientRects())
                if (
                  b.width > 0 &&
                  b.height > 0 &&
                  (!view || (b.top < innerHeight && b.left < innerWidth && b.bottom > 0 && b.right > 0))
                )
                  return true;
            }
            for (const item of unit.querySelectorAll("img,svg image,svg path,svg rect,svg ellipse,canvas")) {
              if (visible(item, view) && (!(item instanceof HTMLImageElement) || item.naturalWidth > 0))
                return true;
            }
            return false;
          };
          const items = () => Array.from(host.querySelectorAll(selector));
          let first: number | null = null,
            done = false;
          const scan = async () => {
            while (!done) {
              await frame();
              if (done) return;
              if (items().some((e) => hasContent(e, true))) {
                await frame();
                if (!done && items().some((e) => hasContent(e, true))) {
                  first = elapsed();
                  return;
                }
              }
            }
          };
          const watch = quick ? null : scan();
          try {
            let callback: number;
            try {
              await w.odbTask();
              callback = elapsed();
            } catch {
              return {
                status: "error",
                reason: "api-rejected",
                callback: null,
                first,
                ready: null,
                visible: false,
                units: 0,
                broken: 0,
                blocked: w.blocked,
              } as const;
            }
            if (!quick) {
              await document.fonts.ready;
              await Promise.all(
                Array.from(host.querySelectorAll("img"), (img) =>
                  img.loading === "lazy" && !img.complete ? Promise.resolve() : img.decode().catch(() => {}),
                ),
              );
            }
            let units = 0,
              visible = false;
            let before = "",
              settled = 0;
            do {
              await frame();
              const current = items();
              visible = current.some((e) => hasContent(e, true));
              // Avoid an extra layout read of the whole document on each frame.
              const key = [
                visible,
                current.length,
                host.scrollWidth,
                host.scrollHeight,
                current.at(-1)?.getBoundingClientRect().bottom ?? 0,
              ].join("|");
              settled = key === before ? settled + 1 : 0;
              before = key;
              if ((visible && (quick || settled >= 1)) || elapsed() - callback > (quick ? 350 : 1500)) break;
              if (!visible && settled >= 2 && current.some((e) => hasContent(e, false))) break;
            } while (true);
            const ready = elapsed();
            units = items().filter((e) => hasContent(e, false)).length;
            const broken = Array.from(host.querySelectorAll("img")).filter(
              (i) => i.complete && !i.naturalWidth,
            ).length;
            done = true;
            if (watch) await watch;
            if (!units)
              return {
                status: "blank",
                reason: "no-content-signal",
                callback,
                first,
                ready: null,
                visible,
                units,
                broken,
                blocked: w.blocked,
              } as const;
            return {
              status: "ok",
              reason: "",
              callback,
              first,
              ready: quick || !visible || settled < 1 ? null : ready,
              visible,
              units,
              broken,
              blocked: w.blocked,
            } as const;
          } finally {
            done = true;
          }
        },
        { selector: d.selector, mode: d.mode, quick },
      ),
      limit,
      "deadline",
    );
    const { blocked, ...trace } = reply;
    result = { ...trace, denied: blocked, wall: 0, uncaught: 0 };
  } catch (e) {
    result = stats().crash
      ? emptyTrace("crash", "page-crash")
      : e instanceof Error && e.message === "deadline"
        ? emptyTrace("timeout", "deadline")
        : emptyTrace("tool", "observer");
  }
  const after = stats();
  result.uncaught = after.uncaught - before.uncaught;
  result.denied += after.denied - before.denied;
  result.wall = performance.now() - start;
  if (after.crash) {
    result.status = "crash";
    result.reason = "page-crash";
  } else if (result.uncaught && result.status === "ok") {
    result.status = "error";
    result.reason = "uncaught";
  }
  return result;
}
export type Observation = {
  tokens: Token[];
  images: ImageRect[];
  tables: string[];
  frames: PageRect[];
  cells: CellInfo[];
  draws: Draw[];
  sheet: string | null;
  tabs: string[];
  text: string[];
};
const tabSelector = (code: string) =>
  code === "office-lite"
    ? ".xl-tabs > button.xl-tab"
    : ".x-spreadsheet-bottombar .x-spreadsheet-menu > li:not(:first-child)";
export async function extractPage(page: Page, d: Declaration): Promise<Observation> {
  return page.evaluate(
    async ({ selector, mode, code, tabSelector }) => {
      const w = window as unknown as Web;
      const source = "/extract.js";
      const lib = (w.extract ??= await import(source));
      const host = document.getElementById("host")!;
      const book = mode !== "words";
      const rule: ContentRule = {
        page: book ? null : selector,
        text: book ? null : selector,
        media: selector,
        ...(mode === "cells" ? { grid: selector } : {}),
      };
      const units = Array.from(host.querySelectorAll<HTMLElement>(selector));
      const cvs = units[0];
      const draws = cvs instanceof HTMLCanvasElement ? (w.drawings?.get(cvs) ?? []) : [];
      // Surrounding spaces are part of an Excel sheet name. Compare the unmodified
      // label exactly. A missing or ambiguous active tab gives no name evidence.
      const nodes = !book || code === "sheetjs" ? [] : Array.from(host.querySelectorAll(tabSelector));
      const tabs = code === "sheetjs" ? (w.tabs ?? []) : nodes.map((e) => e.textContent ?? "");
      const active = nodes.filter((e) => e.classList.contains(code === "office-lite" ? "on" : "active"));
      const title = code === "sheetjs" ? w.sheetName : active.length === 1 ? active[0].textContent : null;
      const sheet = title && tabs.filter((name) => name === title).length === 1 ? title : null;
      const cells = mode === "cells" ? lib.extractCells(host, rule) : [];
      if (code === "sheetjs") {
        const td = Array.from(host.querySelectorAll<HTMLTableCellElement>("table tbody td"));
        const source = td.filter((el) => el.id.startsWith("sjs-"));
        if (source.length) {
          const list: CellInfo[] = [];
          for (const el of source) {
            const match = /^sjs-([A-Z]{1,2})(\d+)$/.exec(el.id);
            if (!match) continue;
            const row = Number(match[2]) - 1,
              col = lib.columnIndex(match[1]);
            if (row >= 200 || col >= 50) continue;
            const style = getComputedStyle(el);
            const m = el.cloneNode(true) as HTMLElement;
            for (const br of m.querySelectorAll("br")) br.replaceWith("\n");
            const h = style.textAlign;
            const range = (i: number, n: number, max: number) =>
              Array.from({ length: Math.min(n, max - i) }, (_, j) => i + j);
            list.push({
              row,
              col,
              text: m.textContent.trim(),
              merge:
                el.rowSpan > 1 || el.colSpan > 1
                  ? { rows: range(row, el.rowSpan, 200), cols: range(col, el.colSpan, 50) }
                  : null,
              hAlign: h === "center" || h === "right" || h === "justify" ? h : "left",
              vAlign:
                style.verticalAlign === "top"
                  ? "top"
                  : style.verticalAlign === "middle"
                    ? "center"
                    : "bottom",
              wrap: !["nowrap", "pre"].includes(style.whiteSpace),
            });
          }
          cells.splice(0, cells.length, ...list);
        }
      }
      return {
        tokens: lib.extractTokens(host, rule),
        images: lib.extractImages(host, rule),
        tables: book ? [] : lib.extractTableShapes(host, rule),
        frames: lib.pageRects(host, selector),
        cells,
        draws,
        sheet: sheet ?? null,
        tabs,
        text: book ? [] : units.map((e) => e.innerText),
      };
    },
    { selector: d.selector, mode: d.mode, code: d.code, tabSelector: tabSelector(d.code) },
  );
}

// Use the workbook tab or public sheet selection API. Never click a document link.
export async function selectSheet(page: Page, d: Declaration, target: string) {
  const clicked = await page.evaluate(
    async ({ code, target, tabSelector }) => {
      const w = window as unknown as Web;
      // A chart sheet can precede a worksheet. The displayed tab index is
      // therefore not necessarily the worksheet's ordinal in the source.
      const nodes =
        code === "sheetjs"
          ? []
          : Array.from(document.getElementById("host")!.querySelectorAll<HTMLElement>(tabSelector));
      const tabs = code === "sheetjs" ? (w.tabs ?? []) : nodes.map((e) => e.textContent ?? "");
      const i = tabs.indexOf(target);
      if (!target || i < 0 || tabs.lastIndexOf(target) !== i) return false;
      if ((code === "sheetjs" || code === "office-lite") && w.sheet) {
        await w.sheet(i);
        return true;
      }
      if (code === "vue-office") {
        const li = nodes[i];
        if (!li || li.querySelector("a,button,form")) return false;
        for (const canvas of document.querySelectorAll<HTMLCanvasElement>("#host canvas.x-spreadsheet-table"))
          w.drawings?.delete(canvas);
        li.click();
        return true;
      }
      return false;
    },
    { code: d.code, target, tabSelector: tabSelector(d.code) },
  );
  if (clicked)
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
    });
  return clicked;
}
