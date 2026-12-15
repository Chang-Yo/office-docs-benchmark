// 读 PNG 图片、按面积平均缩放、逐像素比较（协议 5.10 节的画面差异）。
// 不用第三方图像库：这几步都很短，自己写一遍，结果文件里的数字任何人都能照着代码复算。
// 只支持评测里会出现的那一种 PNG：每个通道 8 位、不隔行。别的情况直接报错，不猜。

import { inflateSync } from "node:zlib";

export interface Raster {
  width: number;
  height: number;
  /** 每个像素 3 个字节（红、绿、蓝）。透明的地方已经当成白纸。 */
  data: Uint8Array;
}

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** PNG 的颜色类型和它每个像素有几个通道。 */
const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 4: 2, 6: 4 };

export function decodePng(bytes: Buffer): Raster {
  if (bytes.length < 8 || !SIGNATURE.every((value, index) => bytes[index] === value)) throw new Error("不是 PNG 文件");
  let width = 0, height = 0, channels = 0;
  const idat: Uint8Array[] = [];
  let at = 8;
  while (at + 8 <= bytes.length) {
    const length = bytes.readUInt32BE(at);
    const type = bytes.toString("latin1", at + 4, at + 8);
    const data = bytes.subarray(at + 8, at + 8 + length);
    if (type === "IHDR") {
      if (length !== 13) throw new Error("PNG 的文件头长度不对");
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      const depth = data[8];
      const color = data[9];
      channels = CHANNELS[color];
      if (depth !== 8) throw new Error(`PNG 每个通道是 ${depth} 位，这里只认 8 位`);
      if (!channels) throw new Error(`PNG 的颜色类型是 ${color}（调色板等），这里只认灰度、灰度加透明、红绿蓝、红绿蓝加透明四种`);
      if (data[10] !== 0 || data[11] !== 0) throw new Error("PNG 用了不认识的压缩或过滤方法");
      if (data[12] !== 0) throw new Error("PNG 是隔行存放的，这里只认不隔行的");
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") {
      break;
    }
    at += 12 + length;
  }
  if (!width || !height || !idat.length) throw new Error("PNG 里缺少尺寸或图像数据");
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  if (raw.length !== (stride + 1) * height) throw new Error("PNG 的图像数据和文件头写的大小对不上");

  const out = new Uint8Array(width * height * 3);
  const line = new Uint8Array(stride);
  const previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const source = y * (stride + 1) + 1;
    // 每一行开头的那个数字说明这一行是怎么压缩存放的（0 到 4）。a 是左边一个像素，b 是上边一个像素，c 是左上角那个。
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels] : 0;
      const b = previous[i];
      const c = i >= channels ? previous[i - channels] : 0;
      const x = raw[source + i];
      let value: number;
      if (filter === 0) value = x;
      else if (filter === 1) value = x + a;
      else if (filter === 2) value = x + b;
      else if (filter === 3) value = x + ((a + b) >> 1);
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        value = x + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
      } else throw new Error(`PNG 用了不认识的行过滤方式 ${filter}`);
      line[i] = value & 255;
    }
    for (let x = 0; x < width; x++) {
      const i = x * channels;
      let r: number, g: number, b: number;
      if (channels === 1) { r = g = b = line[i]; }
      else if (channels === 2) { r = g = b = onWhite(line[i], line[i + 1]); }
      else if (channels === 3) { r = line[i]; g = line[i + 1]; b = line[i + 2]; }
      else { r = onWhite(line[i], line[i + 3]); g = onWhite(line[i + 1], line[i + 3]); b = onWhite(line[i + 2], line[i + 3]); }
      const target = (y * width + x) * 3;
      out[target] = Math.round(r);
      out[target + 1] = Math.round(g);
      out[target + 2] = Math.round(b);
    }
    previous.set(line);
  }
  return { width, height, data: out };
}

/** 透明度是 0 到 255。把它当成盖在白纸上的程度：完全透明就是白色。 */
const onWhite = (color: number, alpha: number): number => {
  const a = alpha / 255;
  return color * a + 255 * (1 - a);
};

/**
 * 把一张图缩放到 width × height。缩小和放大是同一种做法：每个目标像素，取它盖住的那一块源区域的平均颜色。
 * 不用“最近邻”（直接拿最近的那个源像素）：文字的笔画很细，最近邻会在缩小时随机丢掉或留下笔画，给比较结果添上和还原度无关的噪声。
 */
export function resample(source: Raster, width: number, height: number): Raster {
  const out = new Uint8Array(width * height * 3);
  const scaleX = source.width / width;
  const scaleY = source.height / height;
  for (let y = 0; y < height; y++) {
    const top = y * scaleY, bottom = (y + 1) * scaleY;
    for (let x = 0; x < width; x++) {
      const left = x * scaleX, right = (x + 1) * scaleX;
      let r = 0, g = 0, b = 0, weight = 0;
      for (let sy = Math.floor(top); sy < bottom; sy++) {
        const wy = Math.min(bottom, sy + 1) - Math.max(top, sy);
        for (let sx = Math.floor(left); sx < right; sx++) {
          const wx = Math.min(right, sx + 1) - Math.max(left, sx);
          const w = wx * wy;
          // 最右、最下那一列目标像素盖住的源区域可能超出图像边缘一步，超出的部分按边缘像素算。
          const at = (Math.min(sy, source.height - 1) * source.width + Math.min(sx, source.width - 1)) * 3;
          r += source.data[at] * w;
          g += source.data[at + 1] * w;
          b += source.data[at + 2] * w;
          weight += w;
        }
      }
      const target = (y * width + x) * 3;
      out[target] = Math.round(r / weight);
      out[target + 1] = Math.round(g / weight);
      out[target + 2] = Math.round(b / weight);
    }
  }
  return { width, height, data: out };
}

/** 两张同样大小的图里，任何一个颜色通道相差超过 threshold（满分 255）的像素占多少（0 到 1）。 */
export function diffShare(a: Raster, b: Raster, threshold: number): number {
  if (a.width !== b.width || a.height !== b.height) throw new Error(`两张图大小不同（${a.width}×${a.height} 和 ${b.width}×${b.height}），没法逐像素比较`);
  let different = 0;
  for (let i = 0; i < a.data.length; i += 3) {
    if (Math.abs(a.data[i] - b.data[i]) > threshold || Math.abs(a.data[i + 1] - b.data[i + 1]) > threshold || Math.abs(a.data[i + 2] - b.data[i + 2]) > threshold) different++;
  }
  return a.width * a.height ? different / (a.width * a.height) : 0;
}

/** 一张纯白的图，测试和“缺了一页”的情况用。 */
export const whiteRaster = (width: number, height: number): Raster => ({ width, height, data: new Uint8Array(width * height * 3).fill(255) });
