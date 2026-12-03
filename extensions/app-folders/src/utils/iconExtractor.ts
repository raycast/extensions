import { environment } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";
import { execFile } from "child_process";
import crypto from "crypto";
import fsSync from "fs";
import fs from "fs/promises";
import path from "path";
import { promisify } from "util";
import { Folder } from "../types";
import {
  getItemType,
  getSortedFolderItems,
  isItemMissing,
} from "./itemHelpers";
import {
  IS_WINDOWS,
  isLocalAbsolutePath,
  isWindowsShellAppTarget,
  normalizePathKey,
  runWinPowerShell,
} from "./platform";

const execFileAsync = promisify(execFile);

// In-memory icon caches (0ms diskless lookups during the active session)
const inMemoryIconCache = new Map<string, string>();
const inMemoryFolderPreviewCache = new Map<string, string>();
const inMemoryFaviconCache = new Map<string, string>();
const pendingFaviconPromises = new Map<string, Promise<string | null>>();
const missingFaviconChecks = new Map<string, number>();
const NEGATIVE_CHECK_TTL_MS = 2000;
const missingCachedIconChecks = new Map<string, number>();
const missingPreviewChecks = new Map<string, number>();
const CUSTOM_ICON_CACHE_TTL_MS = 5000;
const resolvedCustomIconCache = new Map<
  string,
  { timestamp: number; source: string | null }
>();

async function pathExistsAsync(targetPath: string): Promise<boolean> {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

// Deduplication maps for in-flight async icon extraction and preview generation
const pendingIconPromises = new Map<string, Promise<string | null>>();
const pendingPreviewPromises = new Map<string, Promise<string | null>>();

// Bounded concurrency queue for app icon extraction
const MAX_CONCURRENT_TASKS = 4;
let activeTaskCount = 0;
const taskQueue: Array<() => void> = [];

function runWithConcurrencyLimit<T>(fn: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const execute = () => {
      activeTaskCount += 1;
      fn()
        .then(resolve, reject)
        .finally(() => {
          activeTaskCount -= 1;
          const next = taskQueue.shift();
          if (next) next();
        });
    };

    if (activeTaskCount < MAX_CONCURRENT_TASKS) {
      execute();
    } else {
      taskQueue.push(execute);
    }
  });
}

// Separate bounded concurrency queue for folder preview compositions
const MAX_CONCURRENT_PREVIEWS = 3;
let activePreviewCount = 0;
const previewTaskQueue: Array<() => void> = [];

function runWithPreviewConcurrencyLimit<T>(fn: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const execute = () => {
      activePreviewCount += 1;
      fn()
        .then(resolve, reject)
        .finally(() => {
          activePreviewCount -= 1;
          const next = previewTaskQueue.shift();
          if (next) next();
        });
    };

    if (activePreviewCount < MAX_CONCURRENT_PREVIEWS) {
      execute();
    } else {
      previewTaskQueue.push(execute);
    }
  });
}

// Built-in asset icons
const BUILTIN_ASSET_ICONS = new Set([
  "default_folder.png",
  "demo_folder.png",
  "glass_folder.png",
  "icon.png",
]);

const IMAGE_EXT_REGEX = /\.(ico|icns|png|jpg|jpeg|webp|svg|gif|tiff|heic)$/i;

/**
 * Checks if a folder or item icon value is a built-in asset or a local image file path.
 */
export function isCustomIconFile(iconValue?: string): boolean {
  if (!iconValue) return false;
  const trimmed = iconValue.trim();
  if (BUILTIN_ASSET_ICONS.has(trimmed)) return true;
  return isLocalAbsolutePath(trimmed) && IMAGE_EXT_REGEX.test(trimmed);
}

let legacyCachesCleaned = false;
function cleanupLegacyIconCachesOnce(): void {
  if (legacyCachesCleaned) return;
  legacyCachesCleaned = true;
  for (const dirName of ["cached_app_icons", "folder_previews"]) {
    void fs
      .rm(path.join(environment.supportPath, dirName), {
        recursive: true,
        force: true,
      })
      .catch(() => {});
  }
}

/**
 * Computes the cached app icon PNG path in the support directory.
 */
function getCachedPngPath(appPath: string): string {
  const cacheDir = path.join(environment.supportPath, "cached_app_icons_v2");
  const pathHash = crypto
    .createHash("md5")
    .update(normalizePathKey(appPath))
    .digest("hex");
  return path.join(cacheDir, `${pathHash}.png`);
}

/**
 * Asynchronously discovers the .icns file inside an .app bundle without shell interpolation.
 */
async function findAppIcnsAsync(appPath: string): Promise<string | null> {
  if (!appPath.startsWith("/")) return null;
  const resourcesDir = path.join(appPath, "Contents", "Resources");
  if (!(await pathExistsAsync(resourcesDir))) return null;

  // Modern macOS apps with Assets.car store their true icon inside Assets.car;
  // let NSWorkspace.iconForFile render it instead of picking a stale/document .icns.
  if (await pathExistsAsync(path.join(resourcesDir, "Assets.car"))) {
    return null;
  }

  const plistPath = path.join(appPath, "Contents", "Info.plist");
  try {
    if (plistPath.startsWith("/") && (await pathExistsAsync(plistPath))) {
      const { stdout } = await execFileAsync("plutil", [
        "-extract",
        "CFBundleIconFile",
        "raw",
        plistPath,
      ]);
      const iconName = stdout.trim();
      if (iconName) {
        const fullIconName = iconName.endsWith(".icns")
          ? iconName
          : `${iconName}.icns`;
        const candidate = path.join(resourcesDir, fullIconName);
        if (await pathExistsAsync(candidate)) {
          return candidate;
        }
      }
    }
  } catch {
    // Fall back to NSWorkspace.iconForFile
  }

  return null;
}

/**
 * Returns a high-res (512x512) cached app icon synchronously if already cached on disk.
 * Never spawns child processes during render to keep UI responsive.
 */
export function getHighResAppIconSync(appPath: string): string | null {
  const cacheKey = normalizePathKey(appPath);
  const mem = inMemoryIconCache.get(cacheKey);
  if (mem !== undefined) {
    return mem;
  }

  const negativeAt = missingCachedIconChecks.get(cacheKey);
  if (
    negativeAt !== undefined &&
    Date.now() - negativeAt < NEGATIVE_CHECK_TTL_MS
  ) {
    return null;
  }

  const cachedPngPath = getCachedPngPath(appPath);
  try {
    if (fsSync.existsSync(cachedPngPath)) {
      inMemoryIconCache.set(cacheKey, cachedPngPath);
      missingCachedIconChecks.delete(cacheKey);
      return cachedPngPath;
    }
  } catch {
    // Ignore read error
  }
  missingCachedIconChecks.set(cacheKey, Date.now());
  return null;
}

// Windows Shell API(IShellItemImageFactory)로 256x256 알파 투명 PNG 아이콘을 추출하는 공용 C# 헬퍼
const WIN_SHELL_ICON_CS = `
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

public static class RaycastWinIconHelper {
  [StructLayout(LayoutKind.Sequential)]
  private struct SIZE { public int cx; public int cy; }

  [StructLayout(LayoutKind.Sequential)]
  private struct BITMAP {
    public int bmType;
    public int bmWidth;
    public int bmHeight;
    public int bmWidthBytes;
    public short bmPlanes;
    public short bmBitsPixel;
    public IntPtr bmBits;
  }

  [StructLayout(LayoutKind.Sequential)]
  private struct BITMAPINFOHEADER {
    public uint biSize;
    public int biWidth;
    public int biHeight;
    public ushort biPlanes;
    public ushort biBitCount;
    public uint biCompression;
    public uint biSizeImage;
    public int biXPelsPerMeter;
    public int biYPelsPerMeter;
    public uint biClrUsed;
    public uint biClrImportant;
  }

  [ComImport]
  [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  [Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b")]
  private interface IShellItemImageFactory {
    [PreserveSig]
    int GetImage([In, MarshalAs(UnmanagedType.Struct)] SIZE size, [In] int flags, [Out] out IntPtr phbm);
  }

  [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = true)]
  private static extern int SHCreateItemFromParsingName(
    [MarshalAs(UnmanagedType.LPWStr)] string pszPath,
    IntPtr pbc,
    [MarshalAs(UnmanagedType.LPStruct)] Guid riid,
    [MarshalAs(UnmanagedType.Interface)] out IShellItemImageFactory ppv
  );

  [DllImport("gdi32.dll")]
  private static extern int GetObject(IntPtr hgdiobj, int cbBuffer, out BITMAP lpvObject);

  [DllImport("gdi32.dll")]
  private static extern int GetDIBits(
    IntPtr hdc, IntPtr hbmp, uint uStartScan, uint cScanLines,
    [Out] byte[] lpvBits, ref BITMAPINFOHEADER lpbi, uint uUsage
  );

  [DllImport("user32.dll")]
  private static extern IntPtr GetDC(IntPtr hWnd);

  [DllImport("user32.dll")]
  private static extern int ReleaseDC(IntPtr hWnd, IntPtr hDC);

  [DllImport("gdi32.dll")]
  private static extern bool DeleteObject(IntPtr hObject);

  public static bool ExtractShellPng(string parsingPath, string outPng, int canvasSize) {
    Guid iid = new Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b");
    IShellItemImageFactory factory;
    if (SHCreateItemFromParsingName(parsingPath, IntPtr.Zero, iid, out factory) != 0 || factory == null) {
      return false;
    }

    IntPtr hBmp = IntPtr.Zero;
    // SIIGBF_BIGGERSIZEOK (0x01) 로 256x256 고해상도 아이콘/썸네일 우선 요청
    int hr = factory.GetImage(new SIZE { cx = canvasSize, cy = canvasSize }, 0x01, out hBmp);
    if (hr != 0 || hBmp == IntPtr.Zero) {
      return false;
    }

    try {
      BITMAP bm;
      if (GetObject(hBmp, Marshal.SizeOf(typeof(BITMAP)), out bm) == 0 || bm.bmWidth <= 0 || bm.bmHeight <= 0) {
        return false;
      }

      BITMAPINFOHEADER bih = new BITMAPINFOHEADER();
      bih.biSize = (uint)Marshal.SizeOf(typeof(BITMAPINFOHEADER));
      bih.biWidth = bm.bmWidth;
      bih.biHeight = -bm.bmHeight; // top-down DIB
      bih.biPlanes = 1;
      bih.biBitCount = 32;
      bih.biCompression = 0; // BI_RGB

      byte[] pixels = new byte[bm.bmWidth * bm.bmHeight * 4];
      IntPtr hdc = GetDC(IntPtr.Zero);
      try {
        int rows = GetDIBits(hdc, hBmp, 0, (uint)bm.bmHeight, pixels, ref bih, 0);
        if (rows == 0) return false;
      } finally {
        ReleaseDC(IntPtr.Zero, hdc);
      }

      using (Bitmap src = new Bitmap(bm.bmWidth, bm.bmHeight, PixelFormat.Format32bppArgb)) {
        BitmapData bd = src.LockBits(new Rectangle(0, 0, bm.bmWidth, bm.bmHeight), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
        try {
          Marshal.Copy(pixels, 0, bd.Scan0, pixels.Length);
        } finally {
          src.UnlockBits(bd);
        }

        using (Bitmap canvas = new Bitmap(canvasSize, canvasSize, PixelFormat.Format32bppArgb))
        using (Graphics g = Graphics.FromImage(canvas)) {
          g.Clear(Color.Transparent);
          g.InterpolationMode = InterpolationMode.HighQualityBicubic;
          g.SmoothingMode = SmoothingMode.HighQuality;
          g.PixelOffsetMode = PixelOffsetMode.HighQuality;

          float scale = Math.Min((float)canvasSize / src.Width, (float)canvasSize / src.Height);
          int w = Math.Max(1, (int)Math.Round(src.Width * scale));
          int h = Math.Max(1, (int)Math.Round(src.Height * scale));
          int x = (canvasSize - w) / 2;
          int y = (canvasSize - h) / 2;
          g.DrawImage(src, new Rectangle(x, y, w, h));
          canvas.Save(outPng, ImageFormat.Png);
          return true;
        }
      }
    } finally {
      DeleteObject(hBmp);
    }
  }
}
`;

async function extractIconViaPowerShell(
  targetPath: string,
  outputPng: string,
): Promise<void> {
  await extractIconsBatchViaPowerShell([{ targetPath, outputPng }]);
}

/**
 * Extracts multiple 256x256 PNG icons in a single PowerShell + C# compilation pass
 * so cold prewarming on Windows avoids spawning N separate powershell.exe processes.
 */
async function extractIconsBatchViaPowerShell(
  items: Array<{ targetPath: string; outputPng: string }>,
): Promise<void> {
  if (items.length === 0) return;

  const psScript = `
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
${WIN_SHELL_ICON_CS}
'@
$entries = $env:ICON_BATCH_JSON | ConvertFrom-Json
$wsh = $null
$startApps = $null
foreach ($entry in @($entries)) {
  $target = [string]$entry.targetPath
  $outPng = [string]$entry.outputPng
  if (-not $target -or -not $outPng) { continue }
  $tmpPng = "$outPng.$PID.$([Guid]::NewGuid().ToString('N')).tmp.png"
  $candidate = $target

  # .lnk 바로가기는 아이콘 화살표 오버레이 없이 깨끗한 원본 아이콘을 얻기 위해 IconLocation/TargetPath를 우선 확인
  if ($target -match '\\.lnk$' -and (Test-Path -LiteralPath $target)) {
    try {
      if ($null -eq $wsh) { $wsh = New-Object -ComObject WScript.Shell }
      $sc = $wsh.CreateShortcut($target)
      $rawIcon = [Environment]::ExpandEnvironmentVariables(([string]$sc.IconLocation).Trim())
      $parts = $rawIcon -split ',', 2
      $iconFile = if ($parts.Count -ge 1) { $parts[0].Trim() } else { '' }
      $iconIdx = if ($parts.Count -ge 2) { $parts[1].Trim() } else { '0' }
      $targetExe = [Environment]::ExpandEnvironmentVariables(([string]$sc.TargetPath).Trim())
      if ($iconFile -and (Test-Path -LiteralPath $iconFile)) {
        if ($iconFile -match '\\.(ico|png|bmp|jpg|jpeg)$' -or ($iconFile -match '\\.exe$' -and ($iconIdx -eq '' -or $iconIdx -eq '0'))) {
          $candidate = $iconFile
        }
      } elseif (-not $iconFile -and $targetExe -and (Test-Path -LiteralPath $targetExe)) {
        $candidate = $targetExe
      }
    } catch {}
  } elseif ($candidate -match '^shell:AppsFolder\\\\[^!]+$') {
    try {
      if ($null -eq $startApps) { $startApps = @(Get-StartApps) }
      $pkgPrefix = $candidate.Substring(17)
      $matchedApp = $startApps | Where-Object { $_.AppID -like "$pkgPrefix!*" } | Select-Object -First 1
      if ($matchedApp -and $matchedApp.AppID) {
        $candidate = "shell:AppsFolder\\$($matchedApp.AppID)"
      } else {
        $candidate = "$candidate!App"
      }
    } catch {
      $candidate = "$candidate!App"
    }
  }

  $ok = [RaycastWinIconHelper]::ExtractShellPng($candidate, $tmpPng, 256)
  if (-not $ok -and $candidate -ne $target) {
    $ok = [RaycastWinIconHelper]::ExtractShellPng($target, $tmpPng, 256)
  }
  if ($ok -and (Test-Path -LiteralPath $tmpPng)) {
    Move-Item -LiteralPath $tmpPng -Destination $outPng -Force
  } else {
    Remove-Item -LiteralPath $tmpPng -ErrorAction SilentlyContinue
  }
}
`;
  await runWinPowerShell(
    psScript,
    { ICON_BATCH_JSON: JSON.stringify(items) },
    Math.max(15000, items.length * 2500),
  );
}

async function convertCustomIconViaPowerShell(
  inputPath: string,
  outputPng: string,
): Promise<void> {
  const psScript = `
Add-Type -AssemblyName System.Drawing
$inPath = $env:IN_PATH
$outPng = $env:OUT_PNG
$tmpPng = "$outPng.$PID.$([Guid]::NewGuid().ToString('N')).tmp.png"
$maxSize = 256

if ($inPath -match '\\.ico$') {
  Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
${WIN_SHELL_ICON_CS}
'@
  if ([RaycastWinIconHelper]::ExtractShellPng($inPath, $tmpPng, $maxSize) -and (Test-Path -LiteralPath $tmpPng)) {
    Move-Item -LiteralPath $tmpPng -Destination $outPng -Force
    exit 0
  }
}

$img = [System.Drawing.Image]::FromFile($inPath)
try {
  $scale = [Math]::Min(1.0, [Math]::Min($maxSize / [double]$img.Width, $maxSize / [double]$img.Height))
  $w = [Math]::Max(1, [int][Math]::Round($img.Width * $scale))
  $h = [Math]::Max(1, [int][Math]::Round($img.Height * $scale))
  $bmp = New-Object System.Drawing.Bitmap($w, $h, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  try {
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    try {
      $g.Clear([System.Drawing.Color]::Transparent)
      $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
      $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
      $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
      $g.DrawImage($img, 0, 0, $w, $h)
    } finally {
      $g.Dispose()
    }
    $bmp.Save($tmpPng, [System.Drawing.Imaging.ImageFormat]::Png)
  } finally {
    $bmp.Dispose()
  }
  Move-Item -LiteralPath $tmpPng -Destination $outPng -Force
} finally {
  Remove-Item -LiteralPath $tmpPng -ErrorAction SilentlyContinue
  $img.Dispose()
}
`;
  await runWinPowerShell(psScript, {
    IN_PATH: inputPath,
    OUT_PNG: outputPng,
  });
}

async function composeFolderPreviewViaPowerShell(
  glassPath: string,
  outPath: string,
  iconPaths: string[],
): Promise<void> {
  const psScript = `
Add-Type -AssemblyName System.Drawing
$data = $env:PREVIEW_DATA_JSON | ConvertFrom-Json
$size = 256
$tmpOut = "$($data.out_path).$PID.$([Guid]::NewGuid().ToString('N')).tmp.png"

$canvas = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
try {
  $g = [System.Drawing.Graphics]::FromImage($canvas)
  try {
    $g.Clear([System.Drawing.Color]::Transparent)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality

    if ($data.glass_path -and (Test-Path -LiteralPath $data.glass_path)) {
      $bg = [System.Drawing.Image]::FromFile($data.glass_path)
      try {
        $g.DrawImage($bg, 0, 0, $size, $size)
      } finally {
        $bg.Dispose()
      }
    }

    $icons = @($data.icon_paths)
    $n = $icons.Count
    # glass_folder.png(256 기준 외곽 23px, 모서리 곡률 시작 38px) 안쪽에 여유 있게 배치
    if ($n -eq 1) {
      $rects = @(@(68, 68, 120, 120))
    } elseif ($n -eq 2) {
      $rects = @(@(44, 89, 78, 78), @(134, 89, 78, 78))
    } elseif ($n -eq 3) {
      $rects = @(@(44, 44, 78, 78), @(134, 44, 78, 78), @(44, 134, 78, 78))
    } else {
      $rects = @(@(44, 44, 78, 78), @(134, 44, 78, 78), @(44, 134, 78, 78), @(134, 134, 78, 78))
    }

    $limit = [Math]::Min($n, $rects.Count)
    for ($i = 0; $i -lt $limit; $i++) {
      $p = [string]$icons[$i]
      $r = $rects[$i]
      $rx = [float]$r[0]; $ry = [float]$r[1]; $rw = [float]$r[2]; $rh = [float]$r[3]

      $drawn = $false
      if ($p -ne "__URL_ITEM__" -and $p -and (Test-Path -LiteralPath $p)) {
        try {
          $img = [System.Drawing.Image]::FromFile($p)
          try {
            $scale = [Math]::Min($rw / [double]$img.Width, $rh / [double]$img.Height)
            $dw = [float]($img.Width * $scale)
            $dh = [float]($img.Height * $scale)
            $dx = [float]($rx + ($rw - $dw) / 2.0)
            $dy = [float]($ry + ($rh - $dh) / 2.0)
            $rad = [float]([Math]::Max(4.0, [Math]::Min($dw, $dh) * 0.2))
            $dia = [float]($rad * 2.0)
            $clipPath = New-Object System.Drawing.Drawing2D.GraphicsPath
            $clipState = $g.Save()
            try {
              $clipPath.AddArc($dx, $dy, $dia, $dia, 180, 90)
              $clipPath.AddArc($dx + $dw - $dia, $dy, $dia, $dia, 270, 90)
              $clipPath.AddArc($dx + $dw - $dia, $dy + $dh - $dia, $dia, $dia, 0, 90)
              $clipPath.AddArc($dx, $dy + $dh - $dia, $dia, $dia, 90, 90)
              $clipPath.CloseFigure()
              $g.SetClip($clipPath)
              $g.DrawImage($img, $dx, $dy, $dw, $dh)
              $drawn = $true
            } finally {
              $g.Restore($clipState)
              $clipPath.Dispose()
            }
          } finally {
            $img.Dispose()
          }
        } catch {}
      }

      if ($p -eq "__URL_ITEM__" -or (-not $drawn -and $p -match 'cached_favicons')) {
        # 파비콘이 없거나 로드 실패한 URL/딥링크용 기본 지구본 배지 렌더링
        $brush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(230, 52, 120, 246))
        $pen = New-Object System.Drawing.Pen([System.Drawing.Color]::White, 3.0)
        try {
          $pad = 8.0
          $gx = $rx + $pad; $gy = $ry + $pad; $gw = $rw - ($pad * 2); $gh = $rh - ($pad * 2)
          $g.FillEllipse($brush, $gx, $gy, $gw, $gh)
          $g.DrawEllipse($pen, $gx, $gy, $gw, $gh)
          $g.DrawLine($pen, $gx, $gy + ($gh / 2.0), $gx + $gw, $gy + ($gh / 2.0))
          $g.DrawEllipse($pen, $gx + ($gw * 0.25), $gy, $gw * 0.5, $gh)
        } finally {
          $brush.Dispose()
          $pen.Dispose()
        }
      }
    }
  } finally {
    $g.Dispose()
  }
  $canvas.Save($tmpOut, [System.Drawing.Imaging.ImageFormat]::Png)
} finally {
  $canvas.Dispose()
}
if (Test-Path -LiteralPath $tmpOut) {
  Move-Item -LiteralPath $tmpOut -Destination $data.out_path -Force
} else {
  Remove-Item -LiteralPath $tmpOut -ErrorAction SilentlyContinue
}
`;
  await runWinPowerShell(psScript, {
    PREVIEW_DATA_JSON: JSON.stringify({
      glass_path: glassPath,
      out_path: outPath,
      icon_paths: iconPaths,
    }),
  });
}

async function extractIconViaJXA(
  targetPath: string,
  outputPng: string,
): Promise<void> {
  const jxaScript = `
ObjC.import("AppKit");
function run(argv) {
  const targetApp = argv[0];
  const outputPng = argv[1];
  const size = 256;
  const ws = $.NSWorkspace.sharedWorkspace;
  const icon = ws.iconForFile(targetApp);
  const rep = $.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(
    null, size, size, 8, 4, true, false, $.NSCalibratedRGBColorSpace, 0, 0
  );
  $.NSGraphicsContext.saveGraphicsState;
  const ctx = $.NSGraphicsContext.graphicsContextWithBitmapImageRep(rep);
  $.NSGraphicsContext.setCurrentContext(ctx);
  ctx.setImageInterpolation($.NSImageInterpolationHigh);
  icon.drawInRect($.NSMakeRect(0, 0, size, size));
  $.NSGraphicsContext.restoreGraphicsState;
  const png = rep.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $({}));
  png.writeToFileAtomically(outputPng, true);
}
`;
  await runAppleScript(jxaScript, [targetPath, outputPng], {
    language: "JavaScript",
  });
}

/**
 * Re-extracts a cached Finder folder icon if the folder or its custom `Icon\r` file
 * was modified more recently than the cached PNG.
 */
export async function refreshStaleFolderIcon(
  folderPath: string,
): Promise<string | null> {
  if (!isLocalAbsolutePath(folderPath)) return null;
  const cacheKey = normalizePathKey(folderPath);
  const existingPromise = pendingIconPromises.get(cacheKey);
  if (existingPromise) return existingPromise;

  const cachedPngPath = getCachedPngPath(folderPath);
  const metaFileName = IS_WINDOWS ? "desktop.ini" : "Icon\r";
  const [pngStat, folderStat, iconFileStat] = await Promise.all([
    fs.stat(cachedPngPath).catch(() => null),
    fs.stat(folderPath).catch(() => null),
    fs.stat(path.join(folderPath, metaFileName)).catch(() => null),
  ]);
  if (!folderStat) return null;

  const latestMtime = Math.max(folderStat.mtimeMs, iconFileStat?.mtimeMs ?? 0);
  if (pngStat && latestMtime <= pngStat.mtimeMs) {
    return null;
  }

  const refreshPromise = runWithConcurrencyLimit(async () => {
    try {
      await fs.mkdir(path.dirname(cachedPngPath), { recursive: true });
      if (IS_WINDOWS) {
        await extractIconViaPowerShell(folderPath, cachedPngPath);
      } else {
        await extractIconViaJXA(folderPath, cachedPngPath);
      }
      if (await pathExistsAsync(cachedPngPath)) {
        inMemoryIconCache.set(cacheKey, cachedPngPath);
        missingCachedIconChecks.delete(cacheKey);
        return cachedPngPath;
      }
    } catch {
      // Keep existing cached icon if refresh fails
    }
    return null;
  }).finally(() => {
    if (pendingIconPromises.get(cacheKey) === refreshPromise) {
      pendingIconPromises.delete(cacheKey);
    }
  });

  pendingIconPromises.set(cacheKey, refreshPromise);
  return refreshPromise;
}

/**
 * Extracts and caches a 256x256 PNG icon from an .app bundle or Finder folder asynchronously.
 * Deduplicates concurrent requests for the same appPath and limits process concurrency.
 */
export async function getHighResAppIcon(
  appPath: string,
): Promise<string | null> {
  const syncCached = getHighResAppIconSync(appPath);
  if (syncCached) return syncCached;

  const cacheKey = normalizePathKey(appPath);
  const existingPromise = pendingIconPromises.get(cacheKey);
  if (existingPromise) return existingPromise;

  const promise = runWithConcurrencyLimit(async () => {
    try {
      const recheck = getHighResAppIconSync(appPath);
      if (recheck) return recheck;

      const isShellTarget = IS_WINDOWS && isWindowsShellAppTarget(appPath);
      if (
        (!isLocalAbsolutePath(appPath) && !isShellTarget) ||
        (!isShellTarget && !(await pathExistsAsync(appPath)))
      ) {
        return null;
      }

      cleanupLegacyIconCachesOnce();
      const cacheDir = path.join(
        environment.supportPath,
        "cached_app_icons_v2",
      );
      await fs.mkdir(cacheDir, { recursive: true });
      const cachedPngPath = getCachedPngPath(appPath);

      if (IS_WINDOWS) {
        await extractIconViaPowerShell(appPath, cachedPngPath);
        if (await pathExistsAsync(cachedPngPath)) {
          inMemoryIconCache.set(cacheKey, cachedPngPath);
          missingCachedIconChecks.delete(cacheKey);
          return cachedPngPath;
        }
        return null;
      }

      // 1. Fast path: convert .icns directly via sips using argument array
      const icnsPath = await findAppIcnsAsync(appPath);
      if (icnsPath && icnsPath.startsWith("/")) {
        try {
          await execFileAsync("sips", [
            "-s",
            "format",
            "png",
            "-z",
            "256",
            "256",
            icnsPath,
            "--out",
            cachedPngPath,
          ]);
          if (await pathExistsAsync(cachedPngPath)) {
            inMemoryIconCache.set(cacheKey, cachedPngPath);
            missingCachedIconChecks.delete(cacheKey);
            return cachedPngPath;
          }
        } catch {
          // Fall through to NSWorkspace extraction
        }
      }

      // 2. Fallback for Assets.car bundles and Finder folders: draw 256x256 8-bit sRGB PNG via NSBitmapImageRep
      await extractIconViaJXA(appPath, cachedPngPath);

      if (await pathExistsAsync(cachedPngPath)) {
        inMemoryIconCache.set(cacheKey, cachedPngPath);
        missingCachedIconChecks.delete(cacheKey);
        return cachedPngPath;
      }
    } catch {
      // Return null on failure
    }
    return null;
  }).finally(() => {
    if (pendingIconPromises.get(cacheKey) === promise) {
      pendingIconPromises.delete(cacheKey);
    }
  });

  pendingIconPromises.set(cacheKey, promise);
  return promise;
}

/**
 * Computes the deterministic converted PNG path for a custom folder icon file.
 */
function getCustomFolderIconCachePath(
  filePath: string,
  mtimeMs?: number,
): string {
  const cacheDir = path.join(environment.supportPath, "custom_folder_icons");
  const hashInput =
    mtimeMs !== undefined ? `${filePath}_${mtimeMs}_256` : `${filePath}_256`;
  const fileHash = crypto.createHash("md5").update(hashInput).digest("hex");
  return path.join(cacheDir, `folder_icon_${fileHash}.png`);
}

/**
 * Normalizes and caches a custom folder icon (.ico, .icns, .png, etc.) to 512x512 PNG.
 */
export async function prepareCustomFolderIcon(
  filePath: string,
): Promise<string> {
  if (!filePath || BUILTIN_ASSET_ICONS.has(filePath)) {
    return filePath || "";
  }
  if (!isLocalAbsolutePath(filePath)) {
    return "";
  }

  resolvedCustomIconCache.delete(filePath);

  try {
    await fs.access(filePath);
    const cacheDir = path.join(environment.supportPath, "custom_folder_icons");
    await fs.mkdir(cacheDir, { recursive: true });

    const stat = await fs.stat(filePath);
    const destPngPath = getCustomFolderIconCachePath(filePath, stat.mtimeMs);

    if (await pathExistsAsync(destPngPath)) {
      return destPngPath;
    }

    if (IS_WINDOWS) {
      await convertCustomIconViaPowerShell(filePath, destPngPath);
    } else {
      await execFileAsync("sips", [
        "-s",
        "format",
        "png",
        "-Z",
        "256",
        filePath,
        "--out",
        destPngPath,
      ]);
    }

    if (await pathExistsAsync(destPngPath)) {
      return destPngPath;
    }
  } catch {
    if (await pathExistsAsync(filePath)) {
      return filePath;
    }
  }

  return filePath;
}

/**
 * Computes the cache path for a folder's 2x2 live preview thumbnail.
 */
function getFolderPreviewPath(folder: Folder): string {
  const previewDir = path.join(environment.supportPath, "folder_previews_v2");
  const topFour = getSortedFolderItems(folder)
    .slice(0, 4)
    .map((a) => `${getItemType(a)}:${a.path}:${a.customIcon ?? ""}`)
    .join(",");
  const hash = crypto
    .createHash("md5")
    .update(`${folder.id}_${folder.sortBy ?? "manual"}_${topFour}_v4`)
    .digest("hex");
  return path.join(previewDir, `preview_box_${hash}.png`);
}

/**
 * Synchronously checks if the current 2x2 folder thumbnail is already cached on disk.
 * Keyed by the full previewPath so changes to the folder's apps immediately invalidate old previews.
 */
export function getFolderPreviewIconSync(folder: Folder): string | null {
  const previewPath = getFolderPreviewPath(folder);

  const cached = inMemoryFolderPreviewCache.get(previewPath);
  if (cached !== undefined) {
    return cached;
  }

  const negativeAt = missingPreviewChecks.get(previewPath);
  if (
    negativeAt !== undefined &&
    Date.now() - negativeAt < NEGATIVE_CHECK_TTL_MS
  ) {
    return null;
  }

  try {
    if (fsSync.existsSync(previewPath)) {
      inMemoryFolderPreviewCache.set(previewPath, previewPath);
      missingPreviewChecks.delete(previewPath);
      return previewPath;
    }
  } catch {
    // Ignore
  }
  missingPreviewChecks.set(previewPath, Date.now());
  return null;
}

/**
 * Generates an iOS/Launchpad-style 512x512 translucent squircle thumbnail containing up to 4 mini app icons.
 */
export async function generateFolderPreviewIcon(
  folder: Folder,
): Promise<string | null> {
  if (!folder.apps || folder.apps.length === 0) return null;

  const existing = getFolderPreviewIconSync(folder);
  if (existing) return existing;

  const previewPath = getFolderPreviewPath(folder);
  const pending = pendingPreviewPromises.get(previewPath);
  if (pending) return pending;

  // Resolve/extract high-res app icons first, outside the preview queue lock to prevent deadlock
  const task = async (): Promise<string | null> => {
    try {
      const recheck = getFolderPreviewIconSync(folder);
      if (recheck) return recheck;

      const resolvedIcons = await Promise.all(
        getSortedFolderItems(folder)
          .slice(0, 4)
          .map(async (item) => {
            if (item.customIcon && (await pathExistsAsync(item.customIcon))) {
              const prepared = await prepareCustomFolderIcon(item.customIcon);
              if (prepared && (await pathExistsAsync(prepared))) {
                return prepared;
              }
            }
            const itemType = getItemType(item);
            if (itemType === "url") {
              if (/^https?:\/\//i.test(item.path)) {
                const fav =
                  getCachedFaviconSync(item.path) ??
                  (await cacheFaviconAsync(item.path));
                if (fav && (await pathExistsAsync(fav))) {
                  return fav;
                }
              }
              return "__URL_ITEM__";
            }
            if (itemType === "folder") {
              if (IS_WINDOWS) {
                const folderIconP =
                  getHighResAppIconSync(item.path) ??
                  (await getHighResAppIcon(item.path));
                return folderIconP && (await pathExistsAsync(folderIconP))
                  ? folderIconP
                  : null;
              }
              return (await pathExistsAsync(item.path)) ? item.path : null;
            }
            const iconP =
              getHighResAppIconSync(item.path) ??
              (await getHighResAppIcon(item.path));
            return iconP && (await pathExistsAsync(iconP)) ? iconP : null;
          }),
      );
      const appIconPaths = resolvedIcons.filter((p): p is string => p !== null);

      if (appIconPaths.length === 0) return null;

      // Acquire dedicated preview slot to compose the 2x2 preview icon
      return await runWithPreviewConcurrencyLimit(async () => {
        const recheckInside = getFolderPreviewIconSync(folder);
        if (recheckInside) return recheckInside;

        const previewDir = path.join(
          environment.supportPath,
          "folder_previews_v2",
        );
        await fs.mkdir(previewDir, { recursive: true });

        const bgAssetPath = path.join(
          environment.assetsPath,
          "glass_folder.png",
        );

        if (IS_WINDOWS) {
          await composeFolderPreviewViaPowerShell(
            bgAssetPath,
            previewPath,
            appIconPaths,
          );
          if (await pathExistsAsync(previewPath)) {
            inMemoryFolderPreviewCache.set(previewPath, previewPath);
            missingPreviewChecks.delete(previewPath);
            return previewPath;
          }
          return null;
        }

        const jxaScript = `
ObjC.import("AppKit");
function run(argv) {
  const data = JSON.parse(argv[0]);
  const size = 256;
  const rep = $.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(
    null, size, size, 8, 4, true, false, $.NSCalibratedRGBColorSpace, 0, 0
  );
  $.NSGraphicsContext.saveGraphicsState;
  const ctx = $.NSGraphicsContext.graphicsContextWithBitmapImageRep(rep);
  $.NSGraphicsContext.setCurrentContext(ctx);
  ctx.setImageInterpolation($.NSImageInterpolationHigh);

  if (data.glass_path && $.NSFileManager.defaultManager.fileExistsAtPath(data.glass_path)) {
    const bg = $.NSImage.alloc.initWithContentsOfFile(data.glass_path);
    if (bg) bg.drawInRect($.NSMakeRect(0, 0, size, size));
  }

  const n = data.icon_paths.length;
  let rects = [];
  if (n === 1) {
    rects = [$.NSMakeRect(63, 63, 130, 130)];
  } else if (n === 2) {
    rects = [$.NSMakeRect(36, 84, 88, 88), $.NSMakeRect(132, 84, 88, 88)];
  } else if (n === 3) {
    rects = [$.NSMakeRect(36, 132, 88, 88), $.NSMakeRect(132, 132, 88, 88), $.NSMakeRect(36, 36, 88, 88)];
  } else {
    rects = [$.NSMakeRect(36, 132, 88, 88), $.NSMakeRect(132, 132, 88, 88), $.NSMakeRect(36, 36, 88, 88), $.NSMakeRect(132, 36, 88, 88)];
  }

  const ws = $.NSWorkspace.sharedWorkspace;
  for (let i = 0; i < Math.min(n, rects.length); i++) {
    const p = data.icon_paths[i];
    let icon = null;
    if (p === "__URL_ITEM__") {
      icon = ws.iconForFile("/Applications/Safari.app");
      if (!icon) {
        icon = $.NSImage.imageWithSystemSymbolNameAccessibilityDescription("globe", $());
      }
    } else if (/\\.(png|jpg|jpeg|webp|gif|tiff|icns|ico)$/i.test(p) && $.NSFileManager.defaultManager.fileExistsAtPath(p)) {
      icon = $.NSImage.alloc.initWithContentsOfFile(p);
      if (!icon && p.indexOf("cached_favicons") !== -1) {
        icon = ws.iconForFile("/Applications/Safari.app");
        if (!icon) {
          icon = $.NSImage.imageWithSystemSymbolNameAccessibilityDescription("globe", $());
        }
      } else if (!icon) {
        icon = ws.iconForFile(p);
      }
    } else if ($.NSFileManager.defaultManager.fileExistsAtPath(p)) {
      icon = ws.iconForFile(p);
    }
    if (icon) {
      const r = rects[i];
      const sz = icon.size;
      let drawRect = r;
      if (sz.width > 0 && sz.height > 0 && Math.abs(sz.width - sz.height) > 1) {
        const scale = Math.min(r.size.width / sz.width, r.size.height / sz.height);
        const w = sz.width * scale;
        const h = sz.height * scale;
        drawRect = $.NSMakeRect(
          r.origin.x + (r.size.width - w) / 2,
          r.origin.y + (r.size.height - h) / 2,
          w,
          h
        );
      }
      icon.drawInRect(drawRect);
    }
  }

  $.NSGraphicsContext.restoreGraphicsState;
  const png = rep.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $({}));
  png.writeToFileAtomically(data.out_path, true);
}
`;

        const inputData = JSON.stringify({
          glass_path: bgAssetPath,
          out_path: previewPath,
          icon_paths: appIconPaths,
        });

        await runAppleScript(jxaScript, [inputData], {
          language: "JavaScript",
        });

        if (await pathExistsAsync(previewPath)) {
          inMemoryFolderPreviewCache.set(previewPath, previewPath);
          missingPreviewChecks.delete(previewPath);
          return previewPath;
        }
        return null;
      });
    } catch {
      // Fall back to glass_folder.png
      return null;
    }
  };

  const promise = task().finally(() => {
    pendingPreviewPromises.delete(previewPath);
  });

  pendingPreviewPromises.set(previewPath, promise);
  return promise;
}

/**
 * Shared bounded warm-up helper for folders and their contained apps.
 * Deduplicates app paths and runs through the bounded concurrency queue.
 */
export async function prewarmFoldersIcons(folders: Folder[]): Promise<boolean> {
  cleanupLegacyIconCachesOnce();
  let anyUpdated = false;

  // 1. Prioritize custom folder vector icons & visible 2x2 folder previews first
  const customVectorIcons = folders.filter(
    (folder) =>
      folder.icon &&
      isLocalAbsolutePath(folder.icon) &&
      /\.(ico|icns)$/i.test(folder.icon) &&
      fsSync.existsSync(folder.icon),
  );

  if (customVectorIcons.length > 0) {
    const converted = await Promise.all(
      customVectorIcons.map(async (folder) => {
        const result = await prepareCustomFolderIcon(folder.icon!);
        return result !== folder.icon;
      }),
    );
    if (converted.some(Boolean)) {
      anyUpdated = true;
    }
  }

  const foldersNeedingPreview = folders.filter(
    (folder) =>
      folder.previewStyle !== "plain" &&
      !hasUsableCustomIcon(folder.icon) &&
      folder.apps &&
      folder.apps.length > 0 &&
      !getFolderPreviewIconSync(folder),
  );

  if (foldersNeedingPreview.length > 0) {
    const previews = await Promise.all(
      foldersNeedingPreview.map((folder) => generateFolderPreviewIcon(folder)),
    );
    if (previews.some(Boolean)) {
      anyUpdated = true;
    }
  }

  // 2. Defer remaining inner app icons & item-level vector icons so dashboard renders without waiting
  setTimeout(() => {
    const uniqueAppPaths = new Set<string>();
    for (const folder of folders) {
      for (const app of folder.apps) {
        const itemType = getItemType(app);
        if (
          (itemType === "app" ||
            itemType === "folder" ||
            itemType === "file") &&
          !isItemMissing(app) &&
          !getHighResAppIconSync(app.path)
        ) {
          uniqueAppPaths.add(app.path);
        }
      }
    }

    if (uniqueAppPaths.size > 0) {
      if (IS_WINDOWS) {
        const batchItems: Array<{
          targetPath: string;
          cacheKey: string;
          outputPng: string;
        }> = [];
        const seenKeys = new Set<string>();
        for (const appPath of uniqueAppPaths) {
          const cacheKey = normalizePathKey(appPath);
          if (seenKeys.has(cacheKey)) continue;
          seenKeys.add(cacheKey);
          if (
            pendingIconPromises.has(cacheKey) ||
            getHighResAppIconSync(appPath)
          ) {
            continue;
          }
          const isShellTarget = isWindowsShellAppTarget(appPath);
          if (
            (isLocalAbsolutePath(appPath) || isShellTarget) &&
            (isShellTarget || fsSync.existsSync(appPath))
          ) {
            batchItems.push({
              targetPath: appPath,
              cacheKey,
              outputPng: getCachedPngPath(appPath),
            });
          }
        }
        if (batchItems.length > 0) {
          const cacheDir = path.join(
            environment.supportPath,
            "cached_app_icons_v2",
          );
          // 동시 개별 추출과 충돌하지 않도록 공용 동시성 큐에서 배치 작업을 실행하고,
          // 각 항목의 Promise를 즉시 pendingIconPromises에 등록합니다.
          const batchPromise = runWithConcurrencyLimit(async () => {
            await fs.mkdir(cacheDir, { recursive: true });
            await extractIconsBatchViaPowerShell(
              batchItems.map(({ targetPath, outputPng }) => ({
                targetPath,
                outputPng,
              })),
            );
          }).catch(() => {});

          for (const entry of batchItems) {
            const itemPromise: Promise<string | null> = batchPromise
              .then(async () => {
                if (await pathExistsAsync(entry.outputPng)) {
                  inMemoryIconCache.set(entry.cacheKey, entry.outputPng);
                  missingCachedIconChecks.delete(entry.cacheKey);
                  return entry.outputPng;
                }
                return null;
              })
              .catch(() => null)
              .finally(() => {
                if (pendingIconPromises.get(entry.cacheKey) === itemPromise) {
                  pendingIconPromises.delete(entry.cacheKey);
                }
              });
            pendingIconPromises.set(entry.cacheKey, itemPromise);
          }
        }
      } else {
        for (const appPath of uniqueAppPaths) {
          void getHighResAppIcon(appPath);
        }
      }
    }

    for (const folder of folders) {
      for (const app of folder.apps) {
        if (
          app.customIcon &&
          isLocalAbsolutePath(app.customIcon) &&
          /\.(ico|icns)$/i.test(app.customIcon) &&
          fsSync.existsSync(app.customIcon)
        ) {
          void prepareCustomFolderIcon(app.customIcon);
        }
      }
    }
  }, 120);

  return anyUpdated;
}

/**
 * Resolves a local custom icon path with a short-lived cache to avoid repeated stat/exists calls during render.
 */
function resolveCachedLocalCustomIcon(iconPath: string): string | null {
  const now = Date.now();
  const cached = resolvedCustomIconCache.get(iconPath);
  if (cached && now - cached.timestamp < CUSTOM_ICON_CACHE_TTL_MS) {
    return cached.source;
  }

  if (!fsSync.existsSync(iconPath)) {
    resolvedCustomIconCache.set(iconPath, { timestamp: now, source: null });
    return null;
  }

  let resolved = iconPath;
  if (/\.(ico|icns)$/i.test(iconPath)) {
    let convertedPath = getCustomFolderIconCachePath(iconPath);
    try {
      const stat = fsSync.statSync(iconPath);
      const mtimePath = getCustomFolderIconCachePath(iconPath, stat.mtimeMs);
      if (fsSync.existsSync(mtimePath)) {
        resolved = mtimePath;
        resolvedCustomIconCache.set(iconPath, {
          timestamp: now,
          source: resolved,
        });
        return resolved;
      }
      convertedPath = mtimePath;
    } catch {
      // Fallback to unversioned cache path if stat fails
    }

    if (fsSync.existsSync(convertedPath)) {
      resolved = convertedPath;
      resolvedCustomIconCache.set(iconPath, {
        timestamp: now,
        source: resolved,
      });
      return resolved;
    }

    try {
      fsSync.mkdirSync(path.dirname(convertedPath), { recursive: true });
    } catch {
      // Ignore directory creation failure
    }
    const convertTask = IS_WINDOWS
      ? convertCustomIconViaPowerShell(iconPath, convertedPath)
      : execFileAsync("sips", [
          "-s",
          "format",
          "png",
          "-Z",
          "256",
          iconPath,
          "--out",
          convertedPath,
        ]);
    void convertTask
      .then(() => {
        resolvedCustomIconCache.delete(iconPath);
      })
      .catch(() => {});
  }

  resolvedCustomIconCache.set(iconPath, { timestamp: now, source: resolved });
  return resolved;
}

/**
 * Resolves an item's custom icon override path (if valid and available on disk).
 */
export function resolveItemCustomIconSource(
  customIcon?: string,
): string | null {
  if (!customIcon || !isCustomIconFile(customIcon)) {
    return null;
  }
  if (BUILTIN_ASSET_ICONS.has(customIcon)) {
    return customIcon;
  }
  if (isLocalAbsolutePath(customIcon)) {
    return resolveCachedLocalCustomIcon(customIcon);
  }
  return null;
}

/**
 * Resolves a single icon string to a Raycast image source without blocking render.
 */
function resolveSingleIconSource(iconValue?: string): { source: string } {
  if (!iconValue || !isCustomIconFile(iconValue)) {
    return { source: "glass_folder.png" };
  }

  if (BUILTIN_ASSET_ICONS.has(iconValue)) {
    return { source: iconValue };
  }

  if (isLocalAbsolutePath(iconValue)) {
    const resolved = resolveCachedLocalCustomIcon(iconValue);
    return { source: resolved ?? "glass_folder.png" };
  }

  return { source: "glass_folder.png" };
}

/**
 * Checks whether a stored custom icon value actually points to an existing built-in asset or local file.
 */
function hasUsableCustomIcon(iconValue?: string): boolean {
  if (!iconValue || !isCustomIconFile(iconValue)) return false;
  if (BUILTIN_ASSET_ICONS.has(iconValue)) return true;
  return (
    isLocalAbsolutePath(iconValue) &&
    resolveCachedLocalCustomIcon(iconValue) !== null
  );
}

/**
 * Synchronously checks if a website favicon is already cached on disk.
 */
export function getCachedFaviconSync(url: string): string | null {
  let hostname = "";
  try {
    hostname = new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
  if (!hostname) return null;

  const mem = inMemoryFaviconCache.get(hostname);
  if (mem !== undefined) {
    return mem;
  }

  const negativeAt = missingFaviconChecks.get(hostname);
  if (
    negativeAt !== undefined &&
    Date.now() - negativeAt < NEGATIVE_CHECK_TTL_MS
  ) {
    return null;
  }

  const hash = crypto.createHash("md5").update(hostname).digest("hex");
  const cachePath = path.join(
    environment.supportPath,
    "cached_favicons",
    `${hash}.png`,
  );
  try {
    if (fsSync.existsSync(cachePath)) {
      inMemoryFaviconCache.set(hostname, cachePath);
      missingFaviconChecks.delete(hostname);
      return cachePath;
    }
  } catch {
    // Ignore read error
  }
  missingFaviconChecks.set(hostname, Date.now());
  return null;
}

/**
 * Downloads and caches a website favicon PNG in the background for instant future renders.
 */
export async function cacheFaviconAsync(url: string): Promise<string | null> {
  let hostname = "";
  try {
    hostname = new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
  if (!hostname) return null;

  const existingSync = getCachedFaviconSync(url);
  if (existingSync) return existingSync;

  const pending = pendingFaviconPromises.get(hostname);
  if (pending) return pending;

  const promise = (async (): Promise<string | null> => {
    try {
      const cacheDir = path.join(environment.supportPath, "cached_favicons");
      await fs.mkdir(cacheDir, { recursive: true });
      const hash = crypto.createHash("md5").update(hostname).digest("hex");
      const cachePath = path.join(cacheDir, `${hash}.png`);

      const sources = [
        `https://www.google.com/s2/favicons?sz=128&domain=${encodeURIComponent(hostname)}`,
        `https://api.ray.so/favicon?url=${encodeURIComponent(hostname)}&size=64`,
      ];

      for (const endpoint of sources) {
        try {
          const response = await fetch(endpoint, {
            signal: AbortSignal.timeout(4000),
          });
          if (!response.ok) continue;
          const contentType = response.headers.get("content-type") || "";
          if (!contentType.startsWith("image/")) continue;
          const buf = Buffer.from(await response.arrayBuffer());
          if (buf.length < 32) continue;
          await fs.writeFile(cachePath, buf);
          inMemoryFaviconCache.set(hostname, cachePath);
          missingFaviconChecks.delete(hostname);
          return cachePath;
        } catch {
          // Try next favicon provider
        }
      }
    } catch {
      // Ignore cache failure
    }
    return null;
  })().finally(() => {
    pendingFaviconPromises.delete(hostname);
  });

  pendingFaviconPromises.set(hostname, promise);
  return promise;
}

/**
 * Returns a safe image source for rendering a folder in Raycast.
 * 1. Custom image if specified and available
 * 2. Classic default_folder.png if previewStyle === "plain"
 * 3. 2x2 live preview if apps are present
 * 4. Fallback to translucent glass box
 */
export function getFolderIconSource(folderOrIcon?: Folder | string): {
  source: string;
} {
  if (!folderOrIcon) {
    return { source: "glass_folder.png" };
  }

  if (typeof folderOrIcon === "string") {
    return resolveSingleIconSource(folderOrIcon);
  }

  const folder = folderOrIcon;

  // 1. User specified a valid custom image file
  if (hasUsableCustomIcon(folder.icon)) {
    return resolveSingleIconSource(folder.icon);
  }

  // 2. Classic plain folder explicitly selected
  if (folder.previewStyle === "plain") {
    return { source: "default_folder.png" };
  }

  // 3. Empty folder without apps -> translucent glass squircle
  if (!folder.apps || folder.apps.length === 0) {
    return { source: "glass_folder.png" };
  }

  // 4. Folder with apps -> return cached 2x2 preview synchronously
  const syncPreview = getFolderPreviewIconSync(folder);
  if (syncPreview) {
    return { source: syncPreview };
  }

  // Generate in background on first frame while showing glass_folder.png
  void generateFolderPreviewIcon(folder);
  return { source: "glass_folder.png" };
}
