# -*- coding: utf-8 -*-
"""自检用：生成一份内容已知的小 PDF，交给 pdf_chars.py 读，再由 selftest.ts 核对读出的词块（协议 5.8 节）。
用法：py -3.12 -I selftest_pdf.py <输出.pdf>

页面上从上到下七行：
  1. As of the date        普通的一句，词之间有真实的空格字符
  2. On 14 July            三个词各自单独写入，中间没有空格字符，只靠位置隔开（宽 0.278 个字号）
  3. BACKGROUND            一个词，字母之间加了字间距（宽 0.15 个字号），没有空格字符
  4. RESULTS    AND        两个词都加了字间距；词之间比字间距多出一个空格的宽度
  5. hidden alt text       用“不显示”的画法写入，打开 PDF 看不到
  6. transparent text      不透明度是 0，打开 PDF 看不到
  7. 中文 测试             汉字
预期读出的词块：as of the date on 14 july background results and 中 文 测 试

第 2 页带旋转：同一句 As of the date 写在和第 1 行相同的位置，页面顺时针转了 90 度。
打开时这一页是竖着的，这句话贴着右边缘从上往下排（左、右边约在页面宽度的 86% 到 93%，顶边约在高度的 5%）。
预期多读出 4 个词块：as of the date

图片（交给 pdf_images.py 读）：两页在同一位置（x 200 到 300，y 100 到 160）各放一张。
第 1 页上它占页面宽度的 47.6% 到 71.4%、高度的 41.7% 到 66.7%。
第 2 页旋转后，打开时它在宽度的 33.3% 到 58.3%、高度的 47.6% 到 71.4%。
第 1 页右上角还有一张宽 3 点的窄图，不到页宽的 1%，不参与比较。
"""
import sys

import pymupdf

FONT = "helv"  # PDF 自带的 Helvetica，空格宽 0.278 个字号
SIZE = 12
TRACKING = 0.15  # 字间距，按字号的比例
SPACE = 0.278  # 词间距，按字号的比例


def main() -> int:
    if len(sys.argv) != 2:
        print("usage: selftest_pdf.py <output.pdf>", file=sys.stderr)
        return 2
    document = pymupdf.open()
    page = document.new_page(width=420, height=240)
    font = pymupdf.Font(FONT)

    def width(text):
        return font.text_length(text, fontsize=SIZE)

    left = 20.0
    page.insert_text((left, 30), "As of the date", fontname=FONT, fontsize=SIZE)
    x = left
    for word in ("On", "14", "July"):
        page.insert_text((x, 60), word, fontname=FONT, fontsize=SIZE)
        x += width(word) + SPACE * SIZE

    # 第 3、4 行用 TextWriter：一个文字对象里逐个字母定位。PowerPoint 导出加了字间距的文字，就是这样写的。
    writer = pymupdf.TextWriter(page.rect)
    x = left
    for letter in "BACKGROUND":
        writer.append((x, 90), letter, font=font, fontsize=SIZE)
        x += width(letter) + TRACKING * SIZE
    x = left
    for word in ("RESULTS", "AND"):
        for letter in word:
            writer.append((x, 120), letter, font=font, fontsize=SIZE)
            x += width(letter) + TRACKING * SIZE
        x += SPACE * SIZE  # 词间距比字间距多出一个空格
    writer.write_text(page)

    page.insert_text((left, 150), "hidden alt text", fontname=FONT, fontsize=8, render_mode=3)
    page.insert_text((left, 180), "transparent text", fontname=FONT, fontsize=8, fill_opacity=0)
    page.insert_text((left, 210), "中文 测试", fontname="china-s", fontsize=SIZE)

    # 图片（协议 5.4 节“图片一致率”）。两页在同一个位置放同一张图片：x 200 到 300，y 100 到 160。
    # 第 1 页另有一张很窄的图（宽 3 点，不到页宽 420 点的 1%），它不参与比较。
    # 每一页的图片在新建下一页之前放：PyMuPDF 1.28 里新建一页之后，前一页对象就找不到自己所属的文档了（parent 变成 None），再对它操作会报错。
    picture = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.IRect(0, 0, 20, 12), False)
    picture.clear_with(220)
    page.insert_image(pymupdf.Rect(200, 100, 300, 160), pixmap=picture)
    page.insert_image(pymupdf.Rect(200, 20, 203, 30), pixmap=picture)

    # 第 2 页旋转了 90 度。读取时要按“打开时看到的方向”给位置；不换算的话，这一页的文字全都对不上位置。
    turned = document.new_page(width=420, height=240)
    turned.insert_text((left, 30), "As of the date", fontname=FONT, fontsize=SIZE)
    turned.insert_image(pymupdf.Rect(200, 100, 300, 160), pixmap=picture)
    turned.set_rotation(90)
    document.save(sys.argv[1])
    return 0


if __name__ == "__main__":
    sys.exit(main())
