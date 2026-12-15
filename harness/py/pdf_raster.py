# -*- coding: utf-8 -*-
"""把 PDF 的每一页画成 PNG，给像素比较用（benchmarks/harness/fidelity.ts）。

只把参数给出的文件当作字节读取，不执行任何东西。
用法：py -3.12 -I pdf_raster.py <输入.pdf> <输出目录> <每英寸像素数>

输出目录里每页一个文件：page-001.png、page-002.png……最后打印页数。
"""
import os
import sys

import pymupdf


def main() -> int:
    if len(sys.argv) != 4:
        print("usage: pdf_raster.py <input.pdf> <output dir> <dpi>", file=sys.stderr)
        return 2
    document = pymupdf.open(sys.argv[1])
    os.makedirs(sys.argv[2], exist_ok=True)
    for index, page in enumerate(document):
        pixmap = page.get_pixmap(dpi=int(sys.argv[3]), alpha=False)
        pixmap.save(os.path.join(sys.argv[2], "page-%03d.png" % (index + 1)))
    print(len(document))
    return 0


if __name__ == "__main__":
    sys.exit(main())
