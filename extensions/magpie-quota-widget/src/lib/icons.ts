import { Color, Icon, type Image, environment } from "@raycast/api";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { extractMagpieIcons, supportsZstd } from "./icon-archive";

const MAGPIE_ICONS_DIR = path.join(os.homedir(), ".config", "magpie", "icons");
const EXTRACTED_ICONS_DIR = path.join(environment.supportPath, "magpie-icons");
const STAMP_PATH = path.join(EXTRACTED_ICONS_DIR, ".stamp.json");

const EXTRACTOR_VERSION = 2;
const RETRY_AFTER_MS = 60_000;

interface BinaryStamp {
  exePath: string;
  size: number;
  mtimeMs: number;
  version: number;
  zstd: boolean;
}

const iconCache = new Map<string, Image.ImageLike>();
let syncedBinaryKey = "";
let retryAfter = 0;
let pending: Promise<void> | undefined;

function findMagpieBinary(): BinaryStamp | undefined {
  const candidates: string[] = [];

  if (process.platform === "win32") {
    const localAppData =
      process.env.LOCALAPPDATA ?? path.join(os.homedir(), "AppData", "Local");
    candidates.push(
      path.join(localAppData, "Programs", "magpie", "magpie.exe"),
    );
    for (const dir of (process.env.PATH ?? "").split(path.delimiter)) {
      if (dir) candidates.push(path.join(dir, "magpie.exe"));
    }
  } else if (process.platform === "darwin") {
    candidates.push(
      "/Applications/Magpie.app/Contents/MacOS/magpie",
      "/Applications/Magpie.app/Contents/MacOS/Magpie",
      path.join(
        os.homedir(),
        "Applications",
        "Magpie.app",
        "Contents",
        "MacOS",
        "magpie",
      ),
      path.join(
        os.homedir(),
        "Applications",
        "Magpie.app",
        "Contents",
        "MacOS",
        "Magpie",
      ),
      "/opt/homebrew/bin/magpie",
      "/usr/local/bin/magpie",
    );
    for (const dir of (process.env.PATH ?? "").split(path.delimiter)) {
      if (dir) candidates.push(path.join(dir, "magpie"));
    }
  } else {
    for (const dir of (process.env.PATH ?? "").split(path.delimiter)) {
      if (dir) candidates.push(path.join(dir, "magpie"));
    }
  }

  for (const candidate of new Set(candidates)) {
    try {
      const stat = fs.statSync(candidate, { throwIfNoEntry: false });
      if (stat?.isFile()) {
        return {
          exePath: fs.realpathSync(candidate),
          size: stat.size,
          mtimeMs: stat.mtimeMs,
          version: EXTRACTOR_VERSION,
          zstd: supportsZstd,
        };
      }
    } catch {
      // Ignore unreadable candidates.
    }
  }
}

async function rebuildIcons(stamp: BinaryStamp, key: string) {
  const fsAsync = fs.promises;
  await fsAsync.mkdir(EXTRACTED_ICONS_DIR, { recursive: true });
  const staging = await fsAsync.mkdtemp(
    path.join(EXTRACTED_ICONS_DIR, ".extract-"),
  );
  try {
    await extractMagpieIcons(stamp.exePath, stamp.size, staging);
    for (const name of await fsAsync.readdir(staging)) {
      await fsAsync.rename(
        path.join(staging, name),
        path.join(EXTRACTED_ICONS_DIR, name),
      );
    }
    // Publish the stamp last. A failed write must not mark a partial cache as current.
    const stagedStamp = path.join(staging, ".stamp.json");
    await fsAsync.writeFile(stagedStamp, key);
    await fsAsync.rename(stagedStamp, STAMP_PATH);
  } finally {
    await fsAsync.rm(staging, { recursive: true, force: true });
  }
}

async function syncIcons() {
  if (Date.now() < retryAfter) return;
  const stamp = findMagpieBinary();
  if (!stamp) {
    retryAfter = Date.now() + RETRY_AFTER_MS;
    return;
  }
  const key = JSON.stringify(stamp);
  if (syncedBinaryKey === key) return;

  try {
    if ((await fs.promises.readFile(STAMP_PATH, "utf8")) === key) {
      syncedBinaryKey = key;
      iconCache.clear();
      return;
    }
  } catch {
    // Missing or unreadable stamp: rebuild from the local executable.
  }

  try {
    await rebuildIcons(stamp, key);
    iconCache.clear();
    syncedBinaryKey = key;
  } catch {
    // Do not keep reopening a locked executable on every refresh.
    retryAfter = Date.now() + RETRY_AFTER_MS;
  }
}

function isMonochromeSvg(filePath: string): boolean {
  try {
    const content = fs.readFileSync(filePath, "utf8");
    return (
      content.includes('fill="#FFFFFF"') &&
      !content.includes("<linearGradient") &&
      !content.includes("<radialGradient")
    );
  } catch {
    return false;
  }
}

function findExtractedIcon(
  iconName: string,
): { fullPath: string; isSvg: boolean } | null {
  const candidates = [
    `${iconName}.svg`,
    `${iconName}.png`,
    `${iconName}-color.svg`,
    `${iconName}-color.png`,
  ];

  for (const filename of candidates) {
    const fullPath = path.join(EXTRACTED_ICONS_DIR, filename);
    if (fs.existsSync(fullPath)) {
      return {
        fullPath,
        isSvg: filename.endsWith(".svg"),
      };
    }
  }
  return null;
}

function embeddedIcon(iconKey: string, providerId: string): Image.ImageLike {
  const cacheKey = JSON.stringify([iconKey, providerId]);
  const cached = iconCache.get(cacheKey);
  if (cached) return cached;
  for (const key of new Set([iconKey, providerId])) {
    if (!/^[\w.-]+$/.test(key)) continue;
    const found = findExtractedIcon(key);
    if (found) {
      const img: Image.ImageLike =
        found.isSvg && isMonochromeSvg(found.fullPath)
          ? {
              source: found.fullPath,
              tintColor: Color.PrimaryText,
              fallback: Icon.Plug,
            }
          : {
              source: found.fullPath,
              fallback: Icon.Plug,
            };
      iconCache.set(cacheKey, img);
      return img;
    }
  }

  iconCache.set(cacheKey, Icon.Plug);
  return Icon.Plug;
}

/** Custom files can appear or disappear independently of the executable. */
export async function resolveProviderIcons(
  providers: { id: string; iconKey?: string }[],
): Promise<Map<string, Image.ImageLike>> {
  const icons = new Map<string, Image.ImageLike>();
  for (const { id, iconKey } of providers) {
    const key = iconKey?.trim();
    if (!key?.startsWith("file:")) continue;
    const filename = key.slice(5);
    if (
      !filename ||
      filename === "." ||
      filename === ".." ||
      path.basename(filename) !== filename
    )
      continue;
    const source = path.join(MAGPIE_ICONS_DIR, filename);
    if (fs.existsSync(source)) icons.set(id, { source, fallback: Icon.Plug });
  }
  const remaining = providers.filter(({ id }) => !icons.has(id));
  if (remaining.length) {
    pending ??= syncIcons().finally(() => {
      pending = undefined;
    });
    await pending;
    for (const { id, iconKey } of remaining) {
      icons.set(id, embeddedIcon(iconKey?.trim() ?? "", id));
    }
  }
  return icons;
}
