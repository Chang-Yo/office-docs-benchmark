// 读 Office 文件自己的结构。协议 5.1 节：表格的行列划分、哪些字是页眉页脚，这两类东西从 Office 的输出里读不出来，要直接读原文件。
// 只把文件当字节读进来、解包、找标签。不执行里面任何东西，也不往磁盘上解压。
// 这里的函数只在 Node 端用。浏览器端读不到文件。

import JSZip from "jszip";
import { normalizeToken, shapeOfTokens, splitTokens } from "./shared.ts";
import type { ImageRect } from "./shared.ts";

// ---------- 命名空间前缀 ----------

/** 通行前缀：命名空间的标准地址 → 这份评测的读取规则里用的前缀（"" 表示不带前缀）。Strict 写法的地址不同、前缀相同，一并列出。 */
const USUAL_PREFIX: Record<string, string> = {
  "http://schemas.openxmlformats.org/wordprocessingml/2006/main": "w",
  "http://purl.oclc.org/ooxml/wordprocessingml/main": "w",
  "http://schemas.openxmlformats.org/spreadsheetml/2006/main": "",
  "http://purl.oclc.org/ooxml/spreadsheetml/main": "",
  "http://schemas.openxmlformats.org/presentationml/2006/main": "p",
  "http://purl.oclc.org/ooxml/presentationml/main": "p",
  "http://schemas.openxmlformats.org/drawingml/2006/main": "a",
  "http://purl.oclc.org/ooxml/drawingml/main": "a",
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships": "r",
  "http://purl.oclc.org/ooxml/officeDocument/2006/relationships": "r",
  "http://schemas.openxmlformats.org/markup-compatibility/2006": "mc",
  "urn:schemas-microsoft-com:vml": "v",
  "http://schemas.microsoft.com/office/word/2010/wordml": "w14",
};

/** 从 from（一个 "<"）起找这个标签的收尾 ">"，属性值里的 ">" 不算。找不到返回 -1。 */
function tagEnd(xml: string, from: number): number {
  let quote = "";
  for (let i = from + 1; i < xml.length; i++) {
    const ch = xml[i];
    if (quote) { if (ch === quote) quote = ""; }
    else if (ch === "\"" || ch === "'") quote = ch;
    else if (ch === ">") return i + 1;
  }
  return -1;
}

/** 从 open（一个 "<"）起的一段到哪里结束：标签、注释、CDATA、处理指令、文档类型声明。不成文的 "<" 算一个字符。没有收尾返回 -1。 */
function blockEnd(xml: string, open: number): number {
  const next = xml[open + 1];
  if (xml.startsWith("<!--", open)) { const end = xml.indexOf("-->", open); return end < 0 ? -1 : end + 3; }
  if (xml.startsWith("<![CDATA[", open)) { const end = xml.indexOf("]]>", open); return end < 0 ? -1 : end + 3; }
  if (next === "?") { const end = xml.indexOf("?>", open); return end < 0 ? -1 : end + 2; }
  if (next === "!") {
    // 文档类型声明的内部子集 [ … ] 里也有 ">"，收尾是 "]>"
    const bracket = xml.indexOf("[", open), first = xml.indexOf(">", open);
    if (bracket >= 0 && bracket < first) { const end = xml.indexOf("]>", bracket); return end < 0 ? -1 : end + 2; }
    return tagEnd(xml, open);
  }
  if (next === "/" || /[A-Za-z_]/.test(next)) return tagEnd(xml, open);
  return open + 1;
}

/** 根元素的起始标签。找不到返回空串。 */
function rootTag(xml: string): string {
  const open = /<[A-Za-z_]/.exec(xml)?.index ?? -1;
  if (open < 0) return "";
  const end = tagEnd(xml, open);
  return xml.slice(open, end < 0 ? undefined : end);
}

/** 根元素上的声明里，要换的前缀 → 换成什么。本来就是通行写法的、地址不认识的，都不换。 */
function prefixRenames(tag: string): Map<string, string> {
  const renames = new Map<string, string>();
  for (const match of tag.matchAll(/\sxmlns(?::([\w.-]+))?\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    const usual = USUAL_PREFIX[match[2] ?? match[3] ?? ""];
    if (usual !== undefined && usual !== (match[1] ?? "")) renames.set(match[1] ?? "", usual);
  }
  return renames;
}

/**
 * 标签里的元素名和带前缀的属性名换前缀。属性值里的文字不动；不带前缀的属性名不动（它们不属于任何命名空间）。
 * 声明自己（xmlns:x="…"、xmlns="…"）跟着它声明的那个前缀一起换，换完的文本仍然是一份合法的 XML。
 */
function renameTag(tag: string, renames: ReadonlyMap<string, string>): string {
  const swapped = (prefix: string, local: string): string | null => {
    const to = renames.get(prefix);
    return to === undefined ? null : to === "" ? local : `${to}:${local}`;
  };
  const element = (name: string): string => {
    const cut = name.indexOf(":");
    return cut < 0 ? swapped("", name) ?? name : swapped(name.slice(0, cut), name.slice(cut + 1)) ?? name;
  };
  const attribute = (name: string): string => {
    if (name.startsWith("xmlns:")) {
      const to = renames.get(name.slice(6));
      return to === undefined ? name : to === "" ? "xmlns" : `xmlns:${to}`;
    }
    if (name === "xmlns") { const to = renames.get(""); return to ? `xmlns:${to}` : name; }
    const cut = name.indexOf(":");
    return cut < 0 ? name : swapped(name.slice(0, cut), name.slice(cut + 1)) ?? name;
  };
  let out = "", quote = "";
  for (let i = 0; i < tag.length;) {
    const ch = tag[i];
    if (quote) { out += ch; i++; if (ch === quote) quote = ""; continue; }
    if (ch === "\"" || ch === "'") { quote = ch; out += ch; i++; continue; }
    if (ch === "<" || ch === "/") {
      const name = /^[A-Za-z_][\w.:-]*/.exec(tag.slice(i + 1))?.[0];
      if (name) { out += ch + element(name); i += 1 + name.length; continue; }
    }
    if (/\s/.test(ch)) {
      // 属性名：后面跟着等号的才是
      const name = /^[A-Za-z_][\w.:-]*(?=\s*=)/.exec(tag.slice(i + 1))?.[0];
      if (name) { out += ch + attribute(name); i += 1 + name.length; continue; }
    }
    out += ch; i++;
  }
  return out;
}

/**
 * 把一个 XML 部件里命名空间的前缀换成通行写法，读取规则就可以一直按 <w:p>、<a:off>、r:id、<row> 这些写法找标签。
 * 前缀只是一个部件自己起的别名：同一个命名空间，有的生成工具写成 <row>，有的写成 <x:row>（候选池里 299 份 Excel 有 12 份是后一种）。
 * 只看根元素上的声明，只换元素名和带前缀的属性名；注释、CDATA、属性值里的文字不动。本来就是通行写法的，原样返回。
 */
export function usualPrefixes(xml: string): string {
  const renames = prefixRenames(rootTag(xml));
  if (renames.size === 0) return xml;
  let out = "";
  let at = 0;
  while (at < xml.length) {
    const open = xml.indexOf("<", at);
    if (open < 0) break;
    const end = blockEnd(xml, open);
    if (end < 0) break;
    out += xml.slice(at, open);
    const block = xml.slice(open, end);
    out += block.startsWith("<!") || block.startsWith("<?") ? block : renameTag(block, renames);
    at = end;
  }
  return out + xml.slice(at);
}

/** 读一个部件的文本，命名空间的前缀已经换成通行写法。 */
const partText = async (entry: JSZip.JSZipObject): Promise<string> => usualPrefixes(await entry.async("string"));

/** XML 里写的 &amp; 这一类符号，换回它们代表的字符。&amp; 放在最后换，&amp;lt; 才会还原成字面上的“&lt;”。 */
const decodeEntities = (text: string): string => text
  .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
  .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(parseInt(code, 10)))
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&apos;/g, "'").replace(/&amp;/g, "&");

/**
 * 一个文字处理部件（正文、页眉、页脚）里的各个段落，每个段落是它的文字。
 * 一段文字常常被拆在几个 <w:t> 里（比如半个词加粗），这里按出现的先后接起来。制表符、换行记成空格；它们自己是单独的标签，不在 <w:t> 里面。
 * 域的代码（<w:instrText>）和修订里删除的文字（<w:delText>）不是显示出来的文字，不读。域的结果（比如页码）在 <w:t> 里，照常读。
 */
export function paragraphsOfXml(xml: string): string[] {
  const out: string[] = [];
  for (const paragraph of xml.matchAll(/<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>/g)) {
    let text = "";
    // 每次匹配要么是一个 <w:t>…</w:t>，要么是一个自己闭合的标签（<w:tab/>、<w:br/>、<w:pPr/> 这些）。
    for (const piece of (paragraph[1] ?? "").matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:(\w+)(?:\s[^>]*)?\/>/g)) {
      if (piece[1] !== undefined) text += decodeEntities(piece[1]);
      else if (piece[2] === "tab" || piece[2] === "br" || piece[2] === "cr") text += " ";
      else if (piece[2] === "noBreakHyphen") text += "-";
    }
    out.push(text);
  }
  return out;
}

/**
 * Word 文件里页眉页脚各段的“样子”（协议 5.4 节“页眉页脚一致率”）。
 * 页眉页脚的文字不在正文里，单独放在 word/header*.xml、word/footer*.xml 这几个部件里，所以能准确知道哪些字是页眉页脚。
 * 没有文字的段落不列。文件里一个页眉页脚部件都没有，返回空数组。
 */
export async function docxHeaderFooterShapes(bytes: Buffer): Promise<string[]> {
  const zip = await JSZip.loadAsync(bytes);
  const out: string[] = [];
  for (const name of Object.keys(zip.files).filter((candidate) => /^word\/(header|footer)\d*\.xml$/.test(candidate)).sort()) {
    const part = zip.file(name);
    if (!part) continue;
    for (const paragraph of paragraphsOfXml(await partText(part))) {
      const shape = shapeOfTokens(splitTokens(paragraph).map((token) => normalizeToken(token.text)));
      if (shape) out.push(shape);
    }
  }
  return out;
}

// ---------- 表格的行形态（协议 5.4 节“表格结构一致率”的参照） ----------

/** 去掉修订记录里存的旧属性，只看现在的。文件含修订的已经不进样本，这里是保险。 */
const withoutChanges = (xml: string): string =>
  xml.replace(/<w:(?:trPrChange|tcPrChange|tblPrChange|tblGridChange)(?:\s[^>]*)?>[\s\S]*?<\/w:(?:trPrChange|tcPrChange|tblPrChange|tblGridChange)>/g, "");

/** 一个标签里某一属性的值：<w:gridSpan w:val="3" /> 的 val 是 3。 */
const attrOf = (tag: string, name: string): string | null => new RegExp(`\\sw:${name}="([^"]*)"`).exec(tag)?.[1] ?? null;

/** 一个开关型元素是不是开着。<w:hidden />，或者 w:val 是 true、1、on，都算开；false、0、off 算关。 */
const isOn = (tag: string): boolean => {
  const value = attrOf(tag, "val");
  return value === null || !["false", "0", "off"].includes(value);
};

/** 一段属性里某个数值属性的值，写成空元素 <w:gridBefore w:val="2" />。没有这个元素时是 0。 */
const countOf = (properties: string, name: string): number => {
  const tag = new RegExp(`<w:${name}(?:\\s[^>]*)?/>`).exec(properties)?.[0];
  const value = tag ? Number(attrOf(tag, "val")) : 0;
  return Number.isInteger(value) && value > 0 ? value : 0;
};

/** 一段属性里某个开关型元素（<w:vMerge w:val="restart" /> 或 <w:vMerge />）的 val；没有这个元素时是 undefined。 */
const switchOf = (properties: string, name: string): string | null | undefined => {
  const tag = new RegExp(`<w:${name}(?:\\s[^>]*)?/>|<w:${name}(?:\\s[^>]*)?>[\\s]*</w:${name}>`).exec(properties)?.[0];
  return tag === undefined ? undefined : attrOf(tag, "val");
};

/**
 * 一行里最外层格子的 (行形态字母, 占几列)，从左到右。嵌在格子里的表格，它的格子不算（那段深度不是 1）。
 * 字母：R 是一处纵向合并的第一行，C 是上面延续下来的纵向合并，S 是普通格子。
 */
function cellsOfRow(row: string): Array<[string, number]> {
  const out: Array<[string, number]> = [];
  let depth = 0;
  let from = 0;
  for (const tag of row.matchAll(/<w:tc(?:\s[^>]*)?>|<\/w:tc>/g)) {
    if (tag[0].startsWith("</")) {
      depth--;
      if (depth === 0) out.push(shapeOfCell(row.slice(from, tag.index)));
    } else {
      depth++;
      if (depth === 1) from = tag.index + tag[0].length;
    }
  }
  return out;
}

function shapeOfCell(cell: string): [string, number] {
  const properties = /<w:tcPr(?:\s[^>]*)?>([\s\S]*?)<\/w:tcPr>/.exec(cell)?.[1] ?? "";
  const span = countOf(properties, "gridSpan") || 1;
  const merge = switchOf(properties, "vMerge");
  return [merge === undefined ? "S" : merge === "restart" ? "R" : "C", span];
}

/** 一行的行形态。文件里标成隐藏的行返回 null。 */
function shapeOfRow(row: string): string | null {
  const properties = /<w:trPr(?:\s[^>]*)?>([\s\S]*?)<\/w:trPr>/.exec(row)?.[1] ?? "";
  const hidden = /<w:hidden(?:\s[^>]*)?\/>/.exec(properties);
  if (hidden && isOn(hidden[0])) return null;
  const cells = cellsOfRow(row).map(([letter, span]) => letter + "-".repeat(span - 1)).join("");
  return ".".repeat(countOf(properties, "gridBefore")) + cells + ".".repeat(countOf(properties, "gridAfter"));
}

/** 一张最外层表格的内容，它自己的每一行的行形态。嵌在格子里的表格不在这里读。 */
function rowShapes(table: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let from: number | undefined;
  for (const tag of table.matchAll(/<w:tbl(?:\s[^>]*)?>|<\/w:tbl>|<w:tr(?:\s[^>]*)?>|<\/w:tr>/g)) {
    if (tag[0].startsWith("<w:tbl")) depth++;
    else if (tag[0].startsWith("</w:tbl")) depth--;
    else if (tag[0].startsWith("<w:tr")) { if (depth === 1) from = tag.index + tag[0].length; }
    else if (depth === 1 && from !== undefined) {
      const shape = shapeOfRow(table.slice(from, tag.index));
      if (shape !== null) out.push(shape);
      from = undefined;
    }
  }
  return out;
}

/**
 * 文档正文里最外层的表格，每一行的行形态（协议 5.4 节“表格结构一致率”的参照）。
 * 最外层：不是嵌在别的表格的格子里。按出现的先后，所有表格的行连成一串，不记表格之间的分界。没有表格时返回空数组。
 */
export function tableShapesOfXml(xml: string): string[] {
  const body = /<w:body(?:\s[^>]*)?>([\s\S]*)<\/w:body>/.exec(xml)?.[1] ?? "";
  const source = withoutChanges(body);
  // 先找出最外层表格的范围：逐个 <w:tbl>、</w:tbl> 走一遍，层数回到 0 的那一段是一张最外层的表格。
  const starts: number[] = [];
  const out: string[] = [];
  for (const tag of source.matchAll(/<w:tbl(?:\s[^>]*)?>|<\/w:tbl>/g)) {
    const at = tag.index;
    if (tag[0].startsWith("</")) {
      const start = starts.pop();
      if (start !== undefined && starts.length === 0) out.push(...rowShapes(source.slice(start, at + tag[0].length)));
    } else starts.push(at);
  }
  return out;
}

/** Word 文件正文里最外层表格的行形态。只把文件当字节读进来、解包、找标签。 */
export async function docxTableShapes(bytes: Buffer): Promise<string[]> {
  const zip = await JSZip.loadAsync(bytes);
  const document = zip.file("word/document.xml");
  return document ? tableShapesOfXml(await partText(document)) : [];
}

// ---------- Word：参照里的图片认不认得出来（协议 5.4 节“图片一致率”） ----------

/** 文件里写着会被 Word 转成图片的效果时，图片这一项不量的原因。 */
export const WORD_IMAGE_EFFECT = "文件里有带效果的文字、形状或图片，Word 导出 PDF 时会把它们转成图片，PDF 的图片清单里分不出哪些是文件里的图片";

/**
 * 一个部件（正文、页眉、页脚）里图片对象的个数。新旧两种写法都数：<a:blip> 指向图片文件的是新写法，<v:imagedata> 是旧写法。
 * 新旧写法并存时，旧写法的那份放在 <mc:Fallback> 里，是同一个图片的备份，不数。<asvg:svgBlip> 是同一张图的矢量版，也不数。
 */
export function pictureCountOfXml(xml: string): number {
  const source = xml.replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, "");
  return (source.match(/<a:blip\s[^>]*\br:(?:embed|link)=/g) ?? []).length + (source.match(/<v:imagedata\s/g) ?? []).length;
}

/** 文件里有没有会被 Word 转成图片的效果：文字的轮廓、阴影、映像、发光；形状或图片的效果清单里写了东西；三维；引用了主题的效果样式。 */
const hasWordEffect = (xml: string): boolean =>
  /<w14:(?:textOutline|shadow|reflection|glow)\b/.test(xml) || /<a:effectLst>\s*<a:/.test(xml) || /<a:(?:scene3d|sp3d)\b/.test(xml) || /<a:effectRef idx="[1-9]/.test(xml);

/**
 * Word 的图片参照能不能用（协议 5.4 节）。Word 导出 PDF 时会把带效果的文字、形状和图片也转成图片，PDF 的图片清单里分不出哪些是文件里的图片。
 * 所以出现下面任一情况时，图片这一项不量：文件里写着这类效果；或者 PDF 里参与比较的图片比文件里的图片对象还多。
 * document 是 word/document.xml；headerFooters 是各个页眉、页脚部件；pdfImages 是 Office 的 PDF 里参与比较的图片数；pages 是 PDF 的页数。
 * 页眉页脚里的图片每一页都出现一遍，所以按“个数 × 页数”算上限。
 * 返回不能用的原因；能用时返回 null。
 */
export function docxImageBlockReason(document: string, headerFooters: readonly string[], pdfImages: number, pages: number): string | null {
  if ([document, ...headerFooters].some(hasWordEffect)) return WORD_IMAGE_EFFECT;
  const body = pictureCountOfXml(document);
  const repeated = headerFooters.reduce((count, xml) => count + pictureCountOfXml(xml), 0);
  const expected = body + repeated * pages;
  if (pdfImages > expected) {
    return `Office 的 PDF 里有 ${pdfImages} 张图片参与比较，文件里的图片对象最多只有 ${expected} 个（正文 ${body} 个，页眉页脚 ${repeated} 个 × ${pages} 页），多出来的不是文件里的图片`;
  }
  return null;
}

/** 一份 Word 文件的图片参照能不能用。只把文件当字节读进来、解包、找标签。 */
export async function docxImageBlocker(bytes: Buffer, pdfImages: number, pages: number): Promise<string | null> {
  const zip = await JSZip.loadAsync(bytes);
  const document = zip.file("word/document.xml");
  const headerFooters: string[] = [];
  for (const name of Object.keys(zip.files).filter((candidate) => /^word\/(header|footer)\d*\.xml$/.test(candidate)).sort()) {
    const part = zip.file(name);
    if (part) headerFooters.push(await partText(part));
  }
  return docxImageBlockReason(document ? await partText(document) : "", headerFooters, pdfImages, pages);
}

/**
 * 一份 Word 文件的正文里有没有保存的自动分页位置（`w:lastRenderedPageBreak`）。Word 显示文档时，会把它排出来的每一页的开头记进文件里；
 * 别的软件存出来的文件多半没有。Vue Office 的 Word 组件靠它分页（协议 5.7 节）：一个都没有时，它把整份文档画成一页。
 * 只看正文（word/document.xml）。手动分页符、段前分页都不算。document 是 word/document.xml。
 */
export function savedPageBreaksOfXml(document: string): boolean {
  return /<w:lastRenderedPageBreak[\s/>]/.test(document);
}

/** 同上，直接读文件。只把文件当字节读进来、解包、找标签。 */
export async function docxHasSavedPageBreaks(bytes: Buffer): Promise<boolean> {
  const zip = await JSZip.loadAsync(bytes);
  const document = zip.file("word/document.xml");
  return document ? savedPageBreaksOfXml(await partText(document)) : false;
}

// ---------- PowerPoint 幻灯片上图片的位置（协议 5.5 节“图片一致率”的参照） ----------

/** 一个标签里某个写成数字的属性的值；没有这个属性，或者不是数时是 null。 */
const numberAttr = (tag: string, name: string): number | null => {
  const value = new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
  const number = value === undefined ? Number.NaN : Number(value);
  return Number.isFinite(number) ? number : null;
};

/** 文件里写位置用的单位是 EMU（914400 个是 1 英寸）。这里是一个长方形，没有换算过。 */
interface EmuBox { x1: number; y1: number; x2: number; y2: number }

/**
 * 一层组合（`<p:grpSp>`）的坐标换算。组合自己的位置、大小写在它所在那一层的坐标里（off、ext）；
 * 里面的元素用的是组合自己的坐标（chOff 是原点，chExt 是范围）。flipH、flipV 是绕组合的中心镜像。
 */
interface GroupTransform {
  offX: number; offY: number; extX: number; extY: number;
  chOffX: number; chOffY: number; chExtX: number; chExtY: number;
  flipH: boolean; flipV: boolean;
}

const groupTransformOf = (properties: string): GroupTransform => {
  const xfrm = /<a:xfrm(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/a:xfrm>)/.exec(properties);
  const inside = xfrm?.[1] ?? "";
  const tag = xfrm?.[0] ?? "";
  const off = /<a:off(?:\s[^>]*)?\/>/.exec(inside)?.[0] ?? "";
  const ext = /<a:ext(?:\s[^>]*)?\/>/.exec(inside)?.[0] ?? "";
  const chOff = /<a:chOff(?:\s[^>]*)?\/>/.exec(inside)?.[0] ?? "";
  const chExt = /<a:chExt(?:\s[^>]*)?\/>/.exec(inside)?.[0] ?? "";
  const at = (source: string, name: string): number => numberAttr(source, name) ?? 0;
  return {
    offX: at(off, "x"), offY: at(off, "y"), extX: at(ext, "cx"), extY: at(ext, "cy"),
    chOffX: at(chOff, "x"), chOffY: at(chOff, "y"), chExtX: at(chExt, "cx"), chExtY: at(chExt, "cy"),
    flipH: /\sflipH="(?:1|true)"/.test(tag), flipV: /\sflipV="(?:1|true)"/.test(tag),
  };
};

/** 把组合里面坐标中的长方形，换到组合所在的那一层。组合没写大小、或者里面坐标的范围是 0 时不缩放。 */
function outOfGroup(box: EmuBox, group: GroupTransform): EmuBox {
  const scaleX = group.extX && group.chExtX ? group.extX / group.chExtX : 1;
  const scaleY = group.extY && group.chExtY ? group.extY / group.chExtY : 1;
  let x1 = group.offX + (box.x1 - group.chOffX) * scaleX;
  let x2 = group.offX + (box.x2 - group.chOffX) * scaleX;
  let y1 = group.offY + (box.y1 - group.chOffY) * scaleY;
  let y2 = group.offY + (box.y2 - group.chOffY) * scaleY;
  if (group.flipH) { const center = group.offX + group.extX / 2; [x1, x2] = [2 * center - x2, 2 * center - x1]; }
  if (group.flipV) { const center = group.offY + group.extY / 2; [y1, y2] = [2 * center - y2, 2 * center - y1]; }
  return { x1, y1, x2, y2 };
}

/** 一个长方形绕中心转过 rot（单位是六万分之一度，顺时针）之后的外接长方形。rot 是 0 时原样返回。 */
function rotated(box: EmuBox, rot: number): EmuBox {
  if (!rot) return box;
  const centerX = (box.x1 + box.x2) / 2;
  const centerY = (box.y1 + box.y2) / 2;
  const cos = Math.cos(rot * Math.PI / 10800000);
  const sin = Math.sin(rot * Math.PI / 10800000);
  const xs: number[] = [];
  const ys: number[] = [];
  for (const [x, y] of [[box.x1, box.y1], [box.x2, box.y1], [box.x1, box.y2], [box.x2, box.y2]]) {
    xs.push(centerX + (x - centerX) * cos - (y - centerY) * sin);
    ys.push(centerY + (x - centerX) * sin + (y - centerY) * cos);
  }
  return { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
}

/** 一个图片元素（`<p:pic>`）在它所在那一层坐标里的长方形。没有位置、或者标成隐藏的，返回 null。 */
function pictureBox(picture: string): EmuBox | null {
  if (/<p:cNvPr[^>]*\shidden="(?:1|true)"/.test(picture)) return null;
  const properties = /<p:spPr(?:\s[^>]*)?>([\s\S]*?)<\/p:spPr>/.exec(picture)?.[1] ?? "";
  const xfrm = /<a:xfrm(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/a:xfrm>)/.exec(properties);
  if (!xfrm) return null;
  const off = /<a:off(?:\s[^>]*)?\/>/.exec(xfrm[1] ?? "")?.[0];
  const ext = /<a:ext(?:\s[^>]*)?\/>/.exec(xfrm[1] ?? "")?.[0];
  const x = off ? numberAttr(off, "x") : null;
  const y = off ? numberAttr(off, "y") : null;
  const width = ext ? numberAttr(ext, "cx") : null;
  const height = ext ? numberAttr(ext, "cy") : null;
  if (x === null || y === null || width === null || height === null) return null;
  // 旋转写在图片自己的 xfrm 上：先在所在那一层转好，再跟着组合换算出去。
  return rotated({ x1: x, y1: y, x2: x + width, y2: y + height }, numberAttr(xfrm[0], "rot") ?? 0);
}

/**
 * 一张幻灯片上图片对象（`<p:pic>`）的位置，单位是 EMU，按文件里出现的先后。
 * 只读幻灯片自己的形状树，所以版式、母版带的背景图和用图片填充的形状都不在里面（协议 5.5 节）。
 * 组合里的图片按组合的缩放、镜像换算到幻灯片上；组合自己带的旋转没有换算（见协议第 9 节）。
 */
export function pictureFramesOfSlide(slideXml: string): EmuBox[] {
  const tree = /<p:spTree(?:\s[^>]*)?>([\s\S]*?)<\/p:spTree>/.exec(slideXml)?.[1] ?? "";
  const groups: GroupTransform[] = [];
  const out: EmuBox[] = [];
  for (const tag of tree.matchAll(/<p:grpSp(?:\s[^>]*)?>|<\/p:grpSp>|<p:grpSpPr(?:\s[^>]*)?\/>|<p:grpSpPr(?:\s[^>]*)?>[\s\S]*?<\/p:grpSpPr>|<p:pic(?:\s[^>]*)?>[\s\S]*?<\/p:pic>/g)) {
    const text = tag[0];
    if (text.startsWith("</")) { groups.pop(); continue; }
    if (text.startsWith("<p:grpSpPr")) { if (groups.length) groups[groups.length - 1] = groupTransformOf(text); continue; }
    if (text.startsWith("<p:grpSp")) { groups.push(groupTransformOf("")); continue; }
    // 从最里面一层组合往外，一层一层换算。
    let box = pictureBox(text);
    if (box) {
      for (const group of [...groups].reverse()) box = outOfGroup(box, group);
      out.push(box);
    }
  }
  return out;
}

/** 一份 PowerPoint 文件里幻灯片的大小，和每张幻灯片对应的部件。 */
interface SlideList { width: number; height: number; parts: string[] }

/** 按文件里记的先后读出每张幻灯片的部件：`<p:sldIdLst>` 里的顺序，经关系文件找到各自的部件。隐藏的幻灯片（show="0"）不列。 */
async function slideListOf(zip: JSZip): Promise<SlideList> {
  const presentation = zip.file("ppt/presentation.xml");
  const rels = zip.file("ppt/_rels/presentation.xml.rels");
  if (!presentation || !rels) throw new Error("文件里没有 ppt/presentation.xml 或它的关系文件，读不出幻灯片的清单");
  const xml = await partText(presentation);
  const size = /<p:sldSz(?:\s[^>]*)?\/>/.exec(xml)?.[0] ?? "";
  const width = numberAttr(size, "cx");
  const height = numberAttr(size, "cy");
  if (width === null || height === null || width <= 0 || height <= 0) throw new Error("文件里没有写幻灯片的大小（<p:sldSz>）");
  const targets = new Map([...(await partText(rels)).matchAll(/<Relationship\b[^>]*>/g)]
    .map((tag) => [/\sId="([^"]*)"/.exec(tag[0])?.[1] ?? "", /\sTarget="([^"]*)"/.exec(tag[0])?.[1] ?? ""] as const));
  const ids = [...xml.matchAll(/<p:sldId\b[^>]*\/>/g)].map((tag) => /\sr:id="([^"]*)"/.exec(tag[0])?.[1] ?? "");
  if (!ids.length) throw new Error("文件里没有幻灯片的清单（<p:sldIdLst>）");
  const parts = ids.map((id) => {
    const target = targets.get(id);
    if (target === undefined || target === "") throw new Error(`演示文稿的关系文件里找不到幻灯片 ${id}`);
    // 目标写的是相对 ppt/ 的路径；有的文件写 /ppt/slides/…，有的写 ../slides/…。
    const part = target.replace(/^\/+|^(?:\.\.\/)+/, "");
    const name = part.startsWith("ppt/") ? part : `ppt/${part}`;
    if (!zip.file(name)) throw new Error(`文件里没有幻灯片部件 ${name}`);
    return name;
  });
  return { width, height, parts };
}

/**
 * 一份 PowerPoint 文件里每张图片在幻灯片上的位置（协议 5.5 节“图片一致率”的参照）。
 * 参照是文件里的图片对象，不是 Office 导出的 PDF 里的图片：PDF 里还会多出背景图、被转成图片的艺术字、被拆成几条的矢量图，
 * 这些预览里不会有，也不该要求预览有。位置除以幻灯片的宽、高。隐藏的幻灯片不列，Office 导出 PDF 时也不导出它们。
 * 返回不隐藏的幻灯片张数，调用方要拿它和 PDF 的页数核对。
 */
export async function pptxPictures(bytes: Buffer): Promise<{ slides: number; images: ImageRect[] }> {
  const zip = await JSZip.loadAsync(bytes);
  const { width, height, parts } = await slideListOf(zip);
  const images: ImageRect[] = [];
  let slides = 0;
  for (const part of parts) {
    const entry = zip.file(part);
    if (!entry) throw new Error(`文件里没有幻灯片部件 ${part}`);
    const xml = await partText(entry);
    if (/\sshow="0"/.test(/^\s*(?:<\?xml[^>]*\?>\s*)?<p:sld\b[^>]*>/.exec(xml)?.[0] ?? "")) continue;
    for (const box of pictureFramesOfSlide(xml)) {
      images.push({ page: slides, left: box.x1 / width, top: box.y1 / height, right: box.x2 / width, bottom: box.y2 / height });
    }
    slides++;
  }
  return { slides, images };
}
