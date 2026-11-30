import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";

const size = 512;
const light = { background: [244, 244, 246], foreground: [28, 28, 30] };
const dark = { background: [28, 28, 30], foreground: [245, 245, 247] };

function crc32(buffer) {
  let crc = ~0;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return ~crc >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function insideBackground(x, y) {
  const left = 36;
  const top = 36;
  const right = 476;
  const bottom = 476;
  const radius = 108;
  if (x < left || y < top || x > right || y > bottom) {
    return false;
  }
  const nearestX = Math.min(Math.max(x, left + radius), right - radius);
  const nearestY = Math.min(Math.max(y, top + radius), bottom - radius);
  return Math.hypot(x - nearestX, y - nearestY) <= radius;
}

function insideKey(x, y) {
  const headX = 188;
  const headY = 256;
  const outer = 96;
  const inner = 40;
  const dx = x - headX;
  const dy = y - headY;
  const distance = Math.hypot(dx, dy);
  if (distance <= outer && distance >= inner) {
    return true;
  }
  const inShaft = x >= headX + 36 && x <= 430 && y >= 236 && y <= 276;
  const toothA = x >= 332 && x <= 362 && y >= 276 && y <= 338;
  const toothB = x >= 390 && x <= 420 && y >= 276 && y <= 316;
  return inShaft || toothA || toothB;
}

function distanceToSegment(x, y, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSquared = dx * dx + dy * dy;
  const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / lengthSquared));
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
}

function insideArrowHead(x, y, tipX, tipY, length, halfHeight) {
  if (x < tipX - length || x > tipX) {
    return false;
  }
  return Math.abs(y - tipY) <= halfHeight * ((tipX - x) / length);
}

function insideStroke(x, y, points, radius) {
  for (let index = 0; index < points.length - 1; index += 1) {
    const [ax, ay] = points[index];
    const [bx, by] = points[index + 1];
    if (distanceToSegment(x, y, ax, ay, bx, by) <= radius) {
      return true;
    }
  }
  return false;
}

function shufflePoint(x, y) {
  const scale = 27.5;
  const origin = 36;
  return [origin + x * scale, origin + y * scale];
}

function insideShuffle(x, y) {
  const radius = 18;
  const top = [
    [1.75, 10.15],
    [4.35, 10.15],
    [6.15, 9.05],
    [7.55, 6.35],
    [8.85, 4.15],
    [10.35, 3.45],
    [12.15, 3.45],
  ].map(([px, py]) => shufflePoint(px, py));
  const bottom = [
    [1.75, 5.85],
    [4.15, 5.85],
    [5.85, 6.95],
    [7.35, 9.55],
    [8.75, 11.85],
    [10.25, 12.55],
    [12.15, 12.55],
  ].map(([px, py]) => shufflePoint(px, py));
  const [topTipX, topTipY] = shufflePoint(14.75, 3.45);
  const [bottomTipX, bottomTipY] = shufflePoint(14.75, 12.55);
  return (
    insideStroke(x, y, top, radius) ||
    insideStroke(x, y, bottom, radius) ||
    insideArrowHead(x, y, topTipX, topTipY, 78, 36) ||
    insideArrowHead(x, y, bottomTipX, bottomTipY, 78, 36)
  );
}

function insideLetters(x, y) {
  const stroke = 22;
  const leftLeg = distanceToSegment(x, y, 156, 186, 112, 338) <= stroke;
  const rightLeg = distanceToSegment(x, y, 196, 186, 240, 338) <= stroke;
  const apex = distanceToSegment(x, y, 156, 186, 196, 186) <= stroke;
  const crossbar = distanceToSegment(x, y, 132, 272, 220, 272) <= 16;
  const bowlX = 338;
  const bowlY = 292;
  const bowlDistance = Math.hypot(x - bowlX, y - bowlY);
  const bowl = bowlDistance <= 58 && bowlDistance >= 26;
  const stem = x >= 372 && x <= 412 && y >= 234 && y <= 350;
  return leftLeg || rightLeg || apex || crossbar || bowl || stem;
}

function insideHash(x, y) {
  const thickness = 48;
  const gap = 40;
  const reach = 132;
  const center = 256;
  const offset = (gap + thickness) / 2;
  const half = thickness / 2;
  const vertical =
    y >= center - reach &&
    y <= center + reach &&
    (Math.abs(x - (center - offset)) <= half || Math.abs(x - (center + offset)) <= half);
  const horizontal =
    x >= center - reach &&
    x <= center + reach &&
    (Math.abs(y - (center - offset)) <= half || Math.abs(y - (center + offset)) <= half);
  return vertical || horizontal;
}

function coverageAt(pixelX, pixelY, glyph) {
  const samples = 8;
  let background = 0;
  let foreground = 0;
  for (let y = 0; y < samples; y += 1) {
    for (let x = 0; x < samples; x += 1) {
      const px = pixelX + (x + 0.5) / samples;
      const py = pixelY + (y + 0.5) / samples;
      if (insideBackground(px, py)) {
        background += 1;
      }
      if (glyph(px, py)) {
        foreground += 1;
      }
    }
  }
  const total = samples * samples;
  return { background: background / total, foreground: foreground / total };
}

function png(colors, glyph) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    const row = y * (size * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < size; x += 1) {
      const cover = coverageAt(x, y, glyph);
      const alpha = cover.foreground + cover.background * (1 - cover.foreground);
      const offset = row + 1 + x * 4;
      if (alpha === 0) {
        continue;
      }
      const weight = cover.foreground / alpha;
      raw[offset] = Math.round(colors.foreground[0] * weight + colors.background[0] * (1 - weight));
      raw[offset + 1] = Math.round(colors.foreground[1] * weight + colors.background[1] * (1 - weight));
      raw[offset + 2] = Math.round(colors.foreground[2] * weight + colors.background[2] * (1 - weight));
      raw[offset + 3] = Math.round(alpha * 255);
    }
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function insideBars(x, y) {
  const bars = [
    [146, 292, 64, 92],
    [224, 220, 64, 164],
    [302, 148, 64, 236],
  ];
  return bars.some(([left, top, width, height]) => x >= left && x <= left + width && y >= top && y <= top + height);
}

function insideList(x, y) {
  const rows = [176, 256, 336];
  return rows.some((row, index) => {
    const right = 250 + index * 46;
    return x >= 132 && x <= right && y >= row - 22 && y <= row + 22;
  });
}

function insideCards(x, y) {
  function card(left, top, width, height, radius) {
    const right = left + width;
    const bottom = top + height;
    if (x < left || y < top || x > right || y > bottom) {
      return false;
    }
    const nearestX = Math.min(Math.max(x, left + radius), right - radius);
    const nearestY = Math.min(Math.max(y, top + radius), bottom - radius);
    return Math.hypot(x - nearestX, y - nearestY) <= radius;
  }
  const back = card(214, 132, 188, 168, 28);
  const front = card(112, 214, 220, 176, 28);
  return back || front;
}

const icons = [
  ["icon.png", insideKey],
  ["quick-random.png", insideShuffle],
  ["quick-memorable-password.png", insideLetters],
  ["quick-pin.png", insideHash],
  ["check-password-strength.png", insideBars],
  ["bulk-generate-passwords.png", insideList],
  ["manage-password-profiles.png", insideCards],
];

mkdirSync(new URL("../assets/", import.meta.url), { recursive: true });
for (const [filename, glyph] of icons) {
  const darkFilename = filename.replace(/\.png$/, "@dark.png");
  writeFileSync(new URL(`../assets/${filename}`, import.meta.url), png(light, glyph));
  writeFileSync(new URL(`../assets/${darkFilename}`, import.meta.url), png(dark, glyph));
}
