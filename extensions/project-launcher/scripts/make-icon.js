// One-off rasterizer for assets/icon.png (512x512). No external deps.
const zlib = require("zlib");
const fs = require("fs");

const SIZE = 512;
const SS = 3; // supersampling factor
const W = SIZE * SS;

function clamp(v, a, b) {
  return v < a ? a : v > b ? b : v;
}
function mix(c1, c2, t) {
  return [c1[0] + (c2[0] - c1[0]) * t, c1[1] + (c2[1] - c1[1]) * t, c1[2] + (c2[2] - c1[2]) * t];
}
// signed distance to rounded rect
function sdRoundRect(px, py, x0, y0, x1, y1, r) {
  const cx = (x0 + x1) / 2,
    cy = (y0 + y1) / 2;
  const hw = (x1 - x0) / 2 - r,
    hh = (y1 - y0) / 2 - r;
  const dx = Math.abs(px - cx) - hw;
  const dy = Math.abs(py - cy) - hh;
  const ax = Math.max(dx, 0),
    ay = Math.max(dy, 0);
  return Math.sqrt(ax * ax + ay * ay) + Math.min(Math.max(dx, dy), 0) - r;
}
function sdSegment(px, py, x0, y0, x1, y1) {
  const vx = x1 - x0,
    vy = y1 - y0;
  const wx = px - x0,
    wy = py - y0;
  const t = clamp((wx * vx + wy * vy) / (vx * vx + vy * vy), 0, 1);
  const dx = wx - vx * t,
    dy = wy - vy * t;
  return Math.sqrt(dx * dx + dy * dy);
}

const BG_TOP = [43, 92, 230];
const BG_BOTTOM = [27, 42, 107];
const FOLDER_TOP = [255, 255, 255];
const FOLDER_BOTTOM = [214, 224, 255];
const INK = [22, 34, 79];

const acc = new Float32Array(SIZE * SIZE * 4);

for (let y = 0; y < W; y++) {
  for (let x = 0; x < W; x++) {
    const px = (x + 0.5) / SS;
    const py = (y + 0.5) / SS;

    // background
    if (sdRoundRect(px, py, 0, 0, 512, 512, 112) > 0) continue;
    const g = clamp((px + py) / 1024, 0, 1);
    let color = mix(BG_TOP, BG_BOTTOM, g);

    // folder tab + body
    const tab = Math.min(sdRoundRect(px, py, 112, 152, 268, 232, 26), sdRoundRect(px, py, 112, 176, 400, 380, 26));
    const body = sdRoundRect(px, py, 112, 206, 400, 380, 26);
    const folder = Math.min(tab, body);
    if (folder < 0) {
      const fg = clamp((py - 206) / 174, 0, 1);
      color = mix(FOLDER_TOP, FOLDER_BOTTOM, fg);
    }

    // magnifier ring
    const ringOuter = Math.hypot(px - 322, py - 306) - 70;
    const ringInner = 70 - Math.hypot(px - 322, py - 306) - 18;
    const ring = Math.max(ringOuter, ringInner);
    const handle = sdSegment(px, py, 372, 356, 416, 400) - 13;
    const ink = Math.min(ring, handle);
    if (ink < 0) color = INK;

    const i = ((y / SS) | 0) * SIZE + ((x / SS) | 0);
    for (let c = 0; c < 3; c++) acc[i * 4 + c] += color[c];
    acc[i * 4 + 3] += 1;
  }
}

// encode PNG
const raw = Buffer.alloc(SIZE * (SIZE * 4 + 1));
for (let y = 0; y < SIZE; y++) {
  raw[y * (SIZE * 4 + 1)] = 0;
  for (let x = 0; x < SIZE; x++) {
    const o = y * (SIZE * 4 + 1) + 1 + x * 4;
    const i = (y * SIZE + x) * 4;
    const samples = acc[i + 3];
    const coverage = samples / (SS * SS);
    const norm = samples > 0 ? samples : 1;
    raw[o] = clamp(Math.round(acc[i] / norm), 0, 255);
    raw[o + 1] = clamp(Math.round(acc[i + 1] / norm), 0, 255);
    raw[o + 2] = clamp(Math.round(acc[i + 2] / norm), 0, 255);
    raw[o + 3] = clamp(Math.round(coverage * 255), 0, 255);
  }
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body) >>> 0);
  return Buffer.concat([len, body, crc]);
}
let crcTable;
function crc32(buf) {
  if (!crcTable) {
    crcTable = [];
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const b of buf) crc = crcTable[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return crc ^ 0xffffffff;
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8;
ihdr[9] = 6;
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk("IHDR", ihdr),
  chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);

const out = process.argv[2];
fs.writeFileSync(out, png);
console.log("wrote", out, png.length, "bytes");
