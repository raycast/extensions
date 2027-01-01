import { crc32, deflateSync } from "node:zlib";
import type { AMSPreviewRow } from "./ams";

const IMAGE_SIZE = 48;
const ROW_SIZE = 1 + IMAGE_SIZE * 4;
const EMPTY_SLOT_OUTLINE = "767981";
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function pngChunk(type: string, data = Buffer.alloc(0)) {
  const chunk = Buffer.alloc(data.length + 12);
  chunk.writeUInt32BE(data.length);
  chunk.write(type, 4, 4, "ascii");
  data.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, data.length + 8)), data.length + 8);
  return chunk;
}

function coverage(radius: number, distance: number) {
  return Math.min(1, Math.max(0, radius + 0.5 - distance));
}

function getAMSPaletteIcon(colors: (string | undefined)[]) {
  const pixels = Buffer.alloc(IMAGE_SIZE * ROW_SIZE);
  const radius = colors.length === 1 ? 16 : 9;

  // A square accessory holds up to four slots in a two-by-two grid.
  for (const [index, color] of colors.entries()) {
    const rgb = Buffer.from(color?.slice(1) ?? EMPTY_SLOT_OUTLINE, "hex");
    const centerX = colors.length === 1 ? 24 : 12 + (index % 2) * 24;
    const centerY = colors.length <= 2 ? 24 : 12 + Math.floor(index / 2) * 24;

    for (let y = 0; y < IMAGE_SIZE; y++) {
      for (let x = 0; x < IMAGE_SIZE; x++) {
        const distance = Math.hypot(x + 0.5 - centerX, y + 0.5 - centerY);
        const opacity = coverage(radius, distance) - (color ? 0 : coverage(radius - 3, distance));
        if (opacity > 0) {
          const pixel = y * ROW_SIZE + 1 + x * 4;
          rgb.copy(pixels, pixel);
          pixels[pixel + 3] = Math.round(opacity * 255);
        }
      }
    }
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(IMAGE_SIZE, 0);
  header.writeUInt32BE(IMAGE_SIZE, 4);
  header[8] = 8;
  header[9] = 6; // RGBA

  return `data:image/png;base64,${Buffer.concat([
    PNG_SIGNATURE,
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(pixels)),
    pngChunk("IEND"),
  ]).toString("base64")}`;
}

export function getAMSPaletteAccessory({ title, slots }: AMSPreviewRow) {
  return {
    icon: getAMSPaletteIcon(slots.map(({ color }) => color)),
    tooltip: [title, ...slots.map(({ tooltip }) => tooltip)].join("\n"),
  };
}
