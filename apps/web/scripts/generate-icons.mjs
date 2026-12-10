#!/usr/bin/env node
/** Generate simple branded AVIVFIT PNG icons (solid teal + white AVIV text via bitmap font). */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(__dirname, "../public/icons");

// 5x7 uppercase bitmap for A,V,I
const GLYPHS = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
};

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = c & 1 ? (0xedb88320 ^ (c >>> 1)) : c >>> 1;
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const t = Buffer.from(type);
  const crcBuf = Buffer.concat([t, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(crcBuf));
  return Buffer.concat([len, t, data, crc]);
}

function writePng(size, file) {
  const bg = [18, 20, 23]; // #121417
  const fg = [58, 174, 155]; // accent
  const ink = [241, 244, 246];
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const i = y * (size * 3 + 1) + 1 + x * 3;
      const cx = x - size / 2;
      const cy = y - size / 2;
      const inCircle = cx * cx + cy * cy <= (size * 0.42) ** 2;
      const col = inCircle ? fg : bg;
      raw[i] = col[0];
      raw[i + 1] = col[1];
      raw[i + 2] = col[2];
    }
  }
  // draw AVIV
  const text = "AVIV";
  const scale = Math.max(3, Math.floor(size / 64));
  const gw = 5 * scale + scale;
  const totalW = text.length * gw - scale;
  let startX = Math.floor((size - totalW) / 2);
  const startY = Math.floor(size / 2 - (7 * scale) / 2);
  for (const ch of text) {
    const g = GLYPHS[ch];
    for (let gy = 0; gy < 7; gy++) {
      for (let gx = 0; gx < 5; gx++) {
        if (g[gy][gx] !== "1") continue;
        for (let sy = 0; sy < scale; sy++) {
          for (let sx = 0; sx < scale; sx++) {
            const x = startX + gx * scale + sx;
            const y = startY + gy * scale + sy;
            if (x < 0 || y < 0 || x >= size || y >= size) continue;
            const i = y * (size * 3 + 1) + 1 + x * 3;
            raw[i] = ink[0];
            raw[i + 1] = ink[1];
            raw[i + 2] = ink[2];
          }
        }
      }
    }
    startX += gw;
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(file, png);
  console.log("wrote", file, png.length, "bytes");
}

writePng(192, path.join(outDir, "icon-192.png"));
writePng(512, path.join(outDir, "icon-512.png"));
