import { createHash, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export type Sticker = {
  id: string;
  name: string;
  category: string;
  copyImage: string;
  tags?: string;
};

const maxCatalogBytes = 1024 * 1024;
const maxStickerBytes = 256 * 1024;

async function download(url: URL, maxBytes: number) {
  const response = await fetch(url, { signal: AbortSignal.timeout(5000), redirect: "error" });
  if (!response.ok || !response.body) throw new Error(`Download failed (HTTP ${response.status}).`);
  if (Number(response.headers.get("content-length")) > maxBytes) {
    await response.body.cancel();
    throw new Error("Download too large.");
  }

  // Content-Length can be missing or describe the compressed body.
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.byteLength;
    if (bytes > maxBytes) throw new Error("Download too large.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, bytes);
}

export async function loadCatalog(address: string): Promise<Sticker[]> {
  const url = new URL(address);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.username || url.password || !(url.protocol === "https:" || (local && url.protocol === "http:"))) {
    throw new Error("Use HTTPS or a local HTTP server for the sticker catalog.");
  }

  const data = JSON.parse((await download(url, maxCatalogBytes)).toString("utf8"));
  if (!Array.isArray(data) || !data.length) throw new Error("The sticker catalog is empty.");
  return data.map((face) => {
    if (!face || !["id", "name", "category", "copyImage"].every((key) => typeof face[key] === "string" && face[key])) {
      throw new Error("A sticker is missing its name, ID, category or image.");
    }
    const image = new URL(face.copyImage, url);
    if (image.origin !== url.origin || image.username || image.password || !image.pathname.endsWith(".png")) {
      throw new Error("Each sticker must be a PNG on the catalog server.");
    }
    const tags = typeof face.tags === "string" ? face.tags : undefined;
    return { id: face.id, name: face.name, category: face.category, copyImage: image.href, tags };
  });
}

// The catalog builder changes the image URL when a sticker changes.
function cachePath(sticker: Sticker, directory: string) {
  const key = createHash("sha256").update(sticker.copyImage).digest("hex");
  return join(directory, `doistbot-${key}.png`);
}

export function offlineStickers(previous: Sticker[], directory: string) {
  return previous.filter((sticker) => existsSync(cachePath(sticker, directory)));
}

// A paste can start while the grid is still fetching that sticker.
const pending = new Map<string, Promise<string>>();
const previewSuffix = ".grid-8.svg";

// Only a fresh, complete catalog can tell us which files are obsolete.
export async function pruneCache(stickers: Sticker[], directory: string) {
  if (!stickers.length || !existsSync(directory)) return;
  const keep = new Set<string>();
  for (const sticker of stickers) {
    const file = cachePath(sticker, directory);
    keep.add(file);
    keep.add(file + previewSuffix);
  }

  const owned = /^doistbot-[a-f0-9]{64}\.png(?:\.grid-\d+\.svg)?(?:\.[a-f0-9-]{36}\.tmp)?$/;
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (!entry.isFile() || !owned.test(entry.name)) continue;
    const file = join(directory, entry.name);
    if (keep.has(file) || pending.has(file)) continue;
    // Give other running commands time to finish their writes.
    if (file.endsWith(".tmp") && Date.now() - (await stat(file)).mtimeMs < 60 * 60 * 1000) continue;
    await rm(file, { force: true });
  }
}

async function cachedFile(file: string, contents: () => Promise<Buffer | string>) {
  const current = pending.get(file);
  if (current) return current;
  if (existsSync(file)) return file;

  const writing = contents()
    .then(async (data) => {
      await mkdir(dirname(file), { recursive: true });
      // Readers must never see a partial PNG or preview.
      const temporary = `${file}.${randomUUID()}.tmp`;
      try {
        await writeFile(temporary, data, { flag: "wx" });
        await rename(temporary, file);
      } catch (error) {
        await rm(temporary, { force: true });
        throw error;
      }
      return file;
    })
    .finally(() => pending.delete(file));
  pending.set(file, writing);
  return writing;
}

export function stickerFile(sticker: Sticker, directory: string) {
  return cachedFile(cachePath(sticker, directory), () => downloadSticker(sticker));
}

async function downloadSticker(sticker: Sticker) {
  const png = await download(new URL(sticker.copyImage), maxStickerBytes);
  if (
    png.length < 24 ||
    png.toString("hex", 0, 8) !== "89504e470d0a1a0a" ||
    png.readUInt32BE(16) !== 170 ||
    png.readUInt32BE(20) !== 170
  ) {
    throw new Error("Expected a 170 × 170 PNG sticker.");
  }
  return png;
}

// At seven columns Raycast's smallest nonzero inset is 16 pt. Frame the
// unmodified PNG inside a 96 pt square to get an 8 pt inset just for display.
export async function previewFile(sticker: Sticker, directory: string) {
  const file = await stickerFile(sticker, directory);
  const preview = file + previewSuffix;
  return cachedFile(preview, async () => {
    const png = await readFile(file, "base64");
    return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 96 96" width="192" height="192">
  <image x="8" y="8" width="80" height="80" xlink:href="data:image/png;base64,${png}"/>
</svg>`;
  });
}
