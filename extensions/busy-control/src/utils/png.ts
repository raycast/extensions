import { crc32, deflateSync } from "node:zlib";

/** sips copies EXIF and XMP, including the old rotation and potentially GPS coordinates. */
export function stripPhotoMetadata(png: Buffer): Buffer {
  const parts = [png.subarray(0, 8)];
  for (let offset = 8; offset < png.length;) {
    const end = offset + 12 + png.readUInt32BE(offset);
    const type = png.toString("ascii", offset + 4, offset + 8);
    if (!["eXIf", "iTXt", "tEXt", "zTXt"].includes(type)) parts.push(png.subarray(offset, end));
    offset = end;
  }
  return Buffer.concat(parts);
}

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const result = Buffer.alloc(body.length + 8);
  result.writeUInt32BE(data.length, 0);
  body.copy(result, 4);
  result.writeUInt32BE(crc32(body), body.length + 4);
  return result;
}

/** Enlarges a BGR frame to a PNG in which each device pixel looks like an LED. */
export function frameToPng(pixels: Buffer, width = 72, height = 16, scale = 10): Buffer {
  const stride = width * scale * 3 + 1;
  const raw = Buffer.alloc(stride * height * scale);
  for (let y = 0; y < height * scale; y++) {
    for (let x = 0; x < width * scale; x++) {
      const isGap = x % scale === 0 || y % scale === 0;
      const source = (Math.floor(y / scale) * width + Math.floor(x / scale)) * 3;
      const target = y * stride + 1 + x * 3;
      for (let channel = 0; channel < 3; channel++) {
        raw[target + channel] = isGap ? 8 : Math.max(20, pixels[source + 2 - channel]);
      }
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width * scale, 0);
  header.writeUInt32BE(height * scale, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
