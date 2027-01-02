// Generates a 512x512 branded icon.png (no external deps).
// Usage: node scripts/gen-icon.cjs
const zlib = require("node:zlib");
const fs = require("node:fs");
const path = require("node:path");

const S = 512; // canvas size

// ---- PNG plumbing -------------------------------------------------------
const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

// ---- geometry helpers ---------------------------------------------------
function inRoundRect(x, y, x0, y0, w, h, r) {
  if (x < x0 || x >= x0 + w || y < y0 || y >= y0 + h) return false;
  const dx = x < x0 + r ? x0 + r - x : x >= x0 + w - r ? x - (x0 + w - r - 1) : 0;
  const dy = y < y0 + r ? y0 + r - y : y >= y0 + h - r ? y - (y0 + h - r - 1) : 0;
  return dx * dx + dy * dy <= r * r;
}
function inCircle(x, y, cx, cy, r) {
  return (x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r;
}
function inTriangle(x, y, a, b, c) {
  const s = (p1, p2, p3) => (p1[0] - p3[0]) * (p2[1] - p3[1]) - (p2[0] - p3[0]) * (p1[1] - p3[1]);
  const d1 = s([x, y], a, b);
  const d2 = s([x, y], b, c);
  const d3 = s([x, y], c, a);
  const neg = d1 < 0 || d2 < 0 || d3 < 0;
  const pos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(neg && pos);
}
function inStar(x, y, cx, cy, R, arm) {
  const dx = Math.abs(x - cx);
  const dy = Math.abs(y - cy);
  return dx + dy <= R && (dx <= arm || dy <= arm);
}

const TOP = [91, 124, 255]; // #5B7CFF
const BOT = [46, 68, 200]; // #2E44C8
const WHITE = [255, 255, 255];

// bubble + tail geometry
const bub = { x0: 108, y0: 150, w: 296, h: 188, r: 52 };
const tail = [
  [176, 320],
  [236, 320],
  [168, 392],
];
const dots = [200, 256, 312].map((dx) => [dx, 244]);
const star = { cx: 396, cy: 120, R: 40, arm: 12 };

// ---- rasterize ----------------------------------------------------------
const raw = Buffer.alloc(S * (1 + S * 4));
let o = 0;
for (let y = 0; y < S; y++) {
  raw[o++] = 0; // filter: none
  for (let x = 0; x < S; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    if (inRoundRect(x, y, 0, 0, S, S, 112)) {
      const t = y / (S - 1);
      r = Math.round(TOP[0] + (BOT[0] - TOP[0]) * t);
      g = Math.round(TOP[1] + (BOT[1] - TOP[1]) * t);
      b = Math.round(TOP[2] + (BOT[2] - TOP[2]) * t);
      a = 255;
    }
    if (inRoundRect(x, y, bub.x0, bub.y0, bub.w, bub.h, bub.r) || inTriangle(x, y, tail[0], tail[1], tail[2])) {
      [r, g, b] = WHITE;
      a = 255;
    }
    for (const [dcx, dcy] of dots) {
      if (inCircle(x, y, dcx, dcy, 17)) {
        [r, g, b] = BOT;
        a = 255;
      }
    }
    if (inStar(x, y, star.cx, star.cy, star.R, star.arm)) {
      [r, g, b] = WHITE;
      a = 255;
    }
    raw[o++] = r;
    raw[o++] = g;
    raw[o++] = b;
    raw[o++] = a;
  }
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(S, 0);
ihdr.writeUInt32BE(S, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk("IHDR", ihdr),
  chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);

const outDir = path.join(__dirname, "..", "assets");
fs.mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, "icon.png");
fs.writeFileSync(out, png);
console.log("wrote", out, png.length, "bytes");
