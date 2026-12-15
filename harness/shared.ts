// Node 端和浏览器端共用的常量与纯函数。
// 约束：这个文件不引用 Node 内置模块，也不用 document、window 这些只在浏览器里才有的东西。
// 原因：server.ts 会把它去掉类型后原样发给浏览器，Node 端的脚本和自检又直接 import 它。
// 词块切分和还原度的算法放在这里，是为了让“页面里的文字”和“PDF 里的文字”用同一套规则。

export type Format = "docx" | "pptx" | "xlsx";
export type LibraryId = "office-lite" | "docx-preview" | "vue-office" | "pptxjs";
export type Lang = "zh" | "en";
/** 文件大小的四档，界线见协议 2.2 节。 */
export type Band = "small" | "mid-small" | "mid-large" | "large";
export const BANDS: readonly Band[] = ["small", "mid-small", "mid-large", "large"];

export const FORMATS: readonly Format[] = ["docx", "pptx", "xlsx"];
/** 每种格式参加评测的库。这里的顺序只是书写顺序；谁先跑由 speed.ts 按文件轮流决定。 */
export const LIBRARIES: Record<Format, readonly LibraryId[]> = {
  docx: ["office-lite", "docx-preview", "vue-office"],
  pptx: ["office-lite", "vue-office", "pptxjs"],
  xlsx: ["office-lite", "vue-office"],
};
export const LIBRARY_NAMES: Record<LibraryId, string> = {
  "office-lite": "Office Lite",
  "docx-preview": "docx-preview",
  "vue-office": "Vue Office",
  pptxjs: "PPTXjs",
};
export const isFormat = (value: unknown): value is Format => (FORMATS as readonly unknown[]).includes(value);
export const isLibrary = (value: unknown): value is LibraryId =>
  value === "office-lite" || value === "docx-preview" || value === "vue-office" || value === "pptxjs";

/**
 * 每个对手库加载成功后，页面上一定有的全局变量（适配器调用时用到的那些）。
 * 页面一打开就核对它们（browser/main.ts）：缺了说明发布文件没加载成功，渲染永远不会完成，要等到超时才知道。
 * Vue Office 的组件名跟着包名走，不跟着格式名走：Excel 那一个叫 vue-office-excel。Office Lite 的引擎由页面脚本自己引入，不在这里查。
 */
const VUE_OFFICE_COMPONENT: Record<Format, string> = { docx: "vue-office-docx", pptx: "vue-office-pptx", xlsx: "vue-office-excel" };
export function libraryGlobals(library: LibraryId, format: Format): string[] {
  if (library === "office-lite") return [];
  if (library === "docx-preview") return ["docx"];
  if (library === "pptxjs") return ["PPTXjs"];
  return ["Vue", VUE_OFFICE_COMPONENT[format]];
}
/** 对手库该有的全局变量缺了哪个。缺了就返回页面要报告的原因，齐全返回 null。 */
export function missingLibraryGlobal(library: LibraryId, format: Format, globals: Record<string, unknown>): string | null {
  const missing = libraryGlobals(library, format).filter((name) => globals[name] === undefined);
  return missing.length === 0 ? null : `${library} 的发布文件没有加载成功：window.${missing.join("、window.")} 不存在`;
}

/**
 * 浏览器自己发出的提示。它把它们当作 error 事件发给页面，但只有一句文字，没有 Error 对象，也不是哪个库抛出来的。
 * 第 6 节的“崩溃”指出现了库没有接住的异常，这些提示不算。
 */
export const BROWSER_NOTICES: readonly string[] = ["ResizeObserver loop completed with undelivered notifications."];
/** window 上的一个 error 事件算不算“库没有接住的异常”：带着 Error 对象的算；只有文字的，除了浏览器自己的提示以外也算。 */
export function isUncaughtError(message: string, hasError: boolean): boolean {
  return hasError || !BROWSER_NOTICES.includes(message);
}
/** 自检用：浏览器发了几条自己的提示，其中几条被记成没接住的异常；故意抛出的异常记了几条（browser/main.ts 的 noticeProbe）。 */
export interface NoticeProbe { notices: number; counted: number; thrown: number }

/** 容器宽度（CSS 像素），所有库相同。 */
export const CONTAINER_WIDTH = 1280;
/** 视口高度（CSS 像素）。 */
export const VIEWPORT_HEIGHT = 2000;

export const SPEED = { freshTrials: 5, warmTrials: 11, timeoutMs: 60_000 } as const;
/** 稳定性和异常文件测试里，每份文件的限时。 */
export const STABILITY_TIMEOUT_MS = 20_000;
/** 稳定性测试里，对手库在每种格式的本机文件中跑多少份（协议 2.3 节：各 200 份，共 600 份）。 */
export const PEER_STABILITY_FILES = 200;
/** 还原度的参照图和渲染截图都按这个分辨率出图（每英寸像素数）。 */
export const RASTER_DPI = 96;
/** 版面一致率允许的位置偏差：横向上不超过页宽的这个比例，纵向上不超过页高的这个比例。 */
export const LAYOUT_TOLERANCE = 0.01;
/** 认页眉页脚的行时，在参照（Office 的 PDF）每一页的顶部、底部这么大范围里找（协议 5.4 节）。 */
export const HEADER_FOOTER_CANDIDATE = 0.25;
/**
 * 预览里，顶部的行要在同一页顶部这么大范围里找到，底部的行同理。
 * 比 Word 实际画的位置宽：预览把页眉画得稍高、稍低不算错，画到页面中间才算错。
 */
export const HEADER_FOOTER_RENDERED = 0.30;
/** 像素比较里，一个颜色通道相差多少才算“不同”（满分 255）。 */
export const PIXEL_THRESHOLD = 40;
/** 图片的宽或高不到页面的这个比例，不参与比较（协议 5.4 节“图片一致率”）。 */
export const IMAGE_MIN_SIZE = 0.01;
/** 两张图片的重叠率不低于这个数，才能配成一对（协议 5.4 节）。 */
export const IMAGE_OVERLAP = 0.5;
/** 预览的幻灯片宽高比和参照相差不超过这个比例，算没有变形（协议 5.5 节）。 */
export const ASPECT_TOLERANCE = 0.02;
/** Excel 的比较区域：第一张可见工作表的前 200 行、前 50 列（协议 5.6 节）。 */
export const CELL_AREA = { rows: 200, cols: 50 } as const;

// ---------- 找“内容”的规则（协议 4.3、5.7 节） ----------

export interface ContentRule {
  /** 页面元素的选择器。null 表示这个库没有“页”这种结构（Excel 的网格视图）。 */
  page: string | null;
  /** 从哪些元素里读文字。null 表示读不到文字（Vue Office 的 Excel 组件把文字画在画布上）。 */
  text: string | null;
  /** 只在这些元素里面，图片、画布、矢量图才算“内容”。这样界面上的按钮和图标不会被算进来。 */
  media: string;
  /** 表格网格（Excel 的视图）的选择器。协议 5.6 节从网格的表体里读格子。 */
  grid?: string;
}

export const CONTENT_RULES: Record<Format, Partial<Record<LibraryId, ContentRule>>> = {
  docx: {
    "office-lite": { page: ".dl-page", text: ".dl-page", media: ".dl-page" },
    "docx-preview": { page: "section.docx", text: "section.docx", media: "section.docx" },
    "vue-office": { page: "section.docx", text: "section.docx", media: "section.docx" },
  },
  pptx: {
    "office-lite": { page: ".pl-slide", text: ".pl-slide", media: ".pl-slide" },
    "vue-office": { page: ".pptx-preview-slide-wrapper", text: ".pptx-preview-slide-wrapper", media: ".pptx-preview-slide-wrapper" },
    pptxjs: { page: ".pptxjs-slide-wrap", text: ".pptxjs-slide-wrap", media: ".pptxjs-slide-wrap" },
  },
  xlsx: {
    "office-lite": { page: null, text: ".xl-grid td:not(.rowhead)", media: ".xl-grid", grid: ".xl-grid" },
    // 画布自己带着类名 x-spreadsheet-table。按类名选（前面有点）；按标签名选一个都选不到，库画了内容也会被判成“空结果”（第 10 节第 33 条）。
    "vue-office": { page: null, text: null, media: ".x-spreadsheet-table" },
  },
};

export const contentRule = (format: Format, library: LibraryId): ContentRule => {
  const rule = CONTENT_RULES[format][library];
  if (!rule) throw new Error(`${library} 不参加 ${format} 的评测`);
  return rule;
};

// ---------- 指标，以及每个库量哪些（协议 5.4 到 5.7 节） ----------

/** 还原度的指标。前八项是 Word 的，接着两项是 PowerPoint 的，最后三项是 Excel 的。 */
export type Indicator =
  | "text" | "samePage" | "lineBreak" | "layout" | "headerFooter" | "images" | "tables" | "pages"
  | "aspect" | "pixel"
  | "cellText" | "merges" | "alignment";

/** 每种格式量哪些指标。顺序和协议里三张表的顺序一样，也是报告里的顺序。 */
export const INDICATORS: Record<Format, readonly Indicator[]> = {
  docx: ["text", "samePage", "lineBreak", "layout", "headerFooter", "images", "tables", "pages"],
  pptx: ["text", "layout", "images", "aspect", "pages", "pixel"],
  xlsx: ["cellText", "merges", "alignment"],
};
export const INDICATOR_NAMES: Record<Indicator, string> = {
  text: "文字完整率", samePage: "同页率", lineBreak: "断行一致率", layout: "版面一致率", headerFooter: "页眉页脚一致率",
  images: "图片一致率", tables: "表格结构一致率", pages: "页数一致率", aspect: "宽高比一致率", pixel: "画面差异",
  cellText: "单元格文字一致率", merges: "合并单元格一致率", alignment: "对齐一致率",
};
/** PowerPoint 上“页数一致率”叫“张数一致率”。 */
export const indicatorName = (format: Format, indicator: Indicator): string =>
  format === "pptx" && indicator === "pages" ? "张数一致率" : INDICATOR_NAMES[indicator];
/** 每个指标回答什么问题：协议 5.4 到 5.6 节各表里“一句话”那一栏。报告里写在指标名字旁边（5.9 节）。 */
const INDICATOR_QUESTIONS: Record<Indicator, string | Record<"docx" | "pptx", string>> = {
  text: "Office 打印出来的词块，有多少出现在预览里",
  samePage: "这些词块有多少在预览的同一页上，不管在页面的什么位置",
  lineBreak: "这些词块有多少和同样的词块排在同一行",
  layout: { docx: "这些词块有多少在同一页，并且位置偏差不超过页面宽、高的 1%", pptx: "这些词块有多少在同一张幻灯片上，位置偏差不超过页面宽、高的 1%" },
  headerFooter: "文件里写成页眉页脚的那几行字，有没有出现在每一页该在的位置上，页码对不对",
  images: { docx: "Office 打印出来的图片，有多少出现在预览的同一页、位置对得上", pptx: "幻灯片上的图片，有多少出现在预览的同一张幻灯片上、位置对得上" },
  tables: "文件里表格的每一行，预览里有多少行的格子划分和合并关系一样",
  pages: { docx: "预览的页数和 Office 相同", pptx: "张数和 Office 相同" },
  aspect: "预览的幻灯片没有被拉伸变形的有多少张",
  pixel: "整张幻灯片的画面和 Office 差多大比例。越小越好",
  cellText: "Excel 显示了文字的格子，预览在同一个位置显示出完全相同的文字的有多少",
  merges: "Excel 里合并的区域，预览合并成同一片的有多少",
  alignment: "Excel 显示了文字的格子，预览的水平对齐、垂直对齐、自动换行三样都一样的有多少",
};
export const indicatorQuestion = (format: Format, indicator: Indicator): string => {
  const question = INDICATOR_QUESTIONS[indicator];
  return typeof question === "string" ? question : question[format === "pptx" ? "pptx" : "docx"];
};

/**
 * 一项指标对一个库是量、不适用，还是无法测量（协议 5.7 节的三张表）。表里没写的都是“量”。
 * “不适用”是这个库的设计里没有这项指标对应的东西；“无法测量”是东西显示在页面上，但读不出来。
 */
export type Applicability = "measured" | "not-applicable" | "cannot-measure";
/** 要求“在同一页”的五项：同页率、版面一致率、页眉页脚一致率、图片一致率、页数一致率。库不分页时，这五项对它不适用（docx-preview 一直如此；Vue Office 按文件定，见 5.7 节）。 */
export const ON_SAME_PAGE: readonly Indicator[] = ["samePage", "layout", "headerFooter", "images", "pages"];
/** 一种格式下，各个库在各项上的记法。里层的键用 string：每种格式有自己的对手，不能要求三种格式写全同一套库名。
 *  类型先起名再用：类型写法里连续的 `>>>` 紧跟 `=`，Node 去类型标注时会认错。 */
type AppliesTable = Record<Format, Record<string, Readonly<Partial<Record<Indicator, Applicability>>>>>;
export const APPLIES: AppliesTable = {
  docx: {
    "office-lite": {},
    "docx-preview": Object.fromEntries(ON_SAME_PAGE.map((indicator) => [indicator, "not-applicable"])),
    "vue-office": {},
  },
  pptx: { "office-lite": {}, "vue-office": {}, pptxjs: {} },
  // Vue Office 的 Excel 组件把单元格画在画布上，页面里读不到文字、合并和对齐。
  xlsx: { "office-lite": {}, "vue-office": { cellText: "cannot-measure", merges: "cannot-measure", alignment: "cannot-measure" } },
};
export const applicabilityOf = (format: Format, library: LibraryId, indicator: Indicator): Applicability =>
  APPLIES[format][library][indicator] ?? "measured";

// ---------- 结果里有没有内容 ----------

export interface ContentSignals {
  /** 按上面规则读到的文字字符数（不含空白）。 */
  textChars: number;
  /** 显示出来的图片数（加载成功且占面积）。 */
  images: number;
  /** 有内容的画布数：深色像素不少于 40 个。 */
  canvases: number;
  /** 显示出来的矢量图数（占面积且里面有图形或文字）。 */
  vectors: number;
}
/** 协议 4.3 节：文字、图片、画布、矢量图一样都没有，就是空结果。 */
export const isBlank = (signals: ContentSignals): boolean =>
  signals.textChars === 0 && signals.images === 0 && signals.canvases === 0 && signals.vectors === 0;

// ---------- 一次渲染的结果（浏览器端填好，原样发回 Node 端） ----------

export interface RenderStats {
  /** 按规则读到的文字字符数（不含空白）。 */
  textChars: number;
  /** 容器里的元素个数。 */
  domNodes: number;
  /** 页面元素个数；没有“页”这种结构的库是 0。 */
  pageEls: number;
  /** 容器里的图片总数，以及其中解码失败的个数。 */
  images: number;
  imageFailed: number;
  /** 容器的高度（CSS 像素）。 */
  height: number;
}

export interface Trial {
  /** 库报告渲染完成。 */
  completed: boolean;
  /** 到了限时还没有完成，也没有报错。 */
  timedOut: boolean;
  /** 返回时间：从调用库开始，到库报告完成为止的毫秒数。库报错或是超时的话是 null。 */
  returnedMs: number | null;
  /** 就绪时间：返回时间，再加上排版、字体、图片、两帧的毫秒数。 */
  readyMs: number | null;
  /** 库报告的错误信息；没有错误是 null。 */
  error: string | null;
  /** 库报告失败用了多少毫秒。只供解读，不参与比较。 */
  failedMs: number | null;
  /** 这次渲染期间冒到 window 上、库没有接住的异常个数。 */
  uncaught: number;
  stats: RenderStats;
  /** 协议 4.3 节的空结果：没有文字，也没有显示出来的图片、画布、矢量图。 */
  blank: boolean;
}

export interface PageInfo {
  format: Format;
  library: LibraryId;
  /** 页面是不是“可见”的。浏览器会给看不见的页面限速，所以计时前要确认（协议 4.3 节）。 */
  visibility: string;
  viewport: [number, number];
  devicePixelRatio: number;
  userAgent: string;
}

export interface PageRect { x: number; y: number; width: number; height: number }

// ---------- 异常文件测试里，除了“结构上的危险内容”还看两件事 ----------

/** 异常文件 H13 引用的本机文件里有一行这样的文字。页面上如果出现了它，说明库把本机文件读出来显示了。 */
export const ENTITY_MARKER = "16-bit app support";
/** 异常文件里带的脚本被执行时，会在页面上留下这个全局变量（值加 1）。 */
export const MARKER_NAME = "__officeLiteBenchMarker";

export interface DangerReport extends DangerFound {
  /** 异常文件里带的脚本真的被执行了。 */
  markerExecuted: boolean;
  /** 外部实体的内容真的被读出来并显示在页面上。 */
  entityExpanded: boolean;
}

// ---------- 统计 ----------

const sorted = (values: readonly number[]): number[] => [...values].sort((a, b) => a - b);

/** 中位数：排序后取正中间那个；偶数个时取中间两个的平均。空数组返回 null。 */
export function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  const list = sorted(values);
  const mid = list.length >> 1;
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
}

/** 百分位，线性插值（和 numpy、Excel 的 PERCENTILE.INC 是同一种算法）。参数必须已经从小到大排好。 */
export function percentile(ascending: readonly number[], q: number): number {
  const at = (ascending.length - 1) * q;
  const low = Math.floor(at);
  const high = Math.ceil(at);
  return ascending[low] + (ascending[high] - ascending[low]) * (at - low);
}

/** 四分位距：第 75 百分位减第 25 百分位。它衡量一组数中间一半的跨度。 */
export function iqr(values: readonly number[]): number | null {
  if (!values.length) return null;
  const list = sorted(values);
  return percentile(list, 0.75) - percentile(list, 0.25);
}

/** 抖动：四分位距除以中位数。协议 4.5 节里，它超过 10% 就算“抖动过大”。 */
export function jitter(values: readonly number[]): number | null {
  const middle = median(values);
  if (middle === null || middle <= 0) return null;
  const spread = iqr(values) ?? 0;
  return spread / middle;
}

export type Verdict = "faster" | "tie" | "slower" | "incomplete";
export interface Comparison {
  /** 协议 4.4 节的结论：差距同时超过两道线才分快慢，否则是平局。任何一方没有数据，或者一半或更多的渲染没成功，就是未完成。 */
  verdict: Verdict;
  /** 不设平局的数法：只看两个中位数谁小。任何一方没法比仍是未完成。 */
  strict: Verdict;
  ownMedian: number | null;
  peerMedian: number | null;
  /** 两个中位数相差多少毫秒。 */
  gap: number | null;
  /** 第一道线：较快一方中位数的 10%，和 16 毫秒，取较大的那个。 */
  userLine: number | null;
  /** 第二道线：两边四分位距里较大的那个。 */
  jitterLine: number | null;
}

/** 一边的耗时：成功的几次各用了多少毫秒，没成功的有几次。 */
export interface Times { ok: readonly number[]; failed: number }

/**
 * 协议 4.4 节的“典型耗时”：没成功的一次渲染算作无穷慢，和成功的几次一起从小到大排，取中位数。
 * 一次都没有返回 null。一半或更多没成功时，正中间落在没成功的那几次上，返回无穷大。
 */
export function typicalTime(times: Times): number | null {
  if (!times.ok.length && !times.failed) return null;
  return median([...times.ok, ...Array<number>(times.failed).fill(Infinity)]);
}

/** 比较两组耗时（毫秒）。own 是 Office Lite，peer 是对手。两组里只有成功的几次；没成功的次数由 ownFailed、peerFailed 给出。 */
export function compareTimes(own: readonly number[], peer: readonly number[], ownFailed = 0, peerFailed = 0): Comparison {
  const ownTypical = typicalTime({ ok: own, failed: ownFailed });
  const peerTypical = typicalTime({ ok: peer, failed: peerFailed });
  // 一方是无穷大（一半或更多没成功）就没法比。汇总文件是 JSON，存不了无穷大，记成 null。
  if (ownTypical === null || peerTypical === null || !Number.isFinite(ownTypical) || !Number.isFinite(peerTypical)) {
    const shown = (value: number | null): number | null => (value !== null && Number.isFinite(value) ? value : null);
    return { verdict: "incomplete", strict: "incomplete", ownMedian: shown(ownTypical), peerMedian: shown(peerTypical), gap: null, userLine: null, jitterLine: null };
  }
  const ownMedian = ownTypical, peerMedian = peerTypical;
  const strict: Verdict = ownMedian < peerMedian ? "faster" : ownMedian > peerMedian ? "slower" : "tie";
  const gap = Math.abs(ownMedian - peerMedian);
  const userLine = Math.max(0.10 * Math.min(ownMedian, peerMedian), 16);
  // 第二道线只用成功的几次算。没成功的几次是无穷大，算进四分位距的话这条线也成了无穷大，谁都分不出快慢。
  const jitterLine = Math.max(iqr(own) ?? 0, iqr(peer) ?? 0);
  const decided = gap > userLine && gap > jitterLine;
  return { verdict: decided ? strict : "tie", strict, ownMedian, peerMedian, gap, userLine, jitterLine };
}

/** 一组耗时按大小排序后，第 10 和第 90 百分位之间的倍数（第 90 ÷ 第 10）。 */
export function spreadRatio(values: readonly number[]): number | null {
  const low = percentile(sorted(values), 0.10);
  const high = percentile(sorted(values), 0.90);
  return low > 0 ? high / low : null;
}

// ---------- 词块 ----------

export interface TextToken { text: string; start: number; end: number }

const WORD = /[\p{L}\p{N}]+/gu;
const SINGLE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

/**
 * 把一段文字切成词块：连续的字母或数字算一个，汉字、日文假名、韩文每个字单独算一个。
 * 标点、空格、符号都不算词块，只起分隔作用。start、end 是词块在这段文字里的起止位置。
 */
export function splitTokens(text: string): TextToken[] {
  const out: TextToken[] = [];
  for (const match of text.matchAll(WORD)) {
    const word = match[0];
    const base = match.index;
    if (base === undefined) continue;
    let runStart = -1;
    let i = 0;
    while (i < word.length) {
      const code = word.codePointAt(i);
      if (code === undefined) break;
      const ch = String.fromCodePoint(code);
      if (SINGLE.test(ch)) {
        if (runStart >= 0) {
          out.push({ text: word.slice(runStart, i), start: base + runStart, end: base + i });
          runStart = -1;
        }
        out.push({ text: ch, start: base + i, end: base + i + ch.length });
      } else if (runStart < 0) {
        runStart = i;
      }
      i += ch.length;
    }
    if (runStart >= 0) out.push({ text: word.slice(runStart), start: base + runStart, end: base + word.length });
  }
  return out;
}

/** 兼容写法归一（连字 ﬁ 变成 fi、全角字母变成半角），英文字母变小写。 */
export const normalizeToken = (text: string): string => text.normalize("NFKC").toLowerCase();

/**
 * 一个带位置的词块。x、y 是词块的中心点；left、top、right、bottom 是词块方框的四条边。
 * 都除以所在页的宽、高，所以都在 0 到 1 之间。参照一侧来自 PDF，渲染一侧来自浏览器，两边用同一种表示。
 */
export interface Token {
  text: string;
  page: number;
  x: number;
  y: number;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** pdf_chars.py 的输出：每页的尺寸（PDF 点）和每行文字里每个字符的方框。 */
export interface PdfChars {
  pages: Array<{ width: number; height: number; lines: Array<Array<[string, number, number, number, number]>> }>;
}

/** 从 PDF 的字符数据得到词块。方框的坐标原点在左上角，和浏览器一致。 */
export function tokensFromPdf(pdf: PdfChars): Token[] {
  const out: Token[] = [];
  pdf.pages.forEach((page, index) => {
    if (!(page.width > 0) || !(page.height > 0)) return;
    for (const chars of page.lines) {
      if (!chars.length) continue;
      // 每个字符在整行文字里的起始位置。有的字符在字符串里占两个位置。
      const offsets: number[] = [];
      let offset = 0;
      for (const c of chars) { offsets.push(offset); offset += c[0].length; }
      const text = chars.map((c) => c[0]).join("");
      let k = 0;
      for (const token of splitTokens(text)) {
        while (k < chars.length && offsets[k] < token.start) k++;
        const from = k;
        let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
        while (k < chars.length && offsets[k] < token.end) {
          const c = chars[k];
          left = Math.min(left, c[1]); top = Math.min(top, c[2]); right = Math.max(right, c[3]); bottom = Math.max(bottom, c[4]);
          k++;
        }
        if (k === from) continue;
        const box = { left: left / page.width, top: top / page.height, right: right / page.width, bottom: bottom / page.height };
        out.push({ text: normalizeToken(token.text), page: index, x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2, ...box });
      }
    }
  });
  return out;
}

/** pdf_images.py 的输出：每页的尺寸（PDF 点）和每张图片的方框。 */
export interface PdfImages {
  pages: Array<{ width: number; height: number; images: Array<[number, number, number, number]> }>;
}

/** 从 PDF 的图片数据得到图片的位置。方框的坐标原点在左上角，和浏览器一致。 */
export function imagesFromPdf(pdf: PdfImages): ImageRect[] {
  const out: ImageRect[] = [];
  pdf.pages.forEach((page, index) => {
    if (!(page.width > 0) || !(page.height > 0)) return;
    for (const [left, top, right, bottom] of page.images) {
      out.push({ page: index, left: left / page.width, top: top / page.height, right: right / page.width, bottom: bottom / page.height });
    }
  });
  return out;
}

/**
 * 一行文字。text 是这一行各个词块的文本按从左到右依次连起来，中间用一个空格隔开；tokens 是这一行的词块数。
 * 词块里不会有空格，所以空格能分清两个词块。不加空格的话，“1 2”和“12”两种行会被当成同一种（实现时的自检发现了这一点）。
 */
export interface TextLine { text: string; tokens: number }

/** 把词块按页分开。 */
const byPage = (tokens: readonly Token[]): Map<number, Token[]> => {
  const map = new Map<number, Token[]>();
  for (const token of tokens) {
    const list = map.get(token.page);
    if (list) list.push(token); else map.set(token.page, [token]);
  }
  return map;
};

/** 一行词块的文本：按从左到右，中间用一个空格隔开。 */
const textOfRow = (row: readonly Token[]): string => row.map((token) => token.text).join(" ");
/** 一行词块中心点的平均高度（占页高的比例）。 */
const yOfRow = (row: readonly Token[]): number => row.reduce((sum, token) => sum + token.y, 0) / row.length;

/**
 * 把一页里的词块按位置归成“行”，每一行里的词块按从左到右排好（协议 5.4 节“断行一致率”的第 1 步）。
 * 词块按中心点从上到下处理。一个词块和当前这一行第一个词块的中心点，上下相差不超过两者高度较大者的一半，就归入这一行；否则另起一行。
 */
export function rowsOf(tokens: readonly Token[]): Token[][] {
  const rows: Token[][] = [];
  for (const token of [...tokens].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const current = rows[rows.length - 1];
    const anchor = current?.[0];
    if (anchor && Math.abs(token.y - anchor.y) <= Math.max(token.bottom - token.top, anchor.bottom - anchor.top) / 2) current.push(token);
    else rows.push([token]);
  }
  return rows.map((row) => [...row].sort((a, b) => a.x - b.x));
}

/** 全部页面上归好的行（协议 5.4 节“断行一致率”的第 2 步）。逐页进行，所以不同页上同样高的词块不会被归成一行。 */
export function groupLines(tokens: readonly Token[]): TextLine[] {
  const lines: TextLine[] = [];
  for (const pageTokens of byPage(tokens).values()) {
    for (const row of rowsOf(pageTokens)) lines.push({ text: textOfRow(row), tokens: row.length });
  }
  return lines;
}

const numericText = /^\p{N}+$/u;
/**
 * 一行词块的“样子”：数字一律记成 #，其余照写，中间用空格隔开。
 * 页码每页不同，文件里存的只是其中一个值，所以比较页眉页脚的内容时数字只能当作相同。
 */
export const shapeOfTokens = (texts: readonly string[]): string => texts.map((text) => (numericText.test(text) ? "#" : text)).join(" ");

/** 参照（Office 的 PDF）里的一行页眉页脚。top 为 true 是页眉（在页面顶部），false 是页脚。 */
export interface HeaderFooterLine { page: number; top: boolean; text: string; tokens: number }

/**
 * 参照（Office 的 PDF）每一页上的页眉页脚行（协议 5.4 节“页眉页脚一致率”）。
 * 哪些字是页眉页脚，按文件认：在页面顶部、底部 HEADER_FOOTER_CANDIDATE 以内的行里，样子和文件里某个页眉页脚段落中连续的一段相同的，是页眉页脚行。
 * 只有一个词块的行，样子必须正好是一个完整的段落。这样“7”这样的正文数字不会被当成只有一个页码的页脚，除非页脚本来就只有一个数字。
 */
export function headerFooterLinesOf(reference: readonly Token[], shapes: readonly string[]): HeaderFooterLine[] {
  const paragraphs = shapes.map((shape) => ` ${shape} `);
  const out: HeaderFooterLine[] = [];
  for (const [page, pageTokens] of byPage(reference)) {
    for (const row of rowsOf(pageTokens)) {
      const y = yOfRow(row);
      if (y >= HEADER_FOOTER_CANDIDATE && y <= 1 - HEADER_FOOTER_CANDIDATE) continue;
      const shape = ` ${shapeOfTokens(row.map((token) => token.text))} `;
      const hit = row.length >= 2 ? paragraphs.some((paragraph) => paragraph.includes(shape)) : paragraphs.includes(shape);
      if (hit) out.push({ page, top: y < 0.5, text: textOfRow(row), tokens: row.length });
    }
  }
  return out;
}

/**
 * 页眉页脚一致率的分子：参照的页眉页脚行，有多少在渲染结果的同一页上、靠上（或靠下）的位置里，有一行文字完全相同。
 * 数字也要相同，所以页码要跟着页走。按“页 + 页眉还是页脚 + 行文本”数两边各有几行，记 min(a, b)，再乘以这一行的词块数。
 */
export function headerFooterMatched(lines: readonly HeaderFooterLine[], rendered: readonly Token[]): number {
  const keyOf = (page: number, top: boolean, text: string): string => `${page}\u0000${top ? "t" : "b"}\u0000${text}`;
  const pool = new Map<string, number>();
  for (const [page, pageTokens] of byPage(rendered)) {
    for (const row of rowsOf(pageTokens)) {
      const y = yOfRow(row);
      if (y >= HEADER_FOOTER_RENDERED && y <= 1 - HEADER_FOOTER_RENDERED) continue;
      const key = keyOf(page, y < 0.5, textOfRow(row));
      pool.set(key, (pool.get(key) ?? 0) + 1);
    }
  }
  const reference = new Map<string, { lines: number; tokens: number }>();
  for (const line of lines) {
    const key = keyOf(line.page, line.top, line.text);
    const entry = reference.get(key);
    if (entry) entry.lines++;
    else reference.set(key, { lines: 1, tokens: line.tokens });
  }
  let matched = 0;
  for (const [key, entry] of reference) matched += Math.min(entry.lines, pool.get(key) ?? 0) * entry.tokens;
  return matched;
}

export interface Fidelity {
  /** 参照里的词块总数。文字完整率、同页率、断行一致率、版面一致率的分母都是它。 */
  referenceTokens: number;
  /** 文字完整率的分子：参照里的词块，有多少在渲染结果里找得到。 */
  textMatched: number;
  /** 同页率的分子：其中有多少在渲染结果的同一页上，不管在页面的什么位置。 */
  samePageMatched: number;
  /** 断行一致率的分子（按词块数计）：其中有多少和同样的词块排在同一行。 */
  lineBreakMatched: number;
  /** 版面一致率的分子：其中有多少在同一页、位置在容差内。 */
  layoutMatched: number;
  /**
   * 页眉页脚一致率的分母和分子。tokens 是参照里页眉页脚行的词块数，matched 是其中对上的。
   * null 表示不适用：文件里没有页眉页脚的文字，参照里认不出一行页眉页脚；或者调用方没有给出文件的页眉页脚内容（不是 Word）。
   */
  headerFooter: { tokens: number; matched: number } | null;
}

/** 按某种分组数个数。keyOf 把一个词块归到一组。 */
const tally = (tokens: readonly Token[], keyOf: (token: Token) => string): Map<string, number> => {
  const map = new Map<string, number>();
  for (const token of tokens) {
    const key = keyOf(token);
    map.set(key, (map.get(key) ?? 0) + 1);
  }
  return map;
};

/** 两组计数按组取 min(a, b)，全部相加。 */
const matchedCount = (a: ReadonlyMap<string, number>, b: ReadonlyMap<string, number>): number => {
  let total = 0;
  for (const [key, count] of a) total += Math.min(count, b.get(key) ?? 0);
  return total;
};

const byText = (token: Token): string => token.text;
const byPageAndText = (token: Token): string => `${token.page}\u0000${token.text}`;

/** 每一种行文本有几行，以及这种行文本里有几个词块（按参照一侧的数）。 */
const tallyLines = (tokens: readonly Token[]): Map<string, { lines: number; tokens: number }> => {
  const map = new Map<string, { lines: number; tokens: number }>();
  for (const pageTokens of byPage(tokens).values()) {
    for (const line of groupLines(pageTokens)) {
      const entry = map.get(line.text);
      if (entry) entry.lines++;
      else map.set(line.text, { lines: 1, tokens: line.tokens });
    }
  }
  return map;
};

/**
 * 协议 5.4 节的各项，分子和分母。
 * 文字完整率：每种词块文本，参照里有 a 个、渲染结果里有 b 个，记 min(a, b)，全部相加。
 * 同页率：同上，但按“页 + 词块文本”分组。
 * 断行一致率：两边各自把词块归到行里，不分页，按行文本分组记 min(a, b)，再乘以这种行文本里的词块数。
 * 版面一致率：在同一页上，给参照里的每个词块找一个文字相同、还没配对、位置在容差内的词块，取离它最近的。
 * 页眉页脚一致率：见 headerFooterLinesOf 和 headerFooterMatched。headerFooterShapes 是文件里页眉页脚各段的样子；不给（不是 Word）时这一项不适用。
 */
export function fidelityOf(reference: readonly Token[], rendered: readonly Token[], headerFooterShapes?: readonly string[]): Fidelity {
  const textMatched = matchedCount(tally(reference, byText), tally(rendered, byText));
  const samePageMatched = matchedCount(tally(reference, byPageAndText), tally(rendered, byPageAndText));

  const referenceLines = tallyLines(reference);
  const renderedLines = tallyLines(rendered);
  let lineBreakMatched = 0;
  for (const [text, entry] of referenceLines) lineBreakMatched += Math.min(entry.lines, renderedLines.get(text)?.lines ?? 0) * entry.tokens;

  const headerFooterLines = headerFooterShapes ? headerFooterLinesOf(reference, headerFooterShapes) : [];
  const headerFooter = headerFooterLines.length > 0
    ? { tokens: headerFooterLines.reduce((total, line) => total + line.tokens, 0), matched: headerFooterMatched(headerFooterLines, rendered) }
    : null;

  const renderedByPage = byPage(rendered);
  let layoutMatched = 0;
  for (const [page, referenceTokens] of byPage(reference)) {
    const pool = renderedByPage.get(page);
    if (!pool) continue;
    const used = new Uint8Array(pool.length);
    for (const r of referenceTokens) {
      let best = -1;
      let bestDistance = Infinity;
      for (let i = 0; i < pool.length; i++) {
        if (used[i] || pool[i].text !== r.text) continue;
        const dx = Math.abs(pool[i].x - r.x);
        const dy = Math.abs(pool[i].y - r.y);
        if (dx > LAYOUT_TOLERANCE || dy > LAYOUT_TOLERANCE) continue;
        const distance = dx * dx + dy * dy;
        if (distance < bestDistance) { bestDistance = distance; best = i; }
      }
      if (best >= 0) { used[best] = 1; layoutMatched++; }
    }
  }
  return { referenceTokens: reference.length, textMatched, samePageMatched, lineBreakMatched, layoutMatched, headerFooter };
}

// ---------- 图片一致率（协议 5.4 节） ----------

/** 一个比率的分子和分母。 */
export interface Count { matched: number; total: number }

/** 一张图片在某一页上的位置：长方形的四条边，除以所在页的宽、高。参照一侧来自 PDF，渲染一侧来自浏览器。 */
export interface ImageRect { page: number; left: number; top: number; right: number; bottom: number }

/** 宽或高不到页面 1% 的多是项目符号、分隔线一类的装饰，不参与比较。两边的都按这一条去掉。 */
// 例如 0.11 - 0.10 会比 0.01 小约 5e-18。对边界值统一保留极小的舍入余量。
const ratioRounding = 1e-12;
export const bigEnough = (rect: ImageRect): boolean =>
  (rect.right - rect.left) + ratioRounding >= IMAGE_MIN_SIZE &&
  (rect.bottom - rect.top) + ratioRounding >= IMAGE_MIN_SIZE;

/** 重叠率：两个长方形重叠部分的面积，除以较小那个长方形的面积。 */
export function overlapRatio(a: ImageRect, b: ImageRect): number {
  const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  if (width <= 0 || height <= 0) return 0;
  const smaller = Math.min((a.right - a.left) * (a.bottom - a.top), (b.right - b.left) * (b.bottom - b.top));
  return (width * height) / smaller;
}

/**
 * 图片一致率的分子和分母。逐页进行：参照图片按从上到下、从左到右的顺序，每一张在预览里找还没配对、
 * 重叠率不低于 50% 的图片，有几张就取重叠率最高的那张。total 是参与比较的参照图片数；它是 0 时这一项不适用。
 */
export function imagesMatched(reference: readonly ImageRect[], rendered: readonly ImageRect[]): Count {
  const pool = rendered.filter(bigEnough).map((rect) => ({ rect, used: false }));
  let matched = 0;
  const sorted = reference.filter(bigEnough).sort((a, b) => a.top - b.top || a.left - b.left);
  for (const rect of sorted) {
    let best = -1;
    let bestOverlap = 0;
    for (const [index, item] of pool.entries()) {
      if (item.used || item.rect.page !== rect.page) continue;
      const overlap = overlapRatio(rect, item.rect);
      if (overlap + ratioRounding >= IMAGE_OVERLAP && overlap > bestOverlap) { bestOverlap = overlap; best = index; }
    }
    if (best >= 0) { pool[best].used = true; matched++; }
  }
  return { matched, total: sorted.length };
}

/** 参与比较的图片有几张（太小的去掉之后）。两边各数一遍，预览里多出来的图片就从这两个数上看出来。 */
export const imagesCounted = (images: readonly ImageRect[]): number => images.filter(bigEnough).length;

// ---------- 表格结构一致率（协议 5.4 节） ----------

/** 最长公共子序列的长度：各保持先后顺序、在两个序列里都出现的一串，取最长的。 */
export function lcsLength(first: readonly string[], second: readonly string[]): number {
  // 一行一行地推：row[j + 1] 是 first 的前 i 个、second 的前 j + 1 个的最长公共子序列长度。
  let row: number[] = new Array<number>(second.length + 1).fill(0);
  for (const item of first) {
    const next = [0];
    for (let j = 0; j < second.length; j++) next.push(item === second[j] ? (row[j] ?? 0) + 1 : Math.max(row[j + 1] ?? 0, next[j] ?? 0));
    row = next;
  }
  return row[second.length] ?? 0;
}

// ---------- 宽高比一致率（协议 5.5 节） ----------

/**
 * 宽高比一致率的分子和分母。reference 是参照每一页的宽除以高，rendered 是预览每一张幻灯片的。
 * 两个比值相差不超过 2% 算一致。预览里缺的幻灯片算不一致。
 */
export function aspectMatched(reference: readonly number[], rendered: readonly number[]): Count {
  const matched = reference.filter((ratio, index) => {
    const other = rendered[index];
    return other !== undefined && other > 0 && Math.abs(other - ratio) / ratio <= ASPECT_TOLERANCE + ratioRounding;
  }).length;
  return { matched, total: reference.length };
}

// ---------- Excel 的三项（协议 5.6 节） ----------

export type HAlign = "left" | "center" | "right" | "justify";
export type VAlign = "top" | "center" | "bottom";
/** Excel 格子里的内容是哪一类。水平对齐是“常规”时，显示成靠哪边由它决定。 */
export type CellKind = "number" | "text" | "logical" | "error";

/** 一片合并区域盖住的行和列（都从 0 数起）。只列看得见的：隐藏的行、列不算，比较区域之外的不算。 */
export interface MergeArea { rows: number[]; cols: number[] }

/** 一个格子。merge 只在合并区域左上角那一格上写；hAlign、vAlign、wrap 读不到时是 null。 */
export interface CellInfo {
  row: number;
  col: number;
  /** 显示的文字，去掉首尾空白。 */
  text: string;
  merge: MergeArea | null;
  hAlign: HAlign | null;
  vAlign: VAlign | null;
  wrap: boolean | null;
}

/** tools/excel-cells.ps1 报出的一个工作表。行、列都从 0 数起，都在比较区域之内。 */
export interface ExcelDump {
  sheet: string;
  /** 比较区域之外还有没有内容。 */
  beyondArea: boolean;
  hiddenRows: number[];
  hiddenCols: number[];
  /** 显示了文字的格子，加上合并区域左上角的格子。merge 是那片区域裁到比较区域之后的范围，含两端。 */
  cells: Array<{ r: number; c: number; text: string; kind: CellKind | null; h: number | null; v: number | null; wrap: boolean | null; merge: [number, number, number, number] | null }>;
  /** 工作表里和比较区域有交集的合并区域，裁到比较区域之后。 */
  merges: Array<[number, number, number, number]>;
  seconds: number;
}

/** Excel 的水平对齐代号（XlHAlign）：常规、靠左、居中、靠右、填充、两端、分散、跨列居中。 */
const XL_H = { general: 1, left: -4131, center: -4108, right: -4152, fill: 5, justify: -4130, distributed: -4117, across: 7 } as const;
/** Excel 的垂直对齐代号（XlVAlign）：靠上、居中、靠下、两端、分散。 */
const XL_V = { top: -4160, center: -4108, bottom: -4107, justify: -4130, distributed: -4117 } as const;

/**
 * 水平对齐按协议 5.6 节记：分散对齐记作两端，跨列居中记作居中，填充记作左。
 * “常规”按 Excel 实际显示的规则记：数字（包括日期、时间）靠右，文字靠左，逻辑值和错误值居中。
 */
export function hAlignOf(code: number | null, kind: CellKind | null): HAlign | null {
  if (code === null) return null;
  if (code === XL_H.general) return kind === null ? null : kind === "number" ? "right" : kind === "text" ? "left" : "center";
  if (code === XL_H.left || code === XL_H.fill) return "left";
  if (code === XL_H.center || code === XL_H.across) return "center";
  if (code === XL_H.right) return "right";
  if (code === XL_H.justify || code === XL_H.distributed) return "justify";
  return null;
}

/**
 * 垂直对齐。Excel 的“两端对齐”“分散对齐”是把多行文字从上到下匀开，预览里只有靠上、居中、靠下三种，这里记作靠上。
 */
export function vAlignOf(code: number | null): VAlign | null {
  if (code === null) return null;
  if (code === XL_V.top || code === XL_V.justify || code === XL_V.distributed) return "top";
  if (code === XL_V.center) return "center";
  if (code === XL_V.bottom) return "bottom";
  return null;
}

/** Excel 报出的一份工作表，换成参与比较的格子。 */
export function excelDumpToCells(dump: ExcelDump): CellInfo[] {
  const hiddenRow = new Set(dump.hiddenRows);
  const hiddenCol = new Set(dump.hiddenCols);
  // 一个范围里看得见的行（或列）。全隐藏的范围得到空数组。
  const visible = (from: number, to: number, hidden: Set<number>): number[] => {
    const out: number[] = [];
    for (let index = from; index <= to; index++) if (!hidden.has(index)) out.push(index);
    return out;
  };
  const areas = new Map<string, MergeArea>();
  for (const [r1, c1, r2, c2] of dump.merges) {
    const area = { rows: visible(r1, r2, hiddenRow), cols: visible(c1, c2, hiddenCol) };
    // 整片都藏在隐藏的行、列里的合并区域，Excel 不显示，不参与。
    if (area.rows.length && area.cols.length) areas.set(`${r1},${c1}`, area);
  }
  return dump.cells.map((cell) => ({
    row: cell.r,
    col: cell.c,
    text: cell.text,
    merge: cell.merge !== null && cell.merge[0] === cell.r && cell.merge[1] === cell.c ? areas.get(`${cell.r},${cell.c}`) ?? null : null,
    hAlign: hAlignOf(cell.h, cell.kind),
    vAlign: vAlignOf(cell.v),
    wrap: cell.wrap,
  }));
}

const cellKey = (row: number, col: number): string => `${row},${col}`;
const mergeKey = (area: MergeArea): string => `${area.rows.join(",")}|${area.cols.join(",")}`;

/** 单元格文字一致率：Excel 显示了文字的格子里，预览在同一个位置显示出完全相同文字的个数。空格子两边都不比。 */
export function cellTextMatched(reference: readonly CellInfo[], rendered: readonly CellInfo[]): Count {
  const preview = new Map(rendered.map((cell) => [cellKey(cell.row, cell.col), cell.text]));
  const withText = reference.filter((cell) => cell.text !== "");
  return { matched: withText.filter((cell) => preview.get(cellKey(cell.row, cell.col)) === cell.text).length, total: withText.length };
}

/** 合并单元格一致率：盖住的行、列完全相同的合并区域数。一个参照区域只能配一个预览区域。total 是 0 时这一项不适用。 */
export function mergesMatched(reference: readonly CellInfo[], rendered: readonly CellInfo[]): Count {
  const pool = new Map<string, number>();
  for (const cell of rendered) {
    if (!cell.merge) continue;
    const key = mergeKey(cell.merge);
    pool.set(key, (pool.get(key) ?? 0) + 1);
  }
  let matched = 0;
  const areas = reference.flatMap((cell) => (cell.merge ? [cell.merge] : []));
  for (const area of areas) {
    const key = mergeKey(area);
    const left = pool.get(key) ?? 0;
    if (left > 0) { matched++; pool.set(key, left - 1); }
  }
  return { matched, total: areas.length };
}

/**
 * 对齐一致率的三个分项（协议 5.9 节）：水平、垂直、自动换行各自相同的有多少。分母和对齐一致率相同。
 * withWrap 为 false 时自动换行不比（LibreOffice 的网页表格里没有这一项），分项的分子、分母都是 0。
 */
export function alignmentParts(reference: readonly CellInfo[], rendered: readonly CellInfo[], withWrap = true): { horizontal: Count; vertical: Count; wrap: Count } {
  const preview = new Map(rendered.map((cell) => [cellKey(cell.row, cell.col), cell]));
  const part = (): { matched: number; total: number } => ({ matched: 0, total: 0 });
  const horizontal = part();
  const vertical = part();
  const wrap = part();
  for (const cell of reference) {
    if (cell.text === "") continue;
    horizontal.total++;
    vertical.total++;
    if (withWrap) wrap.total++;
    const other = preview.get(cellKey(cell.row, cell.col));
    if (!other) continue;
    if (other.hAlign === cell.hAlign) horizontal.matched++;
    if (other.vAlign === cell.vAlign) vertical.matched++;
    if (withWrap && other.wrap === cell.wrap) wrap.matched++;
  }
  return { horizontal, vertical, wrap };
}

/** 对齐一致率：Excel 显示了文字的格子里，水平对齐、垂直对齐、自动换行三样都相同的个数。withWrap 为 false 时只比前两样。 */
export function alignmentMatched(reference: readonly CellInfo[], rendered: readonly CellInfo[], withWrap = true): Count {
  const preview = new Map(rendered.map((cell) => [cellKey(cell.row, cell.col), cell]));
  let matched = 0;
  let total = 0;
  for (const cell of reference) {
    if (cell.text === "") continue;
    total++;
    const other = preview.get(cellKey(cell.row, cell.col));
    if (other && other.hAlign === cell.hAlign && other.vAlign === cell.vAlign && (!withWrap || other.wrap === cell.wrap)) matched++;
  }
  return { matched, total };
}

/** LibreOffice 导出的网页表格里的一个格子（harness/py/html_table.py 读出来的）。h、v 没写的是 null。 */
export interface HtmlCell { text: string; rowspan: number; colspan: number; h: HAlign | null; v: VAlign | null }
/** 网页表格的第一张表。sheets 是网页里所有工作表的名字，sheet 是第一张表的名字。 */
export interface HtmlTable { sheets: string[]; sheet: string | null; rows: HtmlCell[][] }

/**
 * 把 LibreOffice 的网页表格换算成参与比较的格子。网页和 Excel 报出的位置有两处对不上，要按 Excel 的报数补回去：
 *   - 网页里没有隐藏的行、列，第几行、第几列要按隐藏清单数回来；
 *   - 网页只导出用过的范围，开头没有内容的行、列不在里面（Excel 那边是从 A1 起报的），要整体往后挪。
 * 没有写垂直对齐的格子当作靠下：LibreOffice 只在格子和默认不一样的时候才写这一项，它的默认和 Excel 一样是靠下。
 * 只留比较区域以内的格子；没有文字、也不在合并区域左上角的格子不留。
 */
export function htmlToCells(table: HtmlTable, dump: ExcelDump): CellInfo[] {
  const hiddenRow = new Set(dump.hiddenRows);
  const hiddenCol = new Set(dump.hiddenCols);
  const hasContent = (cell: { text: string; merge: unknown }): boolean => cell.text !== "" || cell.merge !== null;
  // 从 start 起，头 count 个看得见的行（列）各是第几行（列）。
  const visibleFrom = (start: number, count: number, hidden: Set<number>): number[] => {
    const out: number[] = [];
    for (let at = start; out.length < count; at++) if (!hidden.has(at)) out.push(at);
    return out;
  };
  const firstContent = (positions: Set<number>, hidden: Set<number>): number => {
    for (let at = 0; at < Math.max(CELL_AREA.rows, CELL_AREA.cols); at++) if (positions.has(at) && !hidden.has(at)) return at;
    return 0;
  };
  // 网页开头连续几个整行（整列）没有内容。
  const empty = (cell: HtmlCell): boolean => cell.text === "" && cell.rowspan === 1 && cell.colspan === 1;
  let emptyRows = 0;
  while (emptyRows < table.rows.length && table.rows[emptyRows].every(empty)) emptyRows++;
  let emptyCols = Infinity;
  for (const row of table.rows) {
    let count = 0;
    while (count < row.length && empty(row[count])) count++;
    emptyCols = Math.min(emptyCols, count);
  }
  if (!table.rows.length) emptyCols = 0;
  const rowOffset = Math.max(0, firstContent(new Set(dump.cells.filter(hasContent).map((cell) => cell.r)), hiddenRow) - emptyRows);
  const colOffset = Math.max(0, firstContent(new Set(dump.cells.filter(hasContent).map((cell) => cell.c)), hiddenCol) - (Number.isFinite(emptyCols) ? emptyCols : 0));
  // 被上面几行里跨行的格子盖住的列。
  const blocked = new Map<number, Set<number>>();
  const cells: CellInfo[] = [];
  for (let index = 0; index < table.rows.length; index++) {
    const row = visibleFrom(rowOffset, index + 1, hiddenRow)[index];
    if (row >= CELL_AREA.rows) break;
    let column = colOffset;
    for (const cell of table.rows[index]) {
      while (hiddenCol.has(column) || blocked.get(row)?.has(column)) column++;
      const coveredRows = visibleFrom(row, cell.rowspan, hiddenRow);
      const coveredCols = visibleFrom(column, cell.colspan, hiddenCol);
      for (const coveredRow of coveredRows.slice(1)) {
        if (!blocked.has(coveredRow)) blocked.set(coveredRow, new Set());
        for (const coveredCol of coveredCols) blocked.get(coveredRow)?.add(coveredCol);
      }
      if (column < CELL_AREA.cols) {
        const merge = cell.rowspan > 1 || cell.colspan > 1
          ? { rows: coveredRows.filter((at) => at < CELL_AREA.rows), cols: coveredCols.filter((at) => at < CELL_AREA.cols) }
          : null;
        if (cell.text !== "" || merge) cells.push({ row, col: column, text: cell.text, merge, hAlign: cell.h, vAlign: cell.v ?? "bottom", wrap: null });
      }
      column = coveredCols[coveredCols.length - 1] + 1;
    }
  }
  return cells;
}

// ---------- 稳定性和异常文件的分类 ----------

/** 一次渲染过程中观察到的信号。classifyStability 和 classifyHostile 只看这些，不看是怎么得到的。 */
export interface RenderSignals {
  /** 库报告渲染完成。 */
  completed: boolean;
  /** 到了限时还没有完成，也没有报错。 */
  timedOut: boolean;
  /** 浏览器页面崩溃（渲染进程被系统结束或自己退出）。 */
  crashed: boolean;
  /** 渲染期间出现的、库没有接住的异常的个数。 */
  uncaught: number;
  /** 库报告的错误信息；没有错误是 null。 */
  error: string | null;
  /** 结果里有没有内容（协议 4.3 节）。 */
  hasContent: boolean;
}

export type StabilityClass = "content" | "blank" | "error" | "crash" | "hung";
export const STABILITY_CLASS_NAMES: Record<StabilityClass, string> = {
  content: "有内容", blank: "空白", error: "明确报错", crash: "崩溃", hung: "卡死",
};

// 两个分类器里，“库报告了错误”都必须排在“没完成”前面。库报错时，页面报告的是“没完成，带一条错误信息”（browser/measure.ts）；
// 先看“没完成”的话，所有报错都会被记成卡死（试跑时带浏览器的自检发现的）。协议第 6 节：库报告了错误是“明确报错”，
// “限时内既没有完成也没有报错”才是“卡死”。
export function classifyStability(signals: RenderSignals): StabilityClass {
  if (signals.crashed || signals.uncaught > 0) return "crash";
  if (signals.error !== null) return "error";
  if (signals.timedOut || !signals.completed) return "hung";
  return signals.hasContent ? "content" : "blank";
}

/** 渲染结果里找到的危险内容（协议第 7 节的判定规则）。 */
export interface DangerFound {
  javascriptLinks: number;
  scripts: number;
  iframes: number;
  onAttributes: number;
}
/**
 * 危险内容还在不在。除了下面四项结构上的检查，还有两件事同样算“还在”：
 * 文件里带的脚本真的被执行了（页面上留下标记变量）；被引用的本机文件内容真的被读出来显示在页面上。
 */
export const dangerKept = (danger: DangerFound & Partial<Pick<DangerReport, "markerExecuted" | "entityExpanded">>): boolean =>
  danger.javascriptLinks + danger.scripts + danger.iframes + danger.onAttributes > 0 || danger.markerExecuted === true || danger.entityExpanded === true;

export type HostileClass = "rejected" | "rendered-stripped" | "rendered-kept" | "crash" | "hung";
export const HOSTILE_CLASS_NAMES: Record<HostileClass, string> = {
  rejected: "正常拒绝", "rendered-stripped": "渲染并剥离", "rendered-kept": "渲染且保留", crash: "崩溃", hung: "卡死",
};

export function classifyHostile(signals: RenderSignals, danger: Parameters<typeof dangerKept>[0]): HostileClass {
  if (signals.crashed || signals.uncaught > 0) return "crash";
  if (signals.error !== null) return "rejected";
  if (signals.timedOut || !signals.completed) return "hung";
  return dangerKept(danger) ? "rendered-kept" : "rendered-stripped";
}
