import { runAppleScript } from "@raycast/utils";
import { execFile, spawn } from "node:child_process";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { promisify } from "node:util";
import { CATEGORY_META, CATEGORY_ORDER, StorageCategory, StorageCategoryId, VolumeSummary } from "./types";

const execFileAsync = promisify(execFile);

interface FoundationVolumeInfo {
  name?: string;
  total?: number;
  avail?: number;
  important?: number;
  fs?: string;
}

interface ApfsVolumeEntry {
  Name?: string;
  Roles?: string[];
  CapacityInUse?: number;
  MountPoint?: string;
}

interface ApfsContainerEntry {
  ContainerReference?: string;
  CapacityCeiling?: number;
  CapacityFree?: number;
  Volumes?: ApfsVolumeEntry[];
}

interface ApfsListJson {
  Containers?: ApfsContainerEntry[];
}

interface DiskutilInfoJson {
  APFSContainerReference?: string;
  ParentWholeDisk?: string;
}

const JXA_VOLUME_SCRIPT = `
ObjC.import("Foundation");
const url = $.NSURL.fileURLWithPath("/");
const keys = $([
  $.NSURLVolumeNameKey,
  $.NSURLVolumeTotalCapacityKey,
  $.NSURLVolumeAvailableCapacityKey,
  $.NSURLVolumeAvailableCapacityForImportantUsageKey,
  $.NSURLVolumeLocalizedFormatDescriptionKey
]);
const res = url.resourceValuesForKeysError(keys, null);
const dict = ObjC.deepUnwrap(res);
JSON.stringify({
  name: dict.NSURLVolumeNameKey,
  total: dict.NSURLVolumeTotalCapacityKey,
  avail: dict.NSURLVolumeAvailableCapacityKey,
  important: dict.NSURLVolumeAvailableCapacityForImportantUsageKey,
  fs: dict.NSURLVolumeLocalizedFormatDescriptionKey
});
`;

const OS_APFS_ROLES = new Set(["System", "Preboot", "Recovery", "Update", "VM"]);

const EXCLUDED_HOME_DIRS = new Set([
  "Documents",
  "Desktop",
  "Downloads",
  "Applications",
  "Library",
  "Pictures",
  "Music",
  "Movies",
  "Public",
]);

async function queryFoundationVolumeInfo(): Promise<FoundationVolumeInfo | null> {
  try {
    const stdout = await runAppleScript(JXA_VOLUME_SCRIPT, [], {
      language: "JavaScript",
      humanReadableOutput: false,
      timeout: 4000,
    });
    const first = JSON.parse(stdout.trim()) as unknown;
    const parsed = (typeof first === "string" ? JSON.parse(first) : first) as FoundationVolumeInfo;
    return parsed;
  } catch {
    return null;
  }
}

async function runDiskutilPlistJson<T>(args: string[], timeoutMs = 5000): Promise<T | null> {
  return new Promise((resolve) => {
    const diskutil = spawn("diskutil", args);
    const plutil = spawn("plutil", ["-convert", "json", "-o", "-", "-"]);

    let settled = false;
    let jsonStdout = "";

    const finish = (result: T | null) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };

    const timer = setTimeout(() => {
      diskutil.kill("SIGKILL");
      plutil.kill("SIGKILL");
      finish(null);
    }, timeoutMs);

    diskutil.stdout.pipe(plutil.stdin);
    diskutil.on("error", () => finish(null));
    plutil.on("error", () => finish(null));
    diskutil.on("close", (code) => {
      if (code !== 0) {
        plutil.stdin.end();
      }
    });

    plutil.stdout.on("data", (chunk: Buffer) => {
      jsonStdout += chunk.toString("utf8");
    });

    plutil.on("close", (code) => {
      if (code !== 0 || !jsonStdout.trim()) {
        finish(null);
        return;
      }
      try {
        finish(JSON.parse(jsonStdout) as T);
      } catch {
        finish(null);
      }
    });
  });
}

function queryApfsContainerList(): Promise<ApfsListJson | null> {
  return runDiskutilPlistJson<ApfsListJson>(["apfs", "list", "-plist"]);
}

function queryRootDiskInfo(): Promise<DiskutilInfoJson | null> {
  return runDiskutilPlistJson<DiskutilInfoJson>(["info", "-plist", "/"]);
}

export function extractRootContainerStats(
  apfs: ApfsListJson | null,
  rootContainerRef?: string,
): {
  osBytes: number;
  containerName?: string;
  containerSize?: number;
  containerFree?: number;
} {
  if (!apfs?.Containers?.length) {
    return { osBytes: 0 };
  }

  const rootContainer =
    (rootContainerRef ? apfs.Containers.find((c) => c.ContainerReference === rootContainerRef) : undefined) ??
    apfs.Containers.find((container) =>
      (container.Volumes ?? []).some((v) => v.MountPoint === "/" || v.MountPoint === "/System/Volumes/Data"),
    ) ??
    apfs.Containers.find((container) => {
      const volumes = container.Volumes ?? [];
      const hasSystem = volumes.some((v) => v.Roles?.includes("System"));
      const hasData = volumes.some((v) => v.Roles?.includes("Data"));
      return hasSystem && hasData;
    });

  if (!rootContainer) {
    return { osBytes: 0 };
  }

  let osBytes = 0;
  let systemName: string | undefined;

  for (const vol of rootContainer.Volumes ?? []) {
    const roles = vol.Roles ?? [];
    if (roles.includes("System") && vol.Name) {
      systemName = vol.Name;
    }
    if (roles.some((role) => OS_APFS_ROLES.has(role))) {
      osBytes += Number(vol.CapacityInUse ?? 0);
    }
  }

  return {
    osBytes: Math.max(0, osBytes),
    containerName: systemName,
    containerSize: rootContainer.CapacityCeiling,
    containerFree: rootContainer.CapacityFree,
  };
}

export async function getMacVolumeAndOsSummary(): Promise<{ volume: VolumeSummary; osBytes: number }> {
  const [foundation, apfs, rootDiskInfo, statfs] = await Promise.all([
    queryFoundationVolumeInfo(),
    queryApfsContainerList(),
    queryRootDiskInfo(),
    fs.statfs("/").catch(() => null),
  ]);

  const rootContainerRef = rootDiskInfo?.APFSContainerReference || rootDiskInfo?.ParentWholeDisk;
  const apfsStats = extractRootContainerStats(apfs, rootContainerRef);

  const statfsTotal = statfs ? Number(statfs.blocks) * Number(statfs.bsize) : 0;
  const statfsFree = statfs ? Number(statfs.bavail) * Number(statfs.bsize) : 0;

  const totalBytes =
    foundation?.total && foundation.total > 0
      ? foundation.total
      : apfsStats.containerSize && apfsStats.containerSize > 0
        ? apfsStats.containerSize
        : statfsTotal;

  const rawFreeBytes =
    foundation?.avail !== undefined && foundation.avail >= 0
      ? foundation.avail
      : apfsStats.containerFree !== undefined && apfsStats.containerFree >= 0
        ? apfsStats.containerFree
        : statfsFree;

  const availableBytes =
    foundation?.important !== undefined && foundation.important > 0 ? foundation.important : rawFreeBytes;

  const usedBytes = Math.max(0, totalBytes - availableBytes);
  const purgeableBytes = Math.max(0, availableBytes - rawFreeBytes);

  const volume: VolumeSummary = {
    id: "macintosh-hd",
    name: foundation?.name || apfsStats.containerName || "Macintosh HD",
    mountPoint: "/",
    filesystem: foundation?.fs || "APFS",
    totalBytes,
    usedBytes,
    availableBytes,
    rawFreeBytes,
    purgeableBytes,
  };

  return {
    volume,
    osBytes: apfsStats.osBytes,
  };
}

async function getRootDeviceIds(): Promise<Set<number>> {
  const devs = new Set<number>();
  const roots = ["/", "/System/Volumes/Data"];
  const stats = await Promise.all(roots.map((rootPath) => fs.stat(rootPath).catch(() => null)));
  for (const stat of stats) {
    if (stat) {
      devs.add(stat.dev);
    }
  }
  return devs;
}

async function filterExistingPaths(paths: string[], allowedDevs?: Set<number>): Promise<string[]> {
  const checks = await Promise.all(
    paths.map(async (targetPath) => {
      try {
        await fs.access(targetPath);
        if (allowedDevs && allowedDevs.size > 0) {
          const [lstat, stat] = await Promise.all([fs.lstat(targetPath), fs.stat(targetPath)]);
          if (!allowedDevs.has(lstat.dev) || !allowedDevs.has(stat.dev)) {
            return null;
          }
        }
        return targetPath;
      } catch {
        return null;
      }
    }),
  );
  return checks.filter((p): p is string => p !== null);
}

function parseDuOutputKb(stdout: string): number {
  let totalKb = 0;
  for (const line of stdout.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) {
      continue;
    }
    const tabIdx = trimmed.indexOf("\t");
    const numStr = tabIdx >= 0 ? trimmed.slice(0, tabIdx) : trimmed.split(/\s+/)[0];
    const kb = Number.parseInt(numStr, 10);
    if (Number.isFinite(kb) && kb > 0) {
      totalKb += kb;
    }
  }
  return totalKb;
}

interface DuMeasureResult {
  bytes: number;
  isPartial: boolean;
  timedOut: boolean;
}

export interface ScanMacCategoriesOptions {
  deadlineMs?: number;
  maxPathTimeoutMs?: number;
  previousCategories?: StorageCategory[];
}

async function measureSinglePathDuBytes(targetPath: string, timeoutMs = 60000): Promise<DuMeasureResult> {
  if (timeoutMs <= 0) {
    return { bytes: 0, isPartial: true, timedOut: true };
  }

  try {
    const { stdout } = await execFileAsync("du", ["-xsk", targetPath], {
      timeout: timeoutMs,
      maxBuffer: 1024 * 1024,
    });
    return {
      bytes: parseDuOutputKb(stdout) * 1024,
      isPartial: false,
      timedOut: false,
    };
  } catch (error) {
    // `du -xsk` exits with code 1 when any protected subfolder emits "Operation not permitted",
    // while still writing valid kilobyte totals for readable paths to stdout.
    const execErr = error as { stdout?: string; killed?: boolean; signal?: string };
    const stdout = typeof execErr?.stdout === "string" ? execErr.stdout : "";
    const timedOut = Boolean(execErr?.killed || execErr?.signal === "SIGTERM" || execErr?.signal === "SIGKILL");
    return {
      bytes: stdout ? parseDuOutputKb(stdout) * 1024 : 0,
      isPartial: true,
      timedOut,
    };
  }
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function runWorker(): Promise<void> {
    while (nextIndex < items.length) {
      const idx = nextIndex++;
      results[idx] = await worker(items[idx]);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => runWorker());
  await Promise.all(workers);
  return results;
}

async function getMacDocumentsPaths(home: string): Promise<string[]> {
  const basePaths = [path.join(home, "Documents"), path.join(home, "Desktop"), path.join(home, "Downloads")];
  try {
    const entries = await fs.readdir(home, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) {
        continue;
      }
      if (entry.name.startsWith(".") || EXCLUDED_HOME_DIRS.has(entry.name)) {
        continue;
      }
      basePaths.push(path.join(home, entry.name));
    }
  } catch {
    // Ignore readdir failure on home directory
  }
  return basePaths;
}

export async function scanMacCategories(
  volume: VolumeSummary,
  osBytes: number,
  options?: ScanMacCategoriesOptions,
): Promise<StorageCategory[]> {
  const home = os.homedir();
  const [documentsPaths, allowedDevs] = await Promise.all([getMacDocumentsPaths(home), getRootDeviceIds()]);

  const categorySpecs: Array<{ id: StorageCategoryId; paths: string[] }> = [
    { id: "documents", paths: documentsPaths },
    { id: "applications", paths: ["/Applications", path.join(home, "Applications")] },
    { id: "developer", paths: [path.join(home, "Library", "Developer"), "/Library/Developer"] },
    { id: "photos", paths: [path.join(home, "Pictures")] },
    { id: "music", paths: [path.join(home, "Music")] },
    { id: "movies", paths: [path.join(home, "Movies")] },
    { id: "trash", paths: [path.join(home, ".Trash")] },
  ];

  const pathEntries: Array<{ id: StorageCategoryId; targetPath: string }> = [];
  const existingByCategory = new Map<StorageCategoryId, string[]>();

  await Promise.all(
    categorySpecs.map(async (spec) => {
      const existing = await filterExistingPaths(spec.paths, allowedDevs);
      existingByCategory.set(spec.id, existing);
      for (const targetPath of existing) {
        pathEntries.push({ id: spec.id, targetPath });
      }
    }),
  );

  const pathSizes = await mapWithConcurrency(pathEntries, 4, async (entry) => {
    let timeoutMs = options?.maxPathTimeoutMs ?? 60000;
    if (options?.deadlineMs !== undefined) {
      const remainingMs = options.deadlineMs - Date.now();
      if (remainingMs < 500) {
        return { id: entry.id, bytes: 0, isPartial: true, timedOut: true };
      }
      timeoutMs = Math.min(timeoutMs, remainingMs);
    }
    const result = await measureSinglePathDuBytes(entry.targetPath, timeoutMs);
    return {
      id: entry.id,
      bytes: result.bytes,
      isPartial: result.isPartial,
      timedOut: result.timedOut,
    };
  });

  const bytesByCategory = new Map<StorageCategoryId, number>();
  const partialByCategory = new Map<StorageCategoryId, boolean>();
  const timedOutByCategory = new Map<StorageCategoryId, boolean>();
  for (const item of pathSizes) {
    bytesByCategory.set(item.id, (bytesByCategory.get(item.id) ?? 0) + item.bytes);
    if (item.isPartial) {
      partialByCategory.set(item.id, true);
    }
    if (item.timedOut) {
      timedOutByCategory.set(item.id, true);
    }
  }

  const previousById = new Map((options?.previousCategories ?? []).map((cat) => [cat.id, cat]));
  const measuredResults = categorySpecs.map((spec) => {
    const measuredBytes = bytesByCategory.get(spec.id) ?? 0;
    const isPartial = partialByCategory.get(spec.id) ?? false;
    const timedOut = timedOutByCategory.get(spec.id) ?? false;
    const previousBytes = previousById.get(spec.id)?.bytes ?? 0;
    const bytes = timedOut && previousBytes > measuredBytes ? previousBytes : measuredBytes;

    return {
      id: spec.id,
      bytes,
      isPartial,
      paths: existingByCategory.get(spec.id) ?? [],
    };
  });

  const measuredSum = measuredResults.reduce((sum, item) => sum + item.bytes, 0);
  const hasAnyPartial = measuredResults.some((item) => item.isPartial);
  const availableForUser = Math.max(0, volume.usedBytes - osBytes);

  let systemDataBytes = 0;
  const userBytesById = new Map<StorageCategoryId, { bytes: number; isPartial: boolean; paths: string[] }>();

  if (measuredSum > availableForUser && measuredSum > 0) {
    // Guard against APFS clone / hardlink double-counting exceeding total used bytes
    const scale = availableForUser / measuredSum;
    for (const item of measuredResults) {
      userBytesById.set(item.id, {
        bytes: Math.round(item.bytes * scale),
        isPartial: item.isPartial,
        paths: item.paths,
      });
    }
    systemDataBytes = 0;
  } else {
    for (const item of measuredResults) {
      userBytesById.set(item.id, {
        bytes: item.bytes,
        isPartial: item.isPartial,
        paths: item.paths,
      });
    }
    systemDataBytes = Math.max(0, availableForUser - measuredSum);
  }

  const libraryPaths = await filterExistingPaths([path.join(home, "Library"), "/Library"], allowedDevs);
  const systemPaths = await filterExistingPaths(["/System"], allowedDevs);

  return CATEGORY_ORDER.map((id) => {
    const meta = CATEGORY_META[id];
    if (id === "os") {
      return {
        id,
        label: "macOS",
        bytes: Math.min(osBytes, volume.usedBytes),
        hexColor: meta.hexColor,
        raycastColor: meta.raycastColor,
        paths: systemPaths,
        isPartial: false,
      };
    }
    if (id === "systemData") {
      return {
        id,
        label: meta.label,
        bytes: systemDataBytes,
        hexColor: meta.hexColor,
        raycastColor: meta.raycastColor,
        paths: libraryPaths,
        isPartial: hasAnyPartial,
      };
    }
    const measured = userBytesById.get(id);
    return {
      id,
      label: meta.label,
      bytes: measured?.bytes ?? 0,
      hexColor: meta.hexColor,
      raycastColor: meta.raycastColor,
      paths: measured?.paths ?? [],
      isPartial: measured?.isPartial ?? false,
    };
  });
}
