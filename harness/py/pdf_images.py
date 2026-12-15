# -*- coding: utf-8 -*-
"""把 PDF 每一页上图片的位置导出成 JSON，供图片一致率使用（benchmarks/harness/fidelity.ts 读它）。

只把参数给出的文件当作字节读取，不执行任何东西。
用法：py -3.12 -I pdf_images.py <输入.pdf> <输出.json>

输出的格式：
  {"pages": [{"width": 页宽, "height": 页高, "images": [[左, 上, 右, 下], ...]}, ...]}
坐标的单位是 PDF 点，原点在页面左上角，y 越大越靠下，和 pdf_chars.py 一致。
页面带旋转时，方框换算到打开时看到的方向（get_image_info 给的方框是按未旋转的方向量的，这一点用带旋转的已知页面验证过）。

只列 PDF 里作为“图片对象”存放的那一类：照片、截图这些位图。矢量图（用 EMF、SVG 存法的）在 PDF 里是一段段的线条，
这里认不出它是一张图片，不列。
"""
import json
import os
import sys

import pymupdf


def main() -> int:
    if len(sys.argv) != 3:
        print("usage: pdf_images.py <input.pdf> <output.json>", file=sys.stderr)
        return 2
    document = pymupdf.open(sys.argv[1])
    pages = []
    for page in document:
        matrix = page.rotation_matrix if page.rotation else None
        images = []
        for info in page.get_image_info():
            box = pymupdf.Rect(info["bbox"])
            if box.width <= 0 or box.height <= 0:
                continue
            if matrix is not None:
                box = box * matrix
            images.append([box.x0, box.y0, box.x1, box.y1])
        pages.append({"width": page.rect.width, "height": page.rect.height, "images": images})
    # 先写到旁边的临时文件，写完再改名。中途被打断时不会留下半截的结果文件。
    with open(sys.argv[2] + ".tmp", "w", encoding="utf-8") as handle:
        json.dump({"pages": pages}, handle)
    os.replace(sys.argv[2] + ".tmp", sys.argv[2])
    return 0


if __name__ == "__main__":
    sys.exit(main())
