import fs from "node:fs/promises";
import path from "node:path";
import { getSelectedFinderItems } from "@raycast/api";
import {
  getEffectiveScales,
  type ImageInfo,
  MODE_POLICIES,
  type ModePolicy,
  normalizeMode,
  parseImageDimensions,
  readImageInfo,
  type UpscaleMode,
} from "bulk-image-upscaler";

export type TargetPresetKey = "4k" | "8k" | "print16x20";

export const TARGET_OPTIONS: ReadonlyArray<{
  value: TargetPresetKey;
  title: string;
  longEdge: number;
}> = [
  { value: "4k", title: "4K (3840 px)", longEdge: 3840 },
  { value: "8k", title: "8K (7680 px)", longEdge: 7680 },
  {
    value: "print16x20",
    title: "Print 16x20 @ 300 DPI (6000 px)",
    longEdge: 6000,
  },
];

export const SITE_URLS = {
  home: "https://www.bulkimageupscaler.com/",
  fourK: "https://www.bulkimageupscaler.com/4k-image-upscaler",
  resolutionScaler: "https://www.bulkimageupscaler.com/resolution-scaler",
  pricing: "https://www.bulkimageupscaler.com/pricing",
  dashboard: "https://www.bulkimageupscaler.com/dashboard",
} as const;

const SUPPORTED_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp"]);

export interface LoadedImageEntry {
  filePath: string;
  fileName: string;
  info: ImageInfo | null;
  error: string | null;
}

export function isSupportedImageFile(filePath: string): boolean {
  return SUPPORTED_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

export function getModePoliciesList(): ModePolicy[] {
  return Object.values(MODE_POLICIES).map((policy) =>
    policy.modeCode === "standard"
      ? { ...policy, creditHint: "1+ cr" }
      : policy,
  );
}

export function getModePolicy(mode: UpscaleMode): ModePolicy {
  const policy = MODE_POLICIES[mode];
  return mode === "standard" ? { ...policy, creditHint: "1+ cr" } : policy;
}

export function safeNormalizeMode(mode?: string): UpscaleMode {
  try {
    return normalizeMode(mode ?? "standard");
  } catch {
    return "standard";
  }
}

export function safeNormalizeTarget(target?: string): TargetPresetKey {
  if (target === "4k" || target === "8k" || target === "print16x20") {
    return target;
  }
  return "4k";
}

export function formatScalePolicy(policy: ModePolicy): string {
  if (policy.scaleSelectionType === "none") {
    return "Auto (no scale)";
  }
  if (policy.scaleSelectionType === "discrete" && policy.allowedScales) {
    return `${policy.allowedScales.map((s) => `${s}x`).join(", ")} (default ${policy.defaultScale}x)`;
  }
  return `${policy.minScale}x–${policy.maxScale}x (default ${policy.defaultScale}x)`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getAvailableScalesForMode(
  mode: UpscaleMode,
  images: readonly ImageInfo[],
): number[] {
  const policy = MODE_POLICIES[mode];
  if (policy.scaleSelectionType === "none") {
    return [];
  }
  return getEffectiveScales(policy, images);
}

export function resolveOutputDirectory(
  filePaths: readonly string[],
  customDirs: readonly string[] | undefined,
  defaultSubfolder: string | undefined,
): string {
  const custom = customDirs?.[0]?.trim();
  if (custom) {
    return custom;
  }
  const subfolder = (defaultSubfolder || "upscaled").trim() || "upscaled";
  const firstFile = filePaths[0];
  const baseDir = firstFile ? path.dirname(firstFile) : process.cwd();
  return path.join(baseDir, subfolder);
}

async function expandTopLevelPaths(
  rawPaths: readonly string[],
): Promise<string[]> {
  const result: string[] = [];
  const seen = new Set<string>();

  for (const rawPath of rawPaths) {
    try {
      const stat = await fs.stat(rawPath);
      if (stat.isFile()) {
        if (isSupportedImageFile(rawPath) && !seen.has(rawPath)) {
          seen.add(rawPath);
          result.push(rawPath);
        }
      } else if (stat.isDirectory()) {
        const entries = await fs.readdir(rawPath, { withFileTypes: true });
        entries.sort((a, b) => a.name.localeCompare(b.name));
        for (const entry of entries) {
          if (!entry.isFile()) {
            continue;
          }
          const fullPath = path.join(rawPath, entry.name);
          if (isSupportedImageFile(fullPath) && !seen.has(fullPath)) {
            seen.add(fullPath);
            result.push(fullPath);
          }
        }
      }
    } catch {
      // Ignore inaccessible or deleted paths gracefully.
    }
  }

  return result;
}

const HEADER_PROBE_BYTES = 65536;

async function readImageHeaderInfo(filePath: string): Promise<ImageInfo> {
  const handle = await fs.open(filePath, "r");
  try {
    const fileStats = await handle.stat();
    const probeSize = Math.min(fileStats.size, HEADER_PROBE_BYTES);
    const buffer = Buffer.allocUnsafe(probeSize);
    const { bytesRead } = await handle.read(buffer, 0, probeSize, 0);
    const parsed = parseImageDimensions(buffer.subarray(0, bytesRead));
    if (parsed) {
      return {
        filePath,
        fileName: path.basename(filePath),
        mimeType: parsed.mimeType,
        fileSize: fileStats.size,
        width: parsed.width,
        height: parsed.height,
      };
    }
  } finally {
    await handle.close();
  }

  // Fallback for JPEGs with large EXIF/XMP headers (> 64 KB before SOF marker)
  return readImageInfo(filePath);
}

const MAX_CONCURRENT_HEADER_READS = 16;

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function runWorker(): Promise<void> {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex;
      nextIndex += 1;
      results[currentIndex] = await worker(items[currentIndex], currentIndex);
    }
  }

  const workerCount = Math.min(concurrency, items.length);
  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return results;
}

export async function loadImageEntriesFromPaths(
  rawPaths: readonly string[],
): Promise<LoadedImageEntry[]> {
  const imagePaths = await expandTopLevelPaths(rawPaths);

  return mapWithConcurrency(
    imagePaths,
    MAX_CONCURRENT_HEADER_READS,
    async (filePath): Promise<LoadedImageEntry> => {
      const fileName = path.basename(filePath);
      try {
        const info = await readImageHeaderInfo(filePath);
        return { filePath, fileName, info, error: null };
      } catch (error) {
        return {
          filePath,
          fileName,
          info: null,
          error:
            error instanceof Error
              ? error.message
              : "Unable to parse image header.",
        };
      }
    },
  );
}

export async function loadSelectedFinderImages(): Promise<LoadedImageEntry[]> {
  let finderItems: Array<{ path: string }> = [];
  try {
    finderItems = await getSelectedFinderItems();
  } catch {
    return [];
  }

  if (finderItems.length === 0) {
    return [];
  }

  return loadImageEntriesFromPaths(finderItems.map((item) => item.path));
}
