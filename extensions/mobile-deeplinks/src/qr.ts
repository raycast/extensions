import { createHash } from "node:crypto";
import { access, mkdir, readdir, rm, stat, utimes } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import QRCode from "qrcode";

export const QR_CACHE_MAX_FILES = 30;

export interface GeneratedQrCode {
  filePath: string;
  fileUrl: string;
}

async function pruneQrCache(
  cacheDir: string,
  maxFiles: number,
  keepFilePath: string,
): Promise<void> {
  const entries = await readdir(cacheDir);
  const pngPaths = entries
    .filter((entry) => entry.endsWith(".png"))
    .map((entry) => path.join(cacheDir, entry));

  if (pngPaths.length <= maxFiles) {
    return;
  }

  const withMtime = await Promise.all(
    pngPaths.map(async (entryPath) => {
      try {
        const info = await stat(entryPath);
        return { path: entryPath, mtimeMs: info.mtimeMs };
      } catch {
        return null;
      }
    }),
  );

  const existing = withMtime.filter(
    (item): item is { path: string; mtimeMs: number } => item !== null,
  );
  if (existing.length <= maxFiles) {
    return;
  }

  existing.sort((a, b) => {
    if (a.path === keepFilePath) {
      return -1;
    }
    if (b.path === keepFilePath) {
      return 1;
    }
    return b.mtimeMs - a.mtimeMs;
  });

  const toDelete = existing.slice(maxFiles);
  await Promise.all(
    toDelete.map((entry) => rm(entry.path, { force: true }).catch(() => {})),
  );
}

export async function generateQrPngToPath(
  url: string,
  cacheDir: string,
  size = 220,
  maxFiles = QR_CACHE_MAX_FILES,
): Promise<GeneratedQrCode> {
  await mkdir(cacheDir, { recursive: true });
  const hash = createHash("sha256")
    .update(`${size}:${url}`)
    .digest("hex")
    .slice(0, 24);
  const filePath = path.join(cacheDir, `qr-${size}-${hash}.png`);

  let exists = false;
  try {
    await access(filePath);
    exists = true;
  } catch {
    exists = false;
  }

  if (exists) {
    const now = new Date();
    await utimes(filePath, now, now).catch(() => {});
  } else {
    await QRCode.toFile(filePath, url, {
      type: "png",
      width: size,
      margin: 3,
      errorCorrectionLevel: "M",
      color: {
        dark: "#000000",
        light: "#ffffff",
      },
    });
  }

  await pruneQrCache(cacheDir, maxFiles, filePath);

  return {
    filePath,
    fileUrl: pathToFileURL(filePath).href,
  };
}
