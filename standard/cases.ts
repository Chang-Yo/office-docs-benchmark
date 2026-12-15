import { strict as assert } from "node:assert";
import JSZip from "jszip";
import {
  checked,
  loadSelection,
  formats,
  fileOf,
  digest,
  type Group,
  type Sample,
  type Selection,
} from "./input.ts";
import type { Format } from "../harness/shared.ts";

const parts = { docx: "word/document.xml", pptx: "ppt/presentation.xml", xlsx: "xl/workbook.xml" };
const benign = [
  "text",
  "short",
  "empty-zip",
  "no-root-rel",
  "no-main",
  "no-types",
  "empty-main",
  "wrong-type",
  "partial-package",
  "wrong-root",
];
const bases = new Map<string, Buffer>();
const mainFixture = (fmt: Format) => {
  const sample = loadSelection("fixtures").samples.find((s) => s.fmt === fmt)!;
  if (!bases.has(fmt)) bases.set(fmt, checked(fileOf(sample, ""), sample));
  return bases.get(fmt)!;
};
const randomAccess = [1, 2, 4, 8, 16, 32, 48, 64, 96, 128];
const texts = [
  "Route 3",
  "港湾站",
  "Café",
  "A\u0301",
  "مرحبا",
  "זמן",
  "🙂",
  "Ⅳ",
  "-12.00",
  "0.50%",
  "A &amp; B",
  "x &lt; y",
];
// Deterministic, inert specimens. Neither scripts nor outgoing references are used.
export async function generate(fmt: Format, group: Group, number: number): Promise<Buffer> {
  const file = mainFixture(fmt);
  const archive = await JSZip.loadAsync(file);
  const main = parts[fmt];
  const index = number - 1;
  const stamp = new Date(Date.UTC(2026, 0, 2));
  if (group === "bad") {
    const kind = benign[index];
    assert(kind);
    if (kind === "text") return Buffer.from("An ordinary text note (" + fmt + ").");
    if (kind === "short") return Buffer.from(fmt + "?");
    if (kind === "wrong-type") return mainFixture(formats[(formats.indexOf(fmt) + 1) % 3]);
    if (kind === "partial-package") return Buffer.from(file.subarray(0, 37 + formats.indexOf(fmt)));
    if (kind === "empty-zip") {
      const empty = new JSZip();
      return empty.generateAsync({ type: "nodebuffer", comment: fmt });
    }
    if (kind === "no-root-rel") archive.remove("_rels/.rels");
    else if (kind === "no-main") archive.remove(main);
    else if (kind === "no-types") archive.remove("[Content_Types].xml");
    else archive.file(main, kind === "empty-main" ? "" : "<ordinary/>", { date: stamp });
  } else {
    assert.equal(group, "generated");
    const feature = texts[index % texts.length],
      repeats = randomAccess[Math.floor(index / texts.length)];
    assert(feature && repeats);
    const path = { docx: main, pptx: "ppt/slides/slide1.xml", xlsx: "xl/sharedStrings.xml" }[fmt];
    const before = await archive.file(path)!.async("string");
    const anchor = fmt === "xlsx" ? "Station" : "Monthly ledger";
    const changed = before.replace(anchor, () =>
      Array.from({ length: repeats }, (_, j) => feature + (j + 1)).join(" · "),
    );
    assert.notEqual(before, changed);
    archive.file(path, changed, { date: stamp });
  }
  for (const item of Object.values(archive.files)) item.date = stamp;
  return archive.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
}
export async function synthetic(group: "bad" | "generated") {
  const selection: Selection = { samples: [], reserve: [], excluded: [], gaps: [] };
  const n = group === "bad" ? benign.length : texts.length * randomAccess.length;
  for (const fmt of formats)
    for (let k = 1; k <= n; k++) {
      const bytes = await generate(fmt, group, k);
      const id = (group === "bad" ? "B" : "G") + fmt[0].toUpperCase() + String(k).padStart(3, "0");
      const feature =
        group === "bad"
          ? benign[k - 1]
          : "series-" +
            (1 + ((k - 1) % texts.length)) +
            "-repeat-" +
            randomAccess[Math.floor((k - 1) / texts.length)];
      const s: Sample = {
        id,
        fmt,
        group,
        source: "controlled",
        case: feature,
        bytes: bytes.length,
        sha256: digest(bytes),
      };
      selection.samples.push(s);
    }
  assert.equal(new Set(selection.samples.map((s) => s.sha256)).size, selection.samples.length);
  return selection;
}
