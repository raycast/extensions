import { environment } from "@raycast/api";
import { existsSync } from "node:fs";
import { mkdir, readdir, rename, stat, unlink, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { PNG } from "pngjs";
import { apiFetch } from "./http";
import { Item, itemIconUrl } from "./prices";

// Raycast blurs small images when it scales them up, so pixel art is enlarged here instead: nearest-neighbour, by a
// whole-number factor, centred on a fixed-size canvas so every sprite (and the placeholder) takes the same space.
// The canvas is shown at half size to stay sharp on Retina screens. Files are kept on disk, least recently used
// pruned first.
const CANVAS_SIZE = 256;
const MAX_FILES = 500;
const SPRITE_DIR = join(environment.supportPath, "sprites");
const PLACEHOLDER_PATH = join(environment.assetsPath, "sprite-placeholder.png");

const inFlight = new Map<string, Promise<string | null>>();

export function getSprite(item: Item): Promise<string | null> {
  return getPixelSprite(String(item.id), itemIconUrl(item));
}

export function getPixelSprite(key: string, sourceUrl: string): Promise<string | null> {
  if (!inFlight.has(key)) {
    inFlight.set(
      key,
      loadSprite(key, sourceUrl).finally(() => inFlight.delete(key)),
    );
  }
  return inFlight.get(key)!;
}

export function spriteMarkdown(url: string | null | undefined, alt: string): string {
  const size = CANVAS_SIZE / 2;
  return `![${alt.replace(/[[\]]/g, "")}](${url ?? fileUrl(PLACEHOLDER_PATH)}?raycast-width=${size}&raycast-height=${size})`;
}

async function loadSprite(key: string, sourceUrl: string): Promise<string | null> {
  const path = join(SPRITE_DIR, `${key}.png`);
  try {
    if (existsSync(path)) {
      await utimes(path, new Date(), new Date());
    } else {
      const source = Buffer.from(await (await apiFetch(sourceUrl)).arrayBuffer());
      await mkdir(SPRITE_DIR, { recursive: true });
      // Written to a temporary file first so a half-written sprite is never shown.
      const temporary = `${path}.${process.pid}.tmp`;
      await writeFile(temporary, upscale(source));
      await rename(temporary, path);
      prune().catch(() => undefined);
    }
    return fileUrl(path);
  } catch {
    // Callers fall back to the item's standard wiki icon.
    return null;
  }
}

function upscale(source: Buffer): Buffer {
  const src = PNG.sync.read(source);
  const factor = Math.max(1, Math.floor(CANVAS_SIZE / Math.max(src.width, src.height)));
  const out = new PNG({ width: CANVAS_SIZE, height: CANVAS_SIZE });
  const offsetX = Math.floor((CANVAS_SIZE - src.width * factor) / 2);
  const offsetY = Math.floor((CANVAS_SIZE - src.height * factor) / 2);

  for (let y = 0; y < src.height * factor; y++) {
    for (let x = 0; x < src.width * factor; x++) {
      const from = (Math.floor(y / factor) * src.width + Math.floor(x / factor)) * 4;
      const to = ((offsetY + y) * CANVAS_SIZE + offsetX + x) * 4;
      src.data.copy(out.data, to, from, from + 4);
    }
  }
  return PNG.sync.write(out);
}

async function prune(): Promise<void> {
  const names = (await readdir(SPRITE_DIR)).filter((name) => name.endsWith(".png"));
  if (names.length <= MAX_FILES) return;
  const files = await Promise.all(
    names.map(async (name) => ({ path: join(SPRITE_DIR, name), used: (await stat(join(SPRITE_DIR, name))).mtimeMs })),
  );
  files.sort((a, b) => a.used - b.used);
  await Promise.all(files.slice(0, files.length - MAX_FILES).map((file) => unlink(file.path)));
}

function fileUrl(path: string): string {
  return pathToFileURL(path).href;
}
