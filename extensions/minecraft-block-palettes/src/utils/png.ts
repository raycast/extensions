import { deflateSync, inflateSync } from "node:zlib";

export type RgbaImage = {
  width: number;
  height: number;
  /** Row-major RGBA pixel data, 4 bytes per pixel. */
  data: Uint8Array;
};

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const CHANNELS_BY_COLOR_TYPE: Record<number, number> = {
  0: 1, // Grayscale
  2: 3, // RGB
  3: 1, // Indexed color
  4: 2, // Grayscale + alpha
  6: 4, // RGBA
};

const GRAY_SCALE_BY_BIT_DEPTH: Record<number, number> = { 1: 255, 2: 85, 4: 17, 8: 1 };

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function readUInt32BE(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
}

function crc32(bytes: Uint8Array, start: number, end: number): number {
  let crc = 0xffffffff;
  for (let i = start; i < end; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function paethPredictor(left: number, up: number, upLeft: number): number {
  const estimate = left + up - upLeft;
  const distanceLeft = Math.abs(estimate - left);
  const distanceUp = Math.abs(estimate - up);
  const distanceUpLeft = Math.abs(estimate - upLeft);
  if (distanceLeft <= distanceUp && distanceLeft <= distanceUpLeft) return left;
  if (distanceUp <= distanceUpLeft) return up;
  return upLeft;
}

/**
 * Decodes non-interlaced PNG files (grayscale, RGB, indexed and RGBA, bit depths 1-8) into RGBA pixels.
 * Minecraft block textures are tiny 16x16 pixel-art PNGs in exactly these formats.
 */
export function decodePng(bytes: Uint8Array): RgbaImage {
  if (bytes.length < 8 || !PNG_SIGNATURE.every((value, index) => bytes[index] === value)) {
    throw new Error("Not a PNG file");
  }

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = -1;
  let interlace = 0;
  let palette: Uint8Array | undefined;
  let transparency: Uint8Array | undefined;
  const idatChunks: Uint8Array[] = [];

  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const length = readUInt32BE(bytes, offset);
    const type = String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7]);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > bytes.length) {
      throw new Error("Truncated PNG chunk");
    }

    if (type === "IHDR") {
      width = readUInt32BE(bytes, dataStart);
      height = readUInt32BE(bytes, dataStart + 4);
      bitDepth = bytes[dataStart + 8];
      colorType = bytes[dataStart + 9];
      interlace = bytes[dataStart + 12];
    } else if (type === "PLTE") {
      palette = bytes.subarray(dataStart, dataEnd);
    } else if (type === "tRNS") {
      transparency = bytes.subarray(dataStart, dataEnd);
    } else if (type === "IDAT") {
      idatChunks.push(bytes.subarray(dataStart, dataEnd));
    } else if (type === "IEND") {
      break;
    }

    offset = dataEnd + 4;
  }

  if (!width || !height) {
    throw new Error("PNG is missing its IHDR chunk");
  }
  if (interlace !== 0) {
    throw new Error("Interlaced PNG files are not supported");
  }
  const channels = CHANNELS_BY_COLOR_TYPE[colorType];
  if (!channels) {
    throw new Error(`Unsupported PNG color type: ${colorType}`);
  }
  const grayScale = GRAY_SCALE_BY_BIT_DEPTH[bitDepth];
  if (!grayScale) {
    throw new Error(`Unsupported PNG bit depth: ${bitDepth}`);
  }

  const bitsPerPixel = channels * bitDepth;
  const bytesPerRow = Math.ceil((width * bitsPerPixel) / 8);
  const bytesPerPixel = Math.max(1, Math.ceil(bitsPerPixel / 8));
  const inflated = inflateSync(Buffer.concat(idatChunks.map((chunk) => Buffer.from(chunk))));
  const raw = new Uint8Array(bytesPerRow * height);

  let position = 0;
  for (let y = 0; y < height; y++) {
    const filterType = inflated[position++];
    const rowStart = y * bytesPerRow;
    for (let x = 0; x < bytesPerRow; x++) {
      const value = inflated[position++];
      const left = x >= bytesPerPixel ? raw[rowStart + x - bytesPerPixel] : 0;
      const up = y > 0 ? raw[rowStart + x - bytesPerRow] : 0;
      const upLeft = x >= bytesPerPixel && y > 0 ? raw[rowStart + x - bytesPerRow - bytesPerPixel] : 0;

      let reconstructed: number;
      if (filterType === 0) {
        reconstructed = value;
      } else if (filterType === 1) {
        reconstructed = value + left;
      } else if (filterType === 2) {
        reconstructed = value + up;
      } else if (filterType === 3) {
        reconstructed = value + ((left + up) >> 1);
      } else if (filterType === 4) {
        reconstructed = value + paethPredictor(left, up, upLeft);
      } else {
        throw new Error(`Unsupported PNG filter type: ${filterType}`);
      }
      raw[rowStart + x] = reconstructed & 0xff;
    }
  }

  const data = new Uint8Array(width * height * 4);
  const paletteSize = palette ? Math.floor(palette.length / 3) : 0;

  for (let y = 0; y < height; y++) {
    const rowStart = y * bytesPerRow;
    for (let x = 0; x < width; x++) {
      const destination = (y * width + x) * 4;

      if (colorType === 3) {
        const bitOffset = x * bitDepth;
        const byte = raw[rowStart + (bitOffset >> 3)];
        const index = (byte >> (8 - bitDepth - (bitOffset & 7))) & ((1 << bitDepth) - 1);
        if (!palette || index >= paletteSize) {
          throw new Error("PNG palette index out of range");
        }
        data[destination] = palette[index * 3];
        data[destination + 1] = palette[index * 3 + 1];
        data[destination + 2] = palette[index * 3 + 2];
        data[destination + 3] = transparency && index < transparency.length ? transparency[index] : 255;
      } else if (bitDepth === 8) {
        const source = rowStart + x * channels;
        if (colorType === 0) {
          const gray = raw[source];
          data[destination] = gray;
          data[destination + 1] = gray;
          data[destination + 2] = gray;
          data[destination + 3] = 255;
        } else if (colorType === 2) {
          data[destination] = raw[source];
          data[destination + 1] = raw[source + 1];
          data[destination + 2] = raw[source + 2];
          data[destination + 3] = 255;
        } else if (colorType === 4) {
          const gray = raw[source];
          data[destination] = gray;
          data[destination + 1] = gray;
          data[destination + 2] = gray;
          data[destination + 3] = raw[source + 1];
        } else {
          data[destination] = raw[source];
          data[destination + 1] = raw[source + 1];
          data[destination + 2] = raw[source + 2];
          data[destination + 3] = raw[source + 3];
        }
      } else {
        // Low bit depth grayscale
        const bitOffset = x * bitDepth;
        const byte = raw[rowStart + (bitOffset >> 3)];
        const gray = ((byte >> (8 - bitDepth - (bitOffset & 7))) & ((1 << bitDepth) - 1)) * grayScale;
        data[destination] = gray;
        data[destination + 1] = gray;
        data[destination + 2] = gray;
        data[destination + 3] = 255;
      }
    }
  }

  return { width, height, data };
}

function createChunk(type: string, data: Uint8Array): Buffer {
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  chunk.write(type, 4, 4, "ascii");
  Buffer.from(data.buffer, data.byteOffset, data.length).copy(chunk, 8);
  chunk.writeUInt32BE(crc32(chunk, 4, 8 + data.length), 8 + data.length);
  return chunk;
}

/** Encodes RGBA pixels as an 8-bit RGBA PNG, using the Sub filter which suits upscaled pixel art well. */
export function encodePng(image: RgbaImage): Buffer {
  const { width, height, data } = image;
  const stride = width * 4;
  const filtered = Buffer.alloc((stride + 1) * height);

  for (let y = 0; y < height; y++) {
    const outputStart = y * (stride + 1);
    const inputStart = y * stride;
    filtered[outputStart] = 1; // Sub filter
    for (let x = 0; x < stride; x++) {
      const value = data[inputStart + x];
      const left = x >= 4 ? data[inputStart + x - 4] : 0;
      filtered[outputStart + 1 + x] = (value - left) & 0xff;
    }
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // Bit depth
  header[9] = 6; // RGBA
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;

  return Buffer.concat([
    Buffer.from(PNG_SIGNATURE),
    createChunk("IHDR", header),
    createChunk("IDAT", deflateSync(filtered, { level: 9 })),
    createChunk("IEND", Buffer.alloc(0)),
  ]);
}

/** Scales an image by an integer factor using nearest-neighbor sampling so pixel art stays crisp. */
export function scaleNearest(image: RgbaImage, scale: number): RgbaImage {
  const factor = Math.max(1, Math.floor(scale));
  const width = image.width * factor;
  const height = image.height * factor;
  const data = new Uint8Array(width * height * 4);

  for (let y = 0; y < height; y++) {
    const sourceRow = Math.floor(y / factor) * image.width;
    for (let x = 0; x < width; x++) {
      const source = (sourceRow + Math.floor(x / factor)) * 4;
      const destination = (y * width + x) * 4;
      data[destination] = image.data[source];
      data[destination + 1] = image.data[source + 1];
      data[destination + 2] = image.data[source + 2];
      data[destination + 3] = image.data[source + 3];
    }
  }

  return { width, height, data };
}

export function createSolidImage(width: number, height: number, rgba: [number, number, number, number]): RgbaImage {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = rgba[0];
    data[i + 1] = rgba[1];
    data[i + 2] = rgba[2];
    data[i + 3] = rgba[3];
  }
  return { width, height, data };
}
