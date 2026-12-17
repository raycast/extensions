#!/usr/bin/env node
// Generates all raster assets with zero dependencies (zlib PNG writer).
// Outputs: command-icon.png (512), media/menubar.png, media/menubar-connected.png,
// media/menubar-offline.png (32). Art is original — intentionally NOT the
// official Tailscale artwork (COMPARISON R6, trademark safety).
import { deflateSync } from "node:zlib";
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const CRC = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

/** shape(x, y, S) -> [r,g,b] or null (transparent). x,y in [0,S). */
function png(S, shape) {
  const SS = 4; // supersample grid per axis
  const raw = Buffer.alloc(S * (1 + S * 4));
  let o = 0;
  for (let y = 0; y < S; y++) {
    raw[o++] = 0; // filter: none
    for (let x = 0; x < S; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const c = shape(x + sx / SS, y + sy / SS, S);
          if (c) {
            r += c[0];
            g += c[1];
            b += c[2];
            a += 255;
          }
        }
      }
      const n = SS * SS;
      const A = a / n;
      raw[o++] = A ? Math.round(r / (a / 255)) : 0;
      raw[o++] = A ? Math.round(g / (a / 255)) : 0;
      raw[o++] = A ? Math.round(b / (a / 255)) : 0;
      raw[o++] = Math.round(A);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(S, 0);
  ihdr.writeUInt32BE(S, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const BLUE = [37, 99, 235]; // #2563EB
const WHITE = [255, 255, 255];
const INK = [0, 0, 0];
const GREEN = [52, 199, 89];
const GRAY = [128, 128, 128];

function dist(x, y, cx, cy) {
  return Math.hypot(x - cx, y - cy);
}

function roundedRectInside(x, y, S, pad, radius) {
  const x0 = pad, y0 = pad, x1 = S - pad, y1 = S - pad;
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + radius), x1 - radius);
  const cy = Math.min(Math.max(y, y0 + radius), y1 - radius);
  return dist(x, y, cx, cy) <= radius || (x >= x0 + radius && x <= x1 - radius) || (y >= y0 + radius && y <= y1 - radius)
    ? true
    : dist(x, y, cx, cy) <= radius;
}

// --- 512 app icon: blue rounded square, white ring + 4 nodes + core ---
function appIcon(x, y, S) {
  if (!roundedRectInside(x, y, S, 24, 112)) return null;
  const c = S / 2;
  const d = dist(x, y, c, c);
  const ringOuter = S * 0.34, ringInner = S * 0.27;
  if (d >= ringInner && d <= ringOuter) return WHITE;
  const nodeR = S * 0.055;
  const angles = [Math.PI / 2, Math.PI, (3 * Math.PI) / 2, 0];
  for (const a of angles) {
    const nx = c + Math.cos(a) * (ringOuter + ringInner) / 2;
    const ny = c - Math.sin(a) * (ringOuter + ringInner) / 2;
    if (dist(x, y, nx, ny) <= nodeR) return WHITE;
  }
  if (d <= S * 0.115) return WHITE;
  return BLUE;
}

// --- 32 menubar template: ring + core (black w/ alpha) ---
function templateRing(x, y, S) {
  const c = S / 2;
  const d = dist(x, y, c, c);
  if (d >= S * 0.30 && d <= S * 0.44) return INK;
  if (d <= S * 0.16) return INK;
  return null;
}

// --- 32 connected: green disc with white check ---
function connectedDot(x, y, S) {
  const c = S / 2;
  const d = dist(x, y, c, c);
  if (d <= S * 0.46) {
    const t = 0.07 * S;
    const p1 = { x: S * 0.29, y: S * 0.52 }, p2 = { x: S * 0.44, y: S * 0.66 }, p3 = { x: S * 0.71, y: S * 0.36 };
    if (distToSegment(x, y, p1.x, p1.y, p2.x, p2.y) <= t || distToSegment(x, y, p2.x, p2.y, p3.x, p3.y) <= t) return WHITE;
    return GREEN;
  }
  return null;
}

// --- 32 offline: gray hollow ring ---
function offlineDot(x, y, S) {
  const c = S / 2;
  const d = dist(x, y, c, c);
  if (d >= S * 0.30 && d <= S * 0.46) return GRAY;
  return null;
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy || 1;
  let t = ((px - x1) * dx + (py - y1) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function write(rel, S, shape) {
  const file = join(root, rel);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, png(S, shape));
  console.log("wrote", rel, `${S}x${S}`);
}

write("assets/command-icon.png", 512, appIcon);
write("assets/menubar.png", 32, templateRing);
write("assets/menubar-connected.png", 32, connectedDot);
write("assets/menubar-offline.png", 32, offlineDot);
