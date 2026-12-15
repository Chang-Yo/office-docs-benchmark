import { strict as assert } from "node:assert";
import { existsSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import JSZip from "jszip";
import { parse, digest } from "./input.ts";
import type { Page } from "playwright-core";
import pixelmatch from "pixelmatch";
import { imagesMatched, type ImageRect } from "../harness/shared.ts";
import { decodePng, diffShare, resample, whiteRaster, type Raster } from "../harness/png.ts";
import { count, missing, na, pictureNames, type Quality, type Detail, type Reading } from "./scores.ts";
import type { Observation } from "./browser.ts";
export const visualKeys = ["pixels20", "pixels40", "pixels60", "perceptual"];
export const eligible = (r: ImageRect) => r.right - r.left >= 0.01 && r.bottom - r.top >= 0.01;
export type Picture = ImageRect & { crop?: Raster };
export const pageName = (i: number) => "page-" + String(i + 1).padStart(3, "0") + ".png";
function rgba(r: Raster) {
  const data = new Uint8Array(r.width * r.height * 4);
  for (let i = 0, j = 0; i < r.data.length; i += 3, j += 4) {
    data[j] = r.data[i];
    data[j + 1] = r.data[i + 1];
    data[j + 2] = r.data[i + 2];
    data[j + 3] = 255;
  }
  return data;
}
export function pageDiff(a: Raster, b: Raster | null) {
  const actual =
    b === null
      ? whiteRaster(a.width, a.height)
      : b.width === a.width && b.height === a.height
        ? b
        : resample(b, a.width, a.height);
  const total = a.width * a.height;
  const different = [0, 0, 0];
  for (let i = 0; i < a.data.length; i += 3) {
    const delta = Math.max(
      Math.abs(a.data[i] - actual.data[i]),
      Math.abs(a.data[i + 1] - actual.data[i + 1]),
      Math.abs(a.data[i + 2] - actual.data[i + 2]),
    );
    if (delta > 20) different[0]++;
    if (delta > 40) different[1]++;
    if (delta > 60) different[2]++;
  }
  const alt = pixelmatch(rgba(a), rgba(actual), undefined, a.width, a.height, {
    threshold: 0.1,
    includeAA: true,
  });
  return { total, values: [...different, alt] };
}
export function thumbnail(r: Raster, area: ImageRect) {
  const x0 = Math.max(0, Math.round(area.left * r.width)),
    x1 = Math.min(r.width, Math.round(area.right * r.width));
  const y0 = Math.max(0, Math.round(area.top * r.height)),
    y1 = Math.min(r.height, Math.round(area.bottom * r.height));
  if (x0 >= x1 || y0 >= y1) return undefined;
  const width = x1 - x0,
    height = y1 - y0,
    data = new Uint8Array(width * height * 3);
  for (let y = y0; y < y1; y++)
    data.set(r.data.subarray((y * r.width + x0) * 3, (y * r.width + x1) * 3), (y - y0) * width * 3);
  return resample({ width, height, data }, 48, 48);
}
// One-to-one maximum-cardinality matching, separately for each geometric and pixel criterion.
export function matching(edges: number[][], n: number) {
  const assigned = new Int32Array(n).fill(-1);
  const search = (i: number, visited: Uint8Array): boolean => {
    for (const j of edges[i]) {
      if (visited[j]) continue;
      visited[j] = 1;
      if (assigned[j] === -1 || search(assigned[j], visited)) {
        assigned[j] = i;
        return true;
      }
    }
    return false;
  };
  let hit = 0;
  for (let i = 0; i < edges.length; i++) if (search(i, new Uint8Array(n))) hit++;
  return hit;
}
export function pictureScores(before: Picture[], after: Picture[], block?: string): Quality {
  const a = before.filter(eligible),
    b = after.filter(eligible);
  const gaps = (why: Reading) => Object.fromEntries(pictureNames.map((k) => [k, why]));
  if (block) return gaps(missing(block));
  if (!a.length) return gaps(na("no-eligible-picture"));
  if (a.length > 1200 || b.length > 1200 || a.length * b.length > 500000)
    return gaps(missing("too-many-pictures"));
  const known = imagesMatched(a, b);
  const result: Quality = {};
  const records = Object.fromEntries(pictureNames.map((k) => [k, [] as Detail[]]));
  let crops = true;
  for (const page of new Set(a.map((r) => r.page))) {
    const source = a.filter((r) => r.page === page),
      observed = b.filter((r) => r.page === page);
    if (source.some((e) => !e.crop) || observed.some((e) => !e.crop)) crops = false;
    const metrics = source.map((r) =>
      observed.map((t, index) => {
        const dx = Math.abs((t.left + t.right - r.left - r.right) / 2),
          dy = Math.abs((t.top + t.bottom - r.top - r.bottom) / 2);
        const dw = Math.abs((t.right - t.left) / (r.right - r.left) - 1),
          dh = Math.abs((t.bottom - t.top) / (r.bottom - r.top) - 1);
        const center = Math.max(dx, dy) <= 0.02 + 1e-12,
          size = Math.max(dw, dh) <= 0.05 + 1e-12;
        const diff = r.crop && t.crop ? diffShare(r.crop, t.crop, 40) : Infinity;
        return {
          index,
          center,
          size,
          crop10: diff <= 0.1,
          crop20: diff <= 0.2,
          crop30: diff <= 0.3,
          picture: center && size && diff <= 0.2,
        };
      }),
    );
    for (const k of pictureNames) {
      const pass =
        k === "overlap"
          ? imagesMatched(source, observed).matched
          : matching(
              metrics.map((row) => row.filter((c) => c[k as keyof typeof c]).map((c) => c.index)),
              observed.length,
            );
      records[k].push({
        at: "page-" + (page + 1),
        expected: source.length,
        got: observed.length,
        pass,
        total: source.length,
      });
    }
  }
  for (const key of pictureNames) {
    const detail = records[key];
    result[key] =
      !crops && (key.startsWith("crop") || key === "picture")
        ? missing("no-reliable-crop")
        : count(
            detail.reduce((s, v) => s + v.pass!, 0),
            a.length,
            detail,
          );
  }
  assert.equal(result.overlap.state === "measured" && result.overlap.pass, known.matched);
  return result;
}
export async function comparePages(
  ref: ImageRect[],
  obs: Observation,
  block: string | undefined,
  n: number | null,
  base: string | undefined,
  shot?: (i: number) => Promise<Raster | null>,
) {
  const src: Picture[] = ref.filter(eligible).map((p) => ({ ...p })),
    dst: Picture[] = obs.images.filter(eligible).map((p) => ({ ...p }));
  const details: Detail[][] = visualKeys.map(() => []);
  let gap: string | undefined;
  if (n === null || !base || !shot) gap = "no-office-raster";
  else
    for (let i = 0; i < n; i++) {
      const file = join(base, pageName(i));
      if (!existsSync(file)) {
        gap = "reference-raster-missing";
        continue;
      }
      const original = decodePng(readFileSync(file));
      const r = i < obs.frames.length ? await shot(i) : null;
      if (i < obs.frames.length && !r) {
        gap = "screen-capture-unavailable";
        continue;
      }
      const diff = pageDiff(original, r);
      diff.values.forEach((pass, j) =>
        details[j].push({ at: "page-" + (i + 1), pass, total: diff.total, expected: 0, got: pass }),
      );
      for (const p of src) if (p.page === i) p.crop = thumbnail(original, p);
      if (r) for (const p of dst) if (p.page === i) p.crop = thumbnail(r, p);
    }
  const q = pictureScores(src, dst, block);
  for (const [j, k] of visualKeys.entries()) {
    const detail = details[j],
      all = detail.reduce((s, v) => s + v.total!, 0);
    q[k] =
      gap || !all
        ? missing(gap ?? "no-raster")
        : count(
            detail.reduce((s, v) => s + v.pass!, 0),
            all,
            detail,
          );
  }
  return q;
}
export function screen(page: Page, selector: string) {
  return async (i: number): Promise<Raster | null> => {
    const locator = page.locator("#host " + selector).nth(i);
    try {
      const box = await locator.boundingBox({ timeout: 4000 });
      if (!box || box.width * box.height > 12000000 || box.height > 12000 || box.width > 12000) return null;
      const data = await locator.screenshot({
        animations: "disabled",
        caret: "hide",
        timeout: 7000,
        scale: "css",
      });
      const img = decodePng(data);
      if (Math.abs(img.width - box.width) > 2 || Math.abs(img.height - box.height) > 2) return null;
      return img;
    } catch {
      return null;
    }
  };
}

// This indicator compares the decoded resource, not its placement or crop on the page.
// Count distinct, directly embedded PNG/JPEG files only. No source text or bitmap leaves the process.
export async function sourcePictures(bytes: Buffer, word: boolean) {
  const zip = await JSZip.loadAsync(bytes);
  const paths = word
    ? ["word/document.xml"]
    : Object.keys(zip.files).filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p));
  const seen = new Set<string>();
  for (const path of paths) {
    const rel = zip.file(posix.join(posix.dirname(path), "_rels", posix.basename(path) + ".rels"));
    if (!rel) continue;
    const parts = new Map<string, string>();
    parse(await rel.async("string"), (n, a) => {
      if (
        n === "Relationship" &&
        a.Type?.endsWith("/image") &&
        a.TargetMode !== "External" &&
        /\.(png|jpe?g)$/i.test(a.Target)
      ) {
        const part = posix.resolve("/" + posix.dirname(path), a.Target).slice(1);
        if (/^(?:word|ppt)\/media\/[^/]+$/i.test(part)) parts.set(a.Id, part);
      }
    });
    if (!parts.size) continue;
    let shown = true;
    parse(await zip.file(path)!.async("string"), (n, a) => {
      if (n === "sld" && ["false", "0"].includes(a.show)) shown = false;
      if (n !== "blip" || !shown) return;
      const id = Object.entries(a).find(([k]) => k.endsWith(":embed"))?.[1];
      if (id && parts.has(id)) seen.add(parts.get(id)!);
    });
  }
  const values = new Map<string, string>();
  if (seen.size > 64) return null;
  let total = 0;
  for (const file of seen) {
    const part = zip.file(file);
    if (!part) return null;
    const b = await part.async("nodebuffer");
    total += b.length;
    if (total > 12000000) return null;
    const mime = file.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg";
    values.set(digest(b), "data:" + mime + ";base64," + b.toString("base64"));
  }
  return [...values.values()];
}
export async function decodedPictures(page: Page, selector: string, images: string[] | null) {
  if (!images) return missing("image-resource-limit");
  if (!images.length) return na("no-direct-png-jpeg");
  try {
    const result = await page.evaluate(
      async ({ images, selector }) => {
        const c = document.createElement("canvas");
        c.width = c.height = 32;
        const ctx = c.getContext("2d", { willReadFrequently: true })!;
        const draw = async (src: string) => {
          if (!src.startsWith("blob:") && !/^data:image\/(?:png|jpe?g|webp|gif|bmp)/i.test(src))
            throw Error("unobserved image");
          const img = new Image();
          img.src = src;
          await img.decode();
          if (img.naturalWidth * img.naturalHeight > 24000000) throw Error("large-image");
          ctx.fillStyle = "white";
          ctx.fillRect(0, 0, 32, 32);
          ctx.drawImage(img, 0, 0, 32, 32);
          return ctx.getImageData(0, 0, 32, 32).data;
        };
        const observed = new Set<string>();
        for (const unit of document.querySelectorAll("#host " + selector))
          for (const el of unit.querySelectorAll("img,svg image")) {
            if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
            const rect = el.getBoundingClientRect();
            if (!rect.width || !rect.height) continue;
            const url =
              el instanceof HTMLImageElement
                ? el.currentSrc
                : el.getAttribute("href") || el.getAttributeNS("http://www.w3.org/1999/xlink", "href");
            if (url) observed.add(url);
          }
        if (observed.size > 200) throw Error("too-many-images");
        const pool: Uint8ClampedArray[] = [];
        let unknown = 0;
        for (const src of observed) {
          try {
            pool.push(await draw(src));
          } catch {
            unknown++;
          }
        }
        const links: number[][] = [];
        for (const src of images) {
          const ref = await draw(src);
          links.push(
            pool.flatMap((target, j) => {
              let difference = 0;
              for (let i = 0; i < ref.length; i += 4)
                if (
                  Math.max(
                    Math.abs(ref[i] - target[i]),
                    Math.abs(ref[i + 1] - target[i + 1]),
                    Math.abs(ref[i + 2] - target[i + 2]),
                  ) > 40
                )
                  difference++;
              return difference <= 204 ? [j] : [];
            }),
          );
        }
        return { links, available: pool.length, unknown };
      },
      { selector, images },
    );
    const hits = matching(result.links, result.available);
    if (hits < images.length && result.unknown) return missing("partly-inaccessible-images");
    return count(hits, images.length, [
      { at: "file", expected: images.length, got: result.available, pass: hits, total: images.length },
    ]);
  } catch {
    return missing("image-decode-failed");
  }
}
