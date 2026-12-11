// Generates the page indicator images in assets/:
//
//   pager-<dots>-<current>.png   dots stacked vertically, tight, in one square
//                                icon; the current page solid, the rest faint
//   pager-blank.png              transparent spacer for the other rows
//
// White on transparent: the widget tints them, so they follow the theme.
// Run: node --experimental-strip-types scripts/pager-icons.ts

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { crc32, deflateSync } from "node:zlib";

const SIZE = 64; // px; Raycast draws accessory icons at ~16pt, so this is @4x
const DOT = 12; // dot diameter, px (3pt)
const GAP = 7; // space between dots, px
const FAINT = 0.35; // opacity of the other pages' dots
const SS = 4; // supersampling per axis, for smooth edges
const MAX_DOTS = 3;

const out = join(import.meta.dirname, "..", "assets");

function png(alpha: number[][]): Buffer {
  const raw = Buffer.concat(
    alpha.map((row) => Buffer.from([0, ...row.flatMap((a) => [255, 255, 255, Math.round(a * 255)])])),
  );
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(SIZE, 0);
  ihdr.writeUInt32BE(SIZE, 4);
  ihdr.set([8, 6, 0, 0, 0], 8); // 8-bit RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function pager(dots: number, current: number): number[][] {
  const r = DOT / 2;
  const height = dots * DOT + (dots - 1) * GAP;
  const top = (SIZE - height) / 2;
  const centers = Array.from({ length: dots }, (_, i) => top + r + i * (DOT + GAP));
  const cx = SIZE / 2;

  return Array.from({ length: SIZE }, (_, y) =>
    Array.from({ length: SIZE }, (_, x) => {
      let alpha = 0;
      centers.forEach((cy, i) => {
        let hits = 0;
        for (let sy = 0; sy < SS; sy++)
          for (let sx = 0; sx < SS; sx++)
            if (Math.hypot(x + (sx + 0.5) / SS - cx, y + (sy + 0.5) / SS - cy) <= r) hits++;
        alpha = Math.max(alpha, (hits / SS ** 2) * (i === current ? 1 : FAINT));
      });
      return alpha;
    }),
  );
}

for (let dots = 2; dots <= MAX_DOTS; dots++) {
  for (let current = 0; current < dots; current++) {
    writeFileSync(join(out, `pager-${dots}-${current}.png`), png(pager(dots, current)));
  }
}
writeFileSync(join(out, "pager-blank.png"), png(Array.from({ length: SIZE }, () => Array(SIZE).fill(0))));
console.log(`wrote pager icons to ${out}`);
