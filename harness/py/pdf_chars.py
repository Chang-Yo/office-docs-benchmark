# -*- coding: utf-8 -*-
"""把 PDF 每一页的文字连同位置导出成 JSON，供还原度计算使用（benchmarks/harness/fidelity.ts 读它）。

只把参数给出的文件当作字节读取，不执行任何东西。
用法：py -3.12 -I pdf_chars.py <输入.pdf> <输出.json>

输出的格式：
  {"pages": [{"width": 页宽, "height": 页高, "lines": [[["字", 左, 上, 右, 下], ...], ...]}, ...]}
坐标的单位是 PDF 点（1/72 英寸），原点在页面左上角，y 越大越靠下，和浏览器一致。get_text 给出的方框本来就是这个方向
（自检用的已知 PDF 证实过：写在页面上部的文字，方框的 y 小）。PDF 文件内部以左下角为原点，但阅读库已经换算过，这里不能再翻一次。

读文字时遵守协议 5.1 节"参照的 PDF 怎么读"的三条规则，都是为了“打开 PDF 时看得见的字才算数”：

1. 看不见的字不读。有的 PDF 里有不显示的文字，PowerPoint 导出时附带的图片替代文字就是这样
   （渲染方式是“不显示”，或者不透明度是 0）。预览里不会画它们。
2. 阅读库补出来的空格，可能只是字间距。PDF 里词与词之间常常没有空格字符，只靠位置隔开，
   所以要靠阅读库按间距补空格。可是加了字间距的一个词（比如页脚的 B A C K G R O U N D），
   字母之间的间隙也一样宽，会被补成一个个单字母，而预览里它是一个完整的词。
   区分办法：补出来的空格，只有比同一段文字里字母之间最小的间隙还宽出字号的 6% 以上，
   才算词的分界；否则去掉，当成同一个词。真实的空格字符一律算分界。
"""
import json
import os
import sys

import pymupdf

# 补出来的空格要比这一段里字母之间最小的间隙宽出这么多（乘以字号），才算词的分界。
# 常见字体的空格宽度在字号的 19% 到 35% 之间；字间距通常在 5% 到 20% 之间。6% 离两边都远。
TRACKING_MARGIN = 0.06


def hidden_origins(page):
    """这一页上画了、但看不见的字符的原点。渲染方式 3 是“不显示”；不透明度 0 是全透明。"""
    out = set()
    for span in page.get_texttrace():
        if span["type"] == 3 or span["opacity"] == 0:
            for item in span["chars"]:
                out.add((round(item[2][0], 1), round(item[2][1], 1)))
    return out


def readable_chars(span, hidden, horizontal):
    """一段文字里要读的字符：去掉看不见的；横排的再去掉只是字间距的、补出来的空格。"""
    chars = [char for char in span["chars"] if (round(char["origin"][0], 1), round(char["origin"][1], 1)) not in hidden]
    if not horizontal:
        return chars
    letters = [char for char in chars if not char["c"].isspace()]
    gaps = [max(0.0, letters[i + 1]["bbox"][0] - letters[i]["bbox"][2]) for i in range(len(letters) - 1)]
    # 间隙少于两个时，看不出这一段的字母间隙有多宽，按 0 算，也就是补出来的空格一律保留。
    base = min(gaps) if len(gaps) >= 2 else 0.0
    limit = base + TRACKING_MARGIN * span["size"]
    out = []
    for index, char in enumerate(chars):
        if char["c"].isspace() and char.get("synthetic"):
            before = next((item for item in reversed(out) if not item["c"].isspace()), None)
            after = next((item for item in chars[index + 1:] if not item["c"].isspace()), None)
            if before is not None and after is not None and after["bbox"][0] - before["bbox"][2] <= limit:
                continue
        out.append(char)
    return out


def main() -> int:
    if len(sys.argv) != 3:
        print("usage: pdf_chars.py <input.pdf> <output.json>", file=sys.stderr)
        return 2
    document = pymupdf.open(sys.argv[1])
    pages = []
    for page in document:
        # page.rect 是按“显示方向”量的页面尺寸；get_text 给出的方框却是按“未旋转”的方向量的。
        # 页面带旋转时，先用 rotation_matrix 把方框转到显示方向，两边的坐标才对得上。
        width, height = page.rect.width, page.rect.height
        matrix = page.rotation_matrix if page.rotation else None
        hidden = hidden_origins(page)
        lines = []
        for block in page.get_text("rawdict")["blocks"]:
            if block.get("type") != 0:
                continue
            for line in block["lines"]:
                direction = line.get("dir", (1.0, 0.0))
                horizontal = abs(direction[0] - 1.0) < 1e-3 and abs(direction[1]) < 1e-3
                chars = []
                for span in line["spans"]:
                    # 不透明度是 0 的整段文字看不见。
                    if span.get("alpha", 255) == 0:
                        continue
                    for char in readable_chars(span, hidden, horizontal):
                        box = pymupdf.Rect(char["bbox"])
                        if matrix is not None:
                            box = box * matrix
                        chars.append([char["c"], box.x0, box.y0, box.x1, box.y1])
                if chars:
                    lines.append(chars)
        pages.append({"width": width, "height": height, "lines": lines})
    # 先写到旁边的临时文件，写完再改名。中途被打断时不会留下半截的结果文件。
    with open(sys.argv[2] + ".tmp", "w", encoding="utf-8") as handle:
        json.dump({"pages": pages}, handle, ensure_ascii=False)
    os.replace(sys.argv[2] + ".tmp", sys.argv[2])
    return 0


if __name__ == "__main__":
    sys.exit(main())
