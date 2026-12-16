import { execFile, spawn } from "node:child_process";
import { win32 } from "node:path";
import { promisify } from "node:util";

const windows = process.env.SystemRoot ?? "C:\\Windows";
const powershell = win32.join(windows, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
const run = promisify(execFile);

// Only fixed scripts are executed. Names and paths from the shell are returned as JSON.
const setup = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$shell = New-Object -ComObject Shell.Application
$bin = $shell.NameSpace(10)
if ($null -eq $bin) { throw 'Recycle Bin unavailable' }
`;

async function runScript(script: string, signal?: AbortSignal) {
  const { stdout } = await run(
    powershell,
    ["-NoLogo", "-NoProfile", "-NonInteractive", "-STA", "-Command", setup + script],
    {
      windowsHide: true,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      signal,
    },
  );
  return stdout.trim();
}

export interface RecycledItem {
  id: string;
  name: string;
  directory: string;
  isFolder: boolean;
  type: string;
  size: number | null;
  deletedAt: number | null;
}

// Shell dates are UTC with Kind=Unspecified. IsFolder alone also matches ZIP archives.
const listScript = `
$rows = @(foreach ($item in $bin.Items()) {
  $name = $item.ExtendedProperty('System.FileName')
  if (!$name) { $name = $item.Name }
  $date = $item.ExtendedProperty('System.Recycle.DateDeleted')
  $timestamp = if ($date -is [datetime]) {
    ([DateTimeOffset][datetime]::SpecifyKind($date, 'Utc')).ToUnixTimeMilliseconds()
  }
  [pscustomobject]@{
    id = $item.Path
    name = $name
    directory = [string]$item.ExtendedProperty('System.Recycle.DeletedFrom')
    isFolder = $item.IsFolder -and [IO.Directory]::Exists($item.Path)
    type = [string]$item.ExtendedProperty('System.ItemTypeText')
    size = $item.ExtendedProperty('System.Size')
    deletedAt = $timestamp
  }
})
ConvertTo-Json -InputObject $rows -Compress
`;

export async function listRecycleBin(signal?: AbortSignal): Promise<RecycledItem[]> {
  const items: RecycledItem[] = JSON.parse(await runScript(listScript, signal));
  return items.sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0));
}

// Check a fresh Shell collection after clearing, including when a drive reports an error.
export const emptyScript = `
if ($bin.Items().Count -eq 0) {
  'already-empty'
} else {
  try {
    Clear-RecycleBin -Force -ErrorAction Stop
  } catch {
    if ($shell.NameSpace(10).Items().Count -ne 0) { throw }
  }
  if ($shell.NameSpace(10).Items().Count -ne 0) { throw 'Items remain in Recycle Bin' }
  'cleared'
}
`;

export async function emptyRecycleBin() {
  const status = await runScript(emptyScript);
  if (status !== "cleared" && status !== "already-empty") throw new Error("Unexpected Recycle Bin status");
  return status;
}

export function openRecycleBin() {
  return new Promise<void>((resolve, reject) => {
    const explorer = spawn(win32.join(windows, "explorer.exe"), ["shell:RecycleBinFolder"], {
      detached: true,
      stdio: "ignore",
    });
    explorer.once("error", reject);
    explorer.once("spawn", () => {
      explorer.unref();
      resolve();
    });
  });
}

export function formatSize(bytes: number | null) {
  if (bytes === null) return "—";
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  let unit = 0;
  while (bytes >= 1024 && unit < units.length - 1) {
    bytes /= 1024;
    unit++;
  }
  return `${Number(bytes.toFixed(1))} ${units[unit]}`;
}
