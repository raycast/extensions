import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import * as fs from "node:fs/promises";
import path from "node:path";
import { environment } from "@raycast/api";
import { createSolidImage, decodePng, encodePng, scaleNearest, type RgbaImage } from "./png";

export const TEXTURE_BASE_URL = "https://storage.googleapis.com/bp-blocks/blocks";

const PALETTE_COLUMNS = 3;
const PALETTE_ROWS = 2;
const BLOCK_COUNT = PALETTE_COLUMNS * PALETTE_ROWS;
const TEXTURE_SIZE = 16;
// 16x16 texture -> 128x128 tile -> 384x256 palette image. Crisp pixel art for 3:2 grid cells and Retina screens.
const TILE_SCALE = 8;
const TILE_SIZE = TEXTURE_SIZE * TILE_SCALE;
const PALETTE_WIDTH = TILE_SIZE * PALETTE_COLUMNS;
const PALETTE_HEIGHT = TILE_SIZE * PALETTE_ROWS;
const BLOCK_NAME_PATTERN = /^[a-z0-9_]+$/;
const MAX_CONCURRENT_DOWNLOADS = 16;
const DOWNLOAD_TIMEOUT_MS = 15000;

export function textureUrl(block: string): string {
  return `${TEXTURE_BASE_URL}/${encodeURIComponent(block)}.png`;
}

const texturesPath = () => path.join(environment.supportPath, "textures");
const palettesPath = () => path.join(environment.supportPath, "palettes");

let directoriesPromise: Promise<void> | null = null;

function ensureDirectories(): Promise<void> {
  if (!directoriesPromise) {
    directoriesPromise = Promise.all([
      fs.mkdir(texturesPath(), { recursive: true }),
      fs.mkdir(palettesPath(), { recursive: true }),
    ])
      .then(() => undefined)
      .catch((error) => {
        directoriesPromise = null;
        throw error;
      });
  }
  return directoriesPromise;
}

let activeDownloads = 0;
const downloadQueue: (() => void)[] = [];

/** Writes a file, recreating its directory first if it was removed while the command was running. */
async function writeFileEnsuringDirectory(filePath: string, data: Uint8Array): Promise<void> {
  try {
    await fs.writeFile(filePath, data);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, data);
  }
}

async function withDownloadSlot<T>(task: () => Promise<T>): Promise<T> {
  if (activeDownloads >= MAX_CONCURRENT_DOWNLOADS) {
    await new Promise<void>((resolve) => downloadQueue.push(resolve));
  }
  activeDownloads++;
  try {
    return await task();
  } finally {
    activeDownloads--;
    downloadQueue.shift()?.();
  }
}

let missingTextureTile: RgbaImage | null = null;

/** Minecraft-style magenta/black checker used when a block texture cannot be loaded. */
function getMissingTextureTile(): RgbaImage {
  if (!missingTextureTile) {
    const image = createSolidImage(TEXTURE_SIZE, TEXTURE_SIZE, [0, 0, 0, 255]);
    for (let y = 0; y < TEXTURE_SIZE; y++) {
      for (let x = 0; x < TEXTURE_SIZE; x++) {
        if ((Math.floor(x / 4) + Math.floor(y / 4)) % 2 === 0) {
          const index = (y * TEXTURE_SIZE + x) * 4;
          image.data[index] = 0xf8;
          image.data[index + 1] = 0x00;
          image.data[index + 2] = 0xf8;
          image.data[index + 3] = 255;
        }
      }
    }
    missingTextureTile = scaleNearest(image, TILE_SCALE);
  }
  return missingTextureTile;
}

const textureCache = new Map<string, Promise<RgbaImage>>();

function loadTexture(block: string): Promise<RgbaImage> {
  const cached = textureCache.get(block);
  if (cached) {
    return cached;
  }
  const pending = loadTextureUncached(block).catch((error) => {
    textureCache.delete(block);
    console.error(`Failed to load texture for "${block}"`, error);
    return getMissingTextureTile();
  });
  textureCache.set(block, pending);
  return pending;
}

async function loadTextureUncached(block: string): Promise<RgbaImage> {
  if (!BLOCK_NAME_PATTERN.test(block)) {
    throw new Error(`Invalid block name: ${block}`);
  }
  await ensureDirectories();
  const filePath = path.join(texturesPath(), `${block}.png`);

  let bytes: Uint8Array | undefined;
  try {
    bytes = await fs.readFile(filePath);
  } catch {
    // Not cached on disk yet.
  }

  let decoded: RgbaImage | undefined;
  if (bytes) {
    try {
      decoded = decodePng(bytes);
    } catch {
      decoded = undefined;
    }
  }

  if (!decoded) {
    const downloaded = await withDownloadSlot(async () => {
      const response = await fetch(textureUrl(block), { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
      if (!response.ok) {
        throw new Error(`Texture request failed with status ${response.status}`);
      }
      return new Uint8Array(await response.arrayBuffer());
    });
    decoded = decodePng(downloaded);
    await writeFileEnsuringDirectory(filePath, downloaded).catch(() => undefined);
  }

  const scale = Math.max(1, Math.floor(TILE_SIZE / Math.max(decoded.width, decoded.height)));
  return scaleNearest(decoded, scale);
}

export function getPaletteImageKey(blocks: readonly string[]): string {
  return createHash("sha1").update(blocks.join("|")).digest("hex").slice(0, 20);
}

export function getPaletteImagePath(blocks: readonly string[]): string {
  return path.join(palettesPath(), `palette-${getPaletteImageKey(blocks)}.png`);
}

/** Returns the cached palette image path if it was already composed, so Grid items render without a flash. */
export function getCachedPaletteImage(blocks: readonly string[]): string | undefined {
  if (blocks.length !== BLOCK_COUNT) {
    return undefined;
  }
  const filePath = getPaletteImagePath(blocks);
  return existsSync(filePath) ? filePath : undefined;
}

const paletteCache = new Map<string, Promise<string>>();

/**
 * Builds (or reuses) a 3x2 mosaic of the six block textures for a palette and returns the local PNG path.
 * Results are cached in memory and on disk, keyed by the block combination.
 */
export function composePaletteImage(blocks: readonly string[]): Promise<string> {
  if (blocks.length !== BLOCK_COUNT) {
    return Promise.reject(new Error(`A palette needs exactly ${BLOCK_COUNT} blocks`));
  }
  const key = getPaletteImageKey(blocks);
  const cached = paletteCache.get(key);
  if (cached) {
    return cached;
  }
  const pending = buildPaletteImage(blocks, key).catch((error) => {
    paletteCache.delete(key);
    throw error;
  });
  paletteCache.set(key, pending);
  return pending;
}

async function buildPaletteImage(blocks: readonly string[], key: string): Promise<string> {
  await ensureDirectories();
  const filePath = path.join(palettesPath(), `palette-${key}.png`);
  if (existsSync(filePath)) {
    return filePath;
  }

  const tiles = await Promise.all(blocks.map((block) => loadTexture(block)));
  const data = new Uint8Array(PALETTE_WIDTH * PALETTE_HEIGHT * 4);

  tiles.forEach((tile, index) => {
    const column = index % PALETTE_COLUMNS;
    const row = Math.floor(index / PALETTE_COLUMNS);
    const offsetX = column * TILE_SIZE;
    const offsetY = row * TILE_SIZE;
    const copyWidth = Math.min(tile.width, TILE_SIZE);
    const copyHeight = Math.min(tile.height, TILE_SIZE);
    for (let y = 0; y < copyHeight; y++) {
      const sourceStart = y * tile.width * 4;
      const destinationStart = ((offsetY + y) * PALETTE_WIDTH + offsetX) * 4;
      data.set(tile.data.subarray(sourceStart, sourceStart + copyWidth * 4), destinationStart);
    }
  });

  const png = encodePng({ width: PALETTE_WIDTH, height: PALETTE_HEIGHT, data });
  await writeFileEnsuringDirectory(filePath, png);
  return filePath;
}
