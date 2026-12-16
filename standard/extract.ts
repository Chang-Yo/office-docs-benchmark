// 从渲染结果里读出词块和它们的位置（协议 5.3 节里“渲染一侧”），以及图片的位置、表格的行形态、网格里的格子。
// 位置是词块（或图片）的方框和中心点相对页面元素左上角的距离，再除以页面元素的宽、高，所以都在 0 到 1 之间，和 PDF 那一侧的算法对应。

import {
  CELL_AREA,
  normalizeToken,
  splitTokens,
  type CellInfo,
  type ContentRule,
  type HAlign,
  type ImageRect,
  type PageRect,
  type Token,
  type VAlign,
} from "../harness/shared.ts";

/**
 * 页面元素的位置和大小（CSS 像素），相对视口的左上角，也就是页面上此刻看起来的位置。
 * 页面滚动过的话，要文档里的位置就再加上 window.scrollX、scrollY。
 */
export function pageRects(container: HTMLElement, page: string): PageRect[] {
  return Array.from(container.querySelectorAll(page), (element) => {
    const rect = element.getBoundingClientRect();
    return { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
  });
}

function textNodes(root: Element): Text[] {
  const out: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement;
    if (
      el &&
      !el.closest("style,script,template") &&
      el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
    )
      out.push(node as Text);
  }
  return out;
}

/**
 * 读出渲染结果里的全部词块。
 * 限制：词块是在一个个文字节点里切的。一个英文单词如果被拆在两个相邻的元素里（比如半个词加粗），
 * 会变成两个词块，和参照里完整的那个词对不上。中文不受影响，因为每个汉字本来就单独算。
 */
export function extractTokens(container: HTMLElement, rule: ContentRule): Token[] {
  const out: Token[] = [];
  if (rule.text === null) return out;
  const scopes = Array.from(container.querySelectorAll(rule.text));
  if (rule.page === null) {
    // 没有页的库（Excel 的网格）：只读文字，位置没有意义。
    for (const scope of scopes)
      for (const node of textNodes(scope)) {
        for (const token of splitTokens(node.nodeValue ?? ""))
          out.push({
            text: normalizeToken(token.text),
            page: 0,
            x: 0,
            y: 0,
            left: 0,
            top: 0,
            right: 0,
            bottom: 0,
          });
      }
    return out;
  }
  const pageIndex = new Map<Element, number>();
  container.querySelectorAll(rule.page).forEach((page, index) => pageIndex.set(page, index));
  const rects = new Map<Element, DOMRect>();
  const range = document.createRange();
  for (const scope of scopes) {
    const page = scope.closest(rule.page);
    const index = page ? pageIndex.get(page) : undefined;
    if (!page || index === undefined) continue;
    let rect = rects.get(page);
    if (!rect) {
      rect = page.getBoundingClientRect();
      rects.set(page, rect);
    }
    if (rect.width <= 0 || rect.height <= 0) continue;
    for (const node of textNodes(scope)) {
      for (const token of splitTokens(node.nodeValue ?? "")) {
        range.setStart(node, token.start);
        range.setEnd(node, token.end);
        const boxes = range.getClientRects();
        if (!boxes.length) continue;
        let left = Infinity,
          top = Infinity,
          right = -Infinity,
          bottom = -Infinity;
        for (const box of boxes) {
          left = Math.min(left, box.left);
          top = Math.min(top, box.top);
          right = Math.max(right, box.right);
          bottom = Math.max(bottom, box.bottom);
        }
        if (right <= left && bottom <= top) continue;
        const box = {
          left: (left - rect.left) / rect.width,
          top: (top - rect.top) / rect.height,
          right: (right - rect.left) / rect.width,
          bottom: (bottom - rect.top) / rect.height,
        };
        out.push({
          text: normalizeToken(token.text),
          page: index,
          x: (box.left + box.right) / 2,
          y: (box.top + box.bottom) / 2,
          ...box,
        });
      }
    }
  }
  return out;
}

// ---------- 图片的位置（协议 5.4 节“图片一致率”） ----------

/** 元素此刻在页面上占的长方形（CSS 像素）。它没有显示出来时是 null。 */
function shownRect(element: Element): DOMRect | null {
  const style = getComputedStyle(element);
  if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return null;
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 ? rect : null;
}

/** 相对视口的长方形，换成相对页面元素、并且除以页面宽高的长方形。 */
const toPageRect = (rect: DOMRect, frame: DOMRect, page: number): ImageRect => ({
  page,
  left: (rect.left - frame.left) / frame.width,
  top: (rect.top - frame.top) / frame.height,
  right: (rect.right - frame.left) / frame.width,
  bottom: (rect.bottom - frame.top) / frame.height,
});

/**
 * 页面元素里图片的位置：显示着、并且已经解码出来的 img 元素，和内嵌矢量图（SVG）里的 image 元素。
 * 取外接长方形，除以页面元素的宽、高。用样式背景画的、画在画布上的图片读不到。
 */
export function extractImages(container: HTMLElement, rule: ContentRule): ImageRect[] {
  const out: ImageRect[] = [];
  if (rule.page === null) return out;
  container.querySelectorAll(rule.page).forEach((page, index) => {
    const frame = page.getBoundingClientRect();
    if (frame.width <= 0 || frame.height <= 0) return;
    for (const image of Array.from(page.querySelectorAll("img"))) {
      // 还没解码出来的图片不算：它没有像素可画。
      if (!image.complete || image.naturalWidth === 0) continue;
      const rect = shownRect(image);
      if (rect) out.push(toPageRect(rect, frame, index));
    }
    for (const image of Array.from(page.querySelectorAll("svg image"))) {
      if (!image.hasAttribute("href") && !image.hasAttributeNS("http://www.w3.org/1999/xlink", "href"))
        continue;
      const rect = shownRect(image);
      if (rect) out.push(toPageRect(rect, frame, index));
    }
  });
  return out;
}

// ---------- 表格的行形态（协议 5.4 节“表格结构一致率”） ----------

// HTML 的 rowspan="0" 覆盖本行组剩余的全部行。合并不延伸到下一个行组。
function spanHeight(row: HTMLTableRowElement, cell: HTMLTableCellElement) {
  if (cell.rowSpan === 1) return 1;
  const group = row.parentElement;
  if (!(group instanceof HTMLTableSectionElement || group instanceof HTMLTableElement)) return 1;
  const remaining = group.rows.length - row.sectionRowIndex;
  return Math.min(cell.rowSpan || remaining, remaining);
}

// 每列记第一个可以重新使用的行号。整行无独立格、行尾合并或隐藏行也推进这个行号。
function shapeOfRow(row: HTMLTableRowElement, index: number, until: number[]): string {
  let shape = "";
  let col = 0;
  for (const cell of Array.from(row.cells)) {
    while ((until[col] ?? 0) > index) {
      shape += "C";
      col++;
    }
    const rowSpan = spanHeight(row, cell);
    const colSpan = cell.colSpan || 1;
    shape += (rowSpan > 1 ? "R" : "S") + "-".repeat(colSpan - 1);
    for (let k = 0; k < colSpan; k++) until[col + k] = index + rowSpan;
    col += colSpan;
  }
  while ((until[col] ?? 0) > index) {
    shape += "C";
    col++;
  }
  return shape;
}

/** 最外层的 table 元素：上级里没有别的 table。 */
const outerTables = (root: Element): HTMLTableElement[] =>
  Array.from(root.querySelectorAll("table")).filter((table) => !table.parentElement?.closest("table"));

/** 页面元素里最外层表格的行形态，按出现的先后，不记表格之间的分界。用样式隐藏的行不写。 */
export function extractTableShapes(container: HTMLElement, rule: ContentRule): string[] {
  const roots: Element[] =
    rule.page === null ? [container] : Array.from(container.querySelectorAll(rule.page));
  const out: string[] = [];
  for (const root of roots) {
    for (const table of outerTables(root)) {
      const until: number[] = [];
      for (const [index, row] of Array.from(table.rows).entries()) {
        if (getComputedStyle(row).display === "none") continue;
        const shape = shapeOfRow(row, index, until);
        if (shape) out.push(shape);
      }
    }
  }
  return out;
}

// ---------- 网格里的格子（协议 5.6 节） ----------

/** 列标（A、B、…、AA）换成从 0 数起的列号。 */
export function columnIndex(letters: string): number {
  let index = 0;
  for (const letter of letters.toUpperCase()) index = index * 26 + (letter.charCodeAt(0) - 64);
  return index - 1;
}

const H_ALIGN: Record<string, HAlign> = {
  left: "left",
  start: "left",
  right: "right",
  end: "right",
  center: "center",
  justify: "justify",
};
/** 浏览器算出来的垂直对齐：靠上、居中各是一种，其余（baseline、bottom 这些）当作靠下。 */
const V_ALIGN: Record<string, VAlign> = { top: "top", middle: "center" };

/** 一个格子显示的文字：文字内容，去掉首尾空白。`<br>` 元素算一个换行符，和 Excel 报数、LibreOffice 网页表格的读法一致。 */
const shownText = (cell: HTMLTableCellElement): string => {
  if (!cell.querySelector("br")) return (cell.textContent ?? "").trim();
  const copy = cell.cloneNode(true) as HTMLElement;
  for (const br of Array.from(copy.querySelectorAll("br"))) br.replaceWith("\n");
  return (copy.textContent ?? "").trim();
};

/**
 * 网格里的格子。位置按网格自带的行号和列标算；网格不带行号、列标时，从第 1 行、A 列起数。
 * 行号列（.rowhead）不算格子。一片合并区域盖住的行、列，只列网格里实际有的（隐藏的行、列网格里没有），并且只在比较区域之内。
 */
export function extractCells(container: HTMLElement, rule: ContentRule): CellInfo[] {
  const out: CellInfo[] = [];
  if (rule.grid === undefined) return out;
  for (const grid of container.querySelectorAll(rule.grid)) {
    if (!(grid instanceof HTMLTableElement)) continue;
    const headings = Array.from(grid.tHead?.rows[0]?.cells ?? []).map(
      (cell) => cell.textContent?.trim() ?? "",
    );
    // 第一张工作表的网格，左上角那一格是空的，不是列标。
    const columns = headings.length > 0 && headings[0] === "" ? headings.slice(1) : headings;
    const rows = Array.from(grid.tBodies).flatMap((body) => Array.from(body.rows));
    // 每一行的行号，从 0 数起。有行号列时按行号，没有时按出现的先后。
    const rowNumbers = rows.map((row, index) => {
      const head = row.cells[0];
      const value = head?.classList.contains("rowhead") ? Number.parseInt(head.textContent ?? "", 10) : NaN;
      return Number.isInteger(value) ? value - 1 : index;
    });
    // 网格第 at 列的列号：有列标按列标，没有按先后。
    const columnOf = (at: number): number =>
      at < columns.length && /^[a-z]+$/i.test(columns[at] ?? "") ? columnIndex(columns[at] as string) : at;
    const until: number[] = [];
    rows.forEach((row, index) => {
      const hasHead = row.cells[0]?.classList.contains("rowhead") ?? false;
      let col = 0;
      for (const cell of Array.from(row.cells).slice(hasHead ? 1 : 0)) {
        while ((until[col] ?? 0) > index) col++;
        const rowSpan = spanHeight(row, cell);
        const colSpan = cell.colSpan || 1;
        const rowNo = rowNumbers[index];
        const colNo = columnOf(col);
        if (colNo < CELL_AREA.cols && rowNo < CELL_AREA.rows) {
          const style = getComputedStyle(cell);
          out.push({
            row: rowNo,
            col: colNo,
            text: shownText(cell),
            merge:
              rowSpan > 1 || colSpan > 1
                ? {
                    rows: rowNumbers.slice(index, index + rowSpan).filter((value) => value < CELL_AREA.rows),
                    cols: Array.from({ length: colSpan }, (_, k) => columnOf(col + k)).filter(
                      (value) => value < CELL_AREA.cols,
                    ),
                  }
                : null,
            hAlign: H_ALIGN[style.textAlign] ?? null,
            vAlign: V_ALIGN[style.verticalAlign] ?? "bottom",
            wrap: style.whiteSpace !== "nowrap" && style.whiteSpace !== "pre",
          });
        }
        for (let k = 0; k < colSpan; k++) until[col + k] = index + rowSpan;
        col += colSpan;
      }
    });
  }
  return out;
}
