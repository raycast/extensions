import { execFile } from "node:child_process";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { promisify } from "node:util";
import { CATEGORY_META, CATEGORY_ORDER, StorageCategory, StorageCategoryId, VolumeSummary } from "./types";

const execFileAsync = promisify(execFile);

interface CimLogicalDisk {
  VolumeName?: string;
  FileSystem?: string;
  Size?: number;
  FreeSpace?: number;
}

function getSystemDrive(): { deviceId: string; mountPoint: string } {
  const rawDrive = (process.env.SystemDrive || "C:").replace(/\\+$/, "");
  const deviceId = rawDrive.endsWith(":") ? rawDrive : `${rawDrive}:`;
  return {
    deviceId,
    mountPoint: `${deviceId}\\`,
  };
}

async function queryWindowsCimDisk(deviceId: string): Promise<CimLogicalDisk | null> {
  try {
    const command = `Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='${deviceId}'" | Select-Object VolumeName,FileSystem,Size,FreeSpace | ConvertTo-Json -Compress`;
    const { stdout } = await execFileAsync("powershell", ["-NoProfile", "-NonInteractive", "-Command", command], {
      timeout: 3000,
    });
    const parsed = JSON.parse(stdout.trim()) as CimLogicalDisk;
    return parsed;
  } catch {
    return null;
  }
}

export async function getWindowsVolumeSummary(): Promise<VolumeSummary> {
  const { deviceId, mountPoint } = getSystemDrive();
  const [statfs, cim] = await Promise.all([fs.statfs(mountPoint).catch(() => null), queryWindowsCimDisk(deviceId)]);

  const statfsTotal = statfs ? Number(statfs.blocks) * Number(statfs.bsize) : 0;
  const statfsFree = statfs ? Number(statfs.bavail) * Number(statfs.bsize) : 0;

  const totalBytes = cim?.Size && cim.Size > 0 ? cim.Size : statfsTotal;
  const availableBytes = cim?.FreeSpace !== undefined && cim.FreeSpace >= 0 ? cim.FreeSpace : statfsFree;
  const usedBytes = Math.max(0, totalBytes - availableBytes);

  const label = cim?.VolumeName?.trim() || "Local Disk";
  return {
    id: `windows-${deviceId.toLowerCase()}`,
    name: `${label} (${deviceId})`,
    mountPoint,
    filesystem: cim?.FileSystem || "NTFS",
    totalBytes,
    usedBytes,
    availableBytes,
    rawFreeBytes: availableBytes,
    purgeableBytes: 0,
  };
}

async function filterExistingPaths(paths: string[]): Promise<string[]> {
  const checks = await Promise.all(
    paths.map(async (targetPath) => {
      try {
        await fs.access(targetPath);
        return targetPath;
      } catch {
        return null;
      }
    }),
  );
  return checks.filter((p): p is string => p !== null);
}

async function measureDirBytes(rootDir: string, deadlineMs: number): Promise<number> {
  let total = 0;
  const stack: string[] = [rootDir];

  while (stack.length > 0) {
    if (Date.now() > deadlineMs) {
      break;
    }

    const current = stack.pop();
    if (!current) {
      continue;
    }

    let entries;
    try {
      entries = await fs.readdir(current, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (Date.now() > deadlineMs) {
        break;
      }
      if (entry.isSymbolicLink()) {
        continue;
      }
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(fullPath);
      } else if (entry.isFile()) {
        try {
          const stat = await fs.lstat(fullPath);
          if (!stat.isSymbolicLink()) {
            total += stat.size;
          }
        } catch {
          // Skip files we cannot stat
        }
      }
    }
  }

  return total;
}

async function measurePathsBytes(
  paths: string[],
  deadlineMs: number,
): Promise<{ bytes: number; existingPaths: string[] }> {
  const uniquePaths = Array.from(new Set(paths.filter(Boolean)));
  const existingPaths = await filterExistingPaths(uniquePaths);
  if (existingPaths.length === 0) {
    return { bytes: 0, existingPaths: [] };
  }

  const sizes = await Promise.all(existingPaths.map((dir) => measureDirBytes(dir, deadlineMs)));
  return {
    bytes: sizes.reduce((sum, val) => sum + val, 0),
    existingPaths,
  };
}

export async function scanWindowsCategories(volume: VolumeSummary): Promise<StorageCategory[]> {
  const home = os.homedir();
  const localAppData = process.env.LOCALAPPDATA || path.join(home, "AppData", "Local");
  const programFiles = process.env.ProgramFiles || "C:\\Program Files";
  const programFilesX86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
  const systemRoot = process.env.SystemRoot || "C:\\Windows";
  const deadlineMs = Date.now() + 20000;

  const specs: Array<{ id: StorageCategoryId; paths: string[] }> = [
    {
      id: "documents",
      paths: [path.join(home, "Documents"), path.join(home, "Desktop"), path.join(home, "Downloads")],
    },
    {
      id: "applications",
      paths: [programFiles, programFilesX86, path.join(localAppData, "Programs")],
    },
    {
      id: "developer",
      paths: [
        path.join(home, ".cargo"),
        path.join(home, ".gradle"),
        path.join(home, ".nuget"),
        path.join(home, ".npm"),
        path.join(localAppData, "Android"),
      ],
    },
    { id: "photos", paths: [path.join(home, "Pictures")] },
    { id: "music", paths: [path.join(home, "Music")] },
    { id: "movies", paths: [path.join(home, "Videos")] },
    { id: "os", paths: [systemRoot] },
  ];

  const results = await Promise.all(
    specs.map(async (spec) => {
      const res = await measurePathsBytes(spec.paths, deadlineMs);
      return {
        id: spec.id,
        bytes: res.bytes,
        paths: res.existingPaths,
      };
    }),
  );

  const measuredSum = results.reduce((sum, item) => sum + item.bytes, 0);
  let systemDataBytes = 0;
  const byId = new Map<StorageCategoryId, { bytes: number; paths: string[] }>();

  if (measuredSum > volume.usedBytes && measuredSum > 0) {
    const scale = volume.usedBytes / measuredSum;
    for (const item of results) {
      byId.set(item.id, { bytes: Math.round(item.bytes * scale), paths: item.paths });
    }
    systemDataBytes = 0;
  } else {
    for (const item of results) {
      byId.set(item.id, { bytes: item.bytes, paths: item.paths });
    }
    systemDataBytes = Math.max(0, volume.usedBytes - measuredSum);
  }

  const appDataPaths = await filterExistingPaths([localAppData]);

  return CATEGORY_ORDER.map((id) => {
    const meta = CATEGORY_META[id];
    if (id === "os") {
      const osRes = byId.get("os");
      return {
        id,
        label: "Windows",
        bytes: osRes?.bytes ?? 0,
        hexColor: meta.hexColor,
        raycastColor: meta.raycastColor,
        paths: osRes?.paths ?? [],
      };
    }
    if (id === "systemData") {
      return {
        id,
        label: meta.label,
        bytes: systemDataBytes,
        hexColor: meta.hexColor,
        raycastColor: meta.raycastColor,
        paths: appDataPaths,
      };
    }
    if (id === "trash") {
      return {
        id,
        label: "Recycle Bin",
        bytes: 0,
        hexColor: meta.hexColor,
        raycastColor: meta.raycastColor,
        paths: [],
      };
    }
    const measured = byId.get(id);
    return {
      id,
      label: meta.label,
      bytes: measured?.bytes ?? 0,
      hexColor: meta.hexColor,
      raycastColor: meta.raycastColor,
      paths: measured?.paths ?? [],
    };
  });
}
