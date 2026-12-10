import { Color, Icon, Image, environment } from "@raycast/api";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";

const MAGPIE_ICONS_DIR = path.join(os.homedir(), ".config", "magpie", "icons");
const EXTRACTED_ICONS_DIR = path.join(environment.supportPath, "magpie-icons");
const STAMP_PATH = path.join(EXTRACTED_ICONS_DIR, ".stamp.json");

const EOCD_SIG = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
const CD_SIG = 0x02014b50;
const TAIL_SCAN_BYTES = 24 * 1024 * 1024;

interface BinaryStamp {
  exePath: string;
  size: number;
  mtimeMs: number;
}

const iconCache = new Map<string, Image.ImageLike>();
let syncedBinaryKey = "";

function findMagpieBinary(): string | null {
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

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return fs.realpathSync(candidate);
      }
    } catch {
      // Ignore unreadable candidates.
    }
  }

  return null;
}

function normalizeSvg(content: string): string {
  let out = content;
  if (out.includes("1em")) {
    out = out
      .replace(/width="1em"/g, 'width="64"')
      .replace(/height="1em"/g, 'height="64"');
  }
  if (!/viewBox=/i.test(out)) {
    const wm = out.match(/width="([0-9.]+)"/);
    const hm = out.match(/height="([0-9.]+)"/);
    if (wm && hm) {
      out = out.replace(
        "<svg ",
        `<svg viewBox="0 0 ${Math.ceil(Number(wm[1]))} ${Math.ceil(Number(hm[1]))}" `,
      );
    }
  }
  if (out.includes("currentColor")) {
    out = out.replace(/currentColor/g, "#FFFFFF");
  }
  return out;
}

function extractIconsFromBuffer(buf: Buffer, outDir: string): number {
  let extracted = 0;
  let pos = 0;

  while (true) {
    pos = buf.indexOf(EOCD_SIG, pos);
    if (pos === -1 || pos + 22 > buf.length) break;

    const cdSize = buf.readUInt32LE(pos + 12);
    const cdOffset = buf.readUInt32LE(pos + 16);
    const zipStart = pos - cdSize - cdOffset;

    if (
      zipStart >= 0 &&
      zipStart + cdOffset + 4 <= buf.length &&
      buf.readUInt32LE(zipStart + cdOffset) === CD_SIG
    ) {
      let ptr = zipStart + cdOffset;
      const cdEnd = Math.min(buf.length, ptr + cdSize);

      while (ptr + 46 <= cdEnd && buf.readUInt32LE(ptr) === CD_SIG) {
        const method = buf.readUInt16LE(ptr + 10);
        const compSize = buf.readUInt32LE(ptr + 20);
        const nameLen = buf.readUInt16LE(ptr + 28);
        const extraLen = buf.readUInt16LE(ptr + 30);
        const commentLen = buf.readUInt16LE(ptr + 32);
        const localOffset = buf.readUInt32LE(ptr + 42);
        const name = buf
          .subarray(ptr + 46, ptr + 46 + nameLen)
          .toString("utf8");

        if (name.startsWith("assets/icons/") && !name.endsWith("/")) {
          const lh = zipStart + localOffset;
          if (lh + 30 <= buf.length) {
            const lhNameLen = buf.readUInt16LE(lh + 26);
            const lhExtraLen = buf.readUInt16LE(lh + 28);
            const dataStart = lh + 30 + lhNameLen + lhExtraLen;
            if (dataStart + compSize <= buf.length) {
              const compData = buf.subarray(dataStart, dataStart + compSize);
              const raw =
                method === 0
                  ? compData
                  : method === 8
                    ? zlib.inflateRawSync(compData)
                    : null;
              if (raw) {
                const base = path.basename(name);
                const dest = path.join(outDir, base);
                if (base.endsWith(".svg")) {
                  fs.writeFileSync(
                    dest,
                    normalizeSvg(raw.toString("utf8")),
                    "utf8",
                  );
                } else {
                  fs.writeFileSync(dest, raw);
                }
                extracted++;
              }
            }
          }
        }

        ptr += 46 + nameLen + extraLen + commentLen;
      }
    }

    pos += 4;
  }

  return extracted;
}

function ensureMagpieIconsExtracted(): void {
  const exePath = findMagpieBinary();
  if (!exePath) return;

  let stat: fs.Stats;
  try {
    stat = fs.statSync(exePath);
  } catch {
    return;
  }

  const key = `${exePath}|${stat.size}|${stat.mtimeMs}`;
  if (syncedBinaryKey === key) return;

  try {
    if (fs.existsSync(STAMP_PATH)) {
      const existing = JSON.parse(
        fs.readFileSync(STAMP_PATH, "utf8"),
      ) as Partial<BinaryStamp>;
      if (
        existing.exePath === exePath &&
        existing.size === stat.size &&
        existing.mtimeMs === stat.mtimeMs
      ) {
        syncedBinaryKey = key;
        return;
      }
    }
  } catch {
    // Re-extract if stamp is corrupt.
  }

  try {
    fs.mkdirSync(EXTRACTED_ICONS_DIR, { recursive: true });

    // Fast path: Magpie's embedded asset zip lives near the end of the binary.
    const tailSize = Math.min(stat.size, TAIL_SCAN_BYTES);
    const tailOffset = stat.size - tailSize;
    const fd = fs.openSync(exePath, "r");
    let count = 0;
    try {
      const tailBuf = Buffer.alloc(tailSize);
      fs.readSync(fd, tailBuf, 0, tailSize, tailOffset);
      count = extractIconsFromBuffer(tailBuf, EXTRACTED_ICONS_DIR);

      // Fallback: if a future Magpie build places the zip earlier, scan full binary once.
      if (count === 0 && tailOffset > 0) {
        const fullBuf = Buffer.alloc(stat.size);
        fs.readSync(fd, fullBuf, 0, stat.size, 0);
        count = extractIconsFromBuffer(fullBuf, EXTRACTED_ICONS_DIR);
      }
    } finally {
      fs.closeSync(fd);
    }

    if (count > 0) {
      const stamp: BinaryStamp = {
        exePath,
        size: stat.size,
        mtimeMs: stat.mtimeMs,
      };
      fs.writeFileSync(STAMP_PATH, JSON.stringify(stamp), "utf8");
      iconCache.clear();
    }
    syncedBinaryKey = key;
  } catch {
    // Fall back gracefully if binary cannot be read.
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

export function resolveProviderIcon(
  iconKey?: string,
  providerId?: string,
): Image.ImageLike {
  ensureMagpieIconsExtracted();

  const cacheKey = `${iconKey ?? ""}|${providerId ?? ""}`;
  const cached = iconCache.get(cacheKey);
  if (cached) return cached;

  const trimmed = (iconKey ?? "").trim();

  // 1. Magpie custom cached icon: "file:<hash>.<ext>"
  if (trimmed.startsWith("file:")) {
    const filename = path.basename(trimmed.slice(5));
    const localPath = path.join(MAGPIE_ICONS_DIR, filename);
    if (fs.existsSync(localPath)) {
      const img: Image.ImageLike = {
        source: localPath,
        fallback: Icon.Plug,
      };
      iconCache.set(cacheKey, img);
      return img;
    }
  }

  // 2. Icons extracted dynamically from the locally installed Magpie binary
  const lookupKeys = [trimmed, (providerId ?? "").trim()].filter(Boolean);
  for (const key of lookupKeys) {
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

  // 3. Remote fallback if Magpie binary is installed in a non-standard location
  if (trimmed && !trimmed.startsWith("file:")) {
    const img: Image.ImageLike = {
      source: `https://unpkg.com/@lobehub/icons-static-png@latest/dark/${encodeURIComponent(trimmed)}.png`,
      fallback: Icon.Plug,
    };
    iconCache.set(cacheKey, img);
    return img;
  }

  const fallback: Image.ImageLike = Icon.Plug;
  iconCache.set(cacheKey, fallback);
  return fallback;
}
