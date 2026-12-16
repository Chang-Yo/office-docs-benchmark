import { strict as assert } from "node:assert";
import type { Format } from "../harness/shared.ts";
export const displayNames = [
  "display",
  "displayWindow",
  "number",
  "numberWindow",
  "numberText",
  "numberTextWindow",
  "formula",
  "negative",
  "date",
  "percent",
  "merge",
  "horizontal",
  "vertical",
  "wrap",
  "alignment",
];
export const excelNames = [
  "initialSheet",
  "literal",
  "literalWindow",
  "secondLiteral",
  "secondDisplay",
  ...displayNames,
];
export type Detail = {
  at: string;
  expected: number | string;
  got: number | string;
  pass?: number;
  total?: number;
};
export type State = "measured" | "unmeasurable" | "not-applicable" | "incomplete";
type Value = { state: "measured"; pass: number; total: number; value: number; detail: Detail[] };
type Gap = { state: Exclude<State, "measured">; reason: string; value: null };
export type Reading = Value | Gap;
export type Quality = Record<string, Reading>;
export function count(pass: number, total: number, detail: Detail[] = []): Reading {
  assert(
    Number.isSafeInteger(pass) && Number.isSafeInteger(total) && total > 0 && pass >= 0 && pass <= total,
  );
  return { state: "measured", pass, total, value: pass / total, detail };
}
export const na = (reason: string): Gap => ({ state: "not-applicable", reason, value: null });
export const missing = (reason: string): Gap => ({ state: "unmeasurable", reason, value: null });
export const incomplete = (reason: string): Gap => ({ state: "incomplete", reason, value: null });
export const pictureNames = ["overlap", "center", "size", "crop10", "crop20", "crop30", "picture"];
export const pdfNames = [
  "pdfTokens",
  "samePage",
  "line",
  "layout1",
  "layout3",
  "pixels20",
  "pixels40",
  "pixels60",
  "perceptual",
];
export const commonWords = [
  "characters",
  "precision",
  "adjacent",
  "ordered",
  "pages",
  "bitmap",
  ...pdfNames,
  ...pictureNames,
];
export const keysFor = (fmt: Format) =>
  fmt === "xlsx" ? excelNames : [...commonWords, ...(fmt === "docx" ? ["header", "table"] : ["aspect"])];
export const absent = (fmt: Format, why: Gap): Quality =>
  Object.fromEntries(keysFor(fmt).map((k) => [k, why]));
export const lower = (key: string) => key.startsWith("pixels") || key === "perceptual" || key.includes("-ms");
export const primary = (fmt: Format, office: boolean) =>
  fmt === "xlsx" ? (office ? "displayWindow" : "literalWindow") : office ? "pixels40" : "characters";
export const labels: Record<string, string> = {
  "fresh-callback-ms": "首次打开 · 接口回调",
  "fresh-first-ms": "首次打开 · 视口信号",
  "fresh-ready-ms": "首次打开 · 短暂稳定",
  "warm-callback-ms": "同页重开 · 接口回调",
  "warm-first-ms": "同页重开 · 视口信号",
  "warm-ready-ms": "同页重开 · 短暂稳定",
  initialSheet: "初始标签与首张可见数据表同名",
  literal: "源文本 AX200",
  literalWindow: "源文本 D8",
  secondLiteral: "表二源文本 D8",
  secondDisplay: "表二参照文字 D8",
  display: "Excel 参照文字 AX200",
  displayWindow: "Excel 参照文字 D8",
  number: "可解析数字 AX200",
  numberWindow: "可解析数字 D8",
  numberText: "同批数字格文字 AX200",
  numberTextWindow: "同批数字格文字 D8",
  formula: "公式显示",
  negative: "负数显示",
  date: "日期显示",
  percent: "百分比显示",
  merge: "合并区域",
  horizontal: "水平对齐",
  vertical: "垂直对齐",
  wrap: "换行属性",
  alignment: "三项排版同时一致",
  characters: "源字符覆盖",
  precision: "输出字符吻合",
  adjacent: "相邻字符对",
  ordered: "顺序保留的源字符",
  pages: "页框数相同",
  pdfTokens: "PDF 词块覆盖",
  samePage: "同页词块",
  line: "同一行",
  layout1: "中心偏差 ≤1%",
  layout3: "中心偏差 ≤3%",
  header: "页眉页脚行",
  table: "表格行结构",
  aspect: "宽高比",
  pixels20: "像素差 >20",
  pixels40: "像素差 >40",
  pixels60: "像素差 >60",
  perceptual: "Pixelmatch 差异",
  bitmap: "位图资源缩略图",
  overlap: "矩形覆盖",
  center: "图片中心",
  size: "图片宽高",
  crop10: "图块差 ≤10%",
  crop20: "图块差 ≤20%",
  crop30: "图块差 ≤30%",
  picture: "图片位置、尺寸、图块同时匹配",
};
