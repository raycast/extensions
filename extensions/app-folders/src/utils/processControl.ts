import { Alert, confirmAlert, showToast, Toast } from "@raycast/api";
import { runAppleScript, showFailureToast } from "@raycast/utils";
import { execFile } from "child_process";
import path from "path";
import { promisify } from "util";
import { AppItem } from "../types";
import { t } from "./i18n";
import { getCanonicalPath, getItemType } from "./itemHelpers";
import {
  getCachedLnkTargetSync,
  IS_WINDOWS,
  isWindowsShellAppTarget,
  normalizePathKey,
  resolveWindowsLnkTargets,
  runWinPowerShell,
} from "./platform";
import { getMirrorCache } from "./storage";

const execFileAsync = promisify(execFile);

const PROTECTED_MAC_BUNDLES = new Set(["Finder.app", "Raycast.app"]);
const PROTECTED_WIN_EXES = new Set(["explorer.exe", "raycast.exe"]);

// Short-lived cache so rapid re-renders don't spawn ps / PowerShell repeatedly
const RUNNING_APPS_CACHE_TTL_MS = 3000;
const RUNNING_APPS_MIRROR_KEY = "running_apps_v1";
let cachedRunningApps: { timestamp: number; paths: Set<string> } | null = null;
let lastPersistedRunningAppsJson: string | null = null;
let pendingRunningAppsPromise: Promise<Set<string>> | null = null;

/**
 * OS 기본 셸(Finder / Explorer)과 Raycast 자체 프로세스는 종료 대상에서 제외합니다.
 */
export function isProtectedApp(appPath: string): boolean {
  if (IS_WINDOWS) {
    const trimmed = appPath.trim();
    if (/^shell:AppsFolder\\raycast\.raycast_/i.test(trimmed)) {
      return true;
    }
    const base = path.win32.basename(trimmed).toLowerCase();
    if (
      PROTECTED_WIN_EXES.has(base) ||
      /^(raycast|file explorer|windows explorer)\.(lnk|appref-ms)$/i.test(base)
    ) {
      return true;
    }
    if (/\.lnk$/i.test(trimmed)) {
      const lnkTarget = getCachedLnkTargetSync(trimmed)?.targetPath;
      if (
        lnkTarget &&
        PROTECTED_WIN_EXES.has(path.win32.basename(lnkTarget).toLowerCase())
      ) {
        return true;
      }
    }
    return false;
  }
  return PROTECTED_MAC_BUNDLES.has(path.basename(appPath));
}

// Windows 11 기본 앱 별칭(.exe ↔ WindowsApps 실행 경로) 매핑
const WIN_SYSTEM_APP_ALIASES: Array<{
  system32Suffix: string;
  processRegex: RegExp;
}> = [
  {
    system32Suffix: "\\system32\\calc.exe",
    processRegex:
      /\\windowsapps\\microsoft\.windowscalculator_[^\\]*\\calculatorapp\.exe$/i,
  },
  {
    system32Suffix: "\\system32\\notepad.exe",
    processRegex:
      /\\windowsapps\\microsoft\.windowsnotepad_[^\\]*\\.*\\notepad\.exe$/i,
  },
  {
    system32Suffix: "\\system32\\mspaint.exe",
    processRegex: /\\windowsapps\\microsoft\.paint_[^\\]*\\.*\\mspaint\.exe$/i,
  },
];

// ApplicationFrameWindow 기반 UWP 창 조회/종료를 위한 공용 Win32 P/Invoke C# 헬퍼
const WIN_APPFRAME_CS = `
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class RaycastWinAppFrame {
  private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

  [DllImport("user32.dll")]
  private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

  [DllImport("user32.dll")]
  private static extern bool EnumChildWindows(IntPtr hWndParent, EnumWindowsProc lpEnumFunc, IntPtr lParam);

  [DllImport("user32.dll")]
  private static extern bool IsWindowVisible(IntPtr hWnd);

  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  private static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

  [DllImport("user32.dll")]
  private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

  [DllImport("user32.dll")]
  private static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

  private const uint WM_CLOSE = 0x0010;

  private static void ForEachHostedWindow(Action<IntPtr, uint> onChild) {
    EnumWindows((hwnd, _) => {
      if (!IsWindowVisible(hwnd)) return true;
      StringBuilder sb = new StringBuilder(64);
      GetClassName(hwnd, sb, sb.Capacity);
      if (sb.ToString() != "ApplicationFrameWindow") return true;
      EnumChildWindows(hwnd, (child, __) => {
        uint pid;
        GetWindowThreadProcessId(child, out pid);
        if (pid > 0) onChild(hwnd, pid);
        return true;
      }, IntPtr.Zero);
      return true;
    }, IntPtr.Zero);
  }

  public static bool HasOpenWindow(int[] targetPids) {
    HashSet<uint> pids = new HashSet<uint>();
    foreach (int id in targetPids) pids.Add((uint)id);
    bool found = false;
    ForEachHostedWindow((_, pid) => {
      if (pids.Contains(pid)) found = true;
    });
    return found;
  }

  public static int[] GetHostedPids() {
    HashSet<int> pids = new HashSet<int>();
    ForEachHostedWindow((_, pid) => pids.Add((int)pid));
    int[] arr = new int[pids.Count];
    pids.CopyTo(arr);
    return arr;
  }

  public static bool CloseHostedAppWindow(int targetPid) {
    uint pidFilter = (uint)targetPid;
    HashSet<IntPtr> matchedFrames = new HashSet<IntPtr>();
    ForEachHostedWindow((hwnd, pid) => {
      if (pid == pidFilter) matchedFrames.Add(hwnd);
    });
    bool posted = false;
    foreach (IntPtr hwnd in matchedFrames) {
      if (PostMessage(hwnd, WM_CLOSE, IntPtr.Zero, IntPtr.Zero)) {
        posted = true;
      }
    }
    return posted;
  }
}
`;

/**
 * Windows UWP (`shell:AppsFolder\...`) 및 Windows 11 기본 앱 별칭(`calc.exe`, `notepad.exe`, `mspaint.exe`)에
 * 대응하는 실제 `WindowsApps` 실행 프로세스 경로 정규식을 반환합니다.
 */
function getWindowsAliasPatterns(appPath: string): RegExp[] {
  const trimmed = appPath.trim();
  if (isWindowsShellAppTarget(trimmed)) {
    const afterPrefix = trimmed.replace(/^shell:AppsFolder\\/i, "");
    const familyName = afterPrefix.split("!")[0] ?? "";
    if (
      familyName.toLowerCase() === "windows.immersivecontrolpanel_cw5n1h2txyewy"
    ) {
      return [/\\immersivecontrolpanel\\systemsettings\.exe$/i];
    }
    const lastUnderscore = familyName.lastIndexOf("_");
    if (lastUnderscore > 0) {
      const pkgName = familyName
        .slice(0, lastUnderscore)
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const pubId = familyName
        .slice(lastUnderscore + 1)
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return [
        new RegExp(`\\\\windowsapps\\\\${pkgName}_[^\\\\]*_${pubId}\\\\`, "i"),
        new RegExp(`\\\\systemapps\\\\${pkgName}_${pubId}\\\\`, "i"),
      ];
    }
    return [];
  }

  const normalized = normalizePathKey(trimmed);
  for (const alias of WIN_SYSTEM_APP_ALIASES) {
    if (normalized.endsWith(alias.system32Suffix)) {
      return [alias.processRegex];
    }
  }
  return [];
}

/**
 * 폴더 내 앱 아이템이 현재 실행 중인지 판별합니다.
 * Windows `.lnk` 바로가기는 캐시된 실제 `.exe` 대상 경로와 대소문자 무시 비교를 함께 수행합니다.
 */
export function isAppItemRunning(
  item: AppItem,
  runningAll: Set<string>,
): boolean {
  if (getItemType(item) !== "app") return false;
  if (
    runningAll.has(item.path) ||
    runningAll.has(getCanonicalPath(item.path))
  ) {
    return true;
  }
  if (!IS_WINDOWS) return false;

  const normalized = normalizePathKey(item.path);
  if (runningAll.has(normalized)) {
    return true;
  }
  let targetForAlias = item.path;
  if (/\.lnk$/i.test(item.path)) {
    const lnkInfo = getCachedLnkTargetSync(item.path);
    if (lnkInfo?.targetPath) {
      if (runningAll.has(normalizePathKey(lnkInfo.targetPath))) {
        return true;
      }
      targetForAlias = lnkInfo.targetPath;
    }
  }

  const aliasPatterns = getWindowsAliasPatterns(targetForAlias);
  if (aliasPatterns.length > 0) {
    for (const runningPath of runningAll) {
      if (aliasPatterns.some((re) => re.test(runningPath))) {
        return true;
      }
    }
  }

  // 관리자 권한(UAC 상승) 프로세스(예: Taskmgr.exe)는 비권한 프로세스에서 Path를 읽을 수 없어
  // __procname__:<이름> 마커로 폴백 비교
  if (/\.exe$/i.test(targetForAlias)) {
    const exeBase = path.win32
      .basename(targetForAlias)
      .replace(/\.exe$/i, "")
      .toLowerCase();
    if (exeBase && runningAll.has(`__procname__:${exeBase}`)) {
      return true;
    }
  }
  return false;
}

/**
 * Invalidates the cached running-app set after launching or quitting apps.
 */
export function invalidateRunningAppsCache(): void {
  cachedRunningApps = null;
}

/**
 * Returns the cached running-app path set synchronously (from RAM or disk Cache mirror)
 * so cold worker launches render running indicators on Frame 1 without flickering.
 */
export function getCachedRunningAppPathsSync(): Set<string> | null {
  if (
    cachedRunningApps &&
    Date.now() - cachedRunningApps.timestamp < RUNNING_APPS_CACHE_TTL_MS
  ) {
    return cachedRunningApps.paths;
  }
  try {
    const raw = getMirrorCache()?.get(RUNNING_APPS_MIRROR_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        lastPersistedRunningAppsJson = raw;
        return new Set(
          parsed.filter((p): p is string => typeof p === "string"),
        );
      }
    }
  } catch {
    // Ignore disk cache read error
  }
  return null;
}

/**
 * Queries macOS for all currently running `.app` bundle paths via fast `ps`.
 */
export async function getRunningAppPaths(): Promise<Set<string>> {
  const now = Date.now();
  if (
    cachedRunningApps &&
    now - cachedRunningApps.timestamp < RUNNING_APPS_CACHE_TTL_MS
  ) {
    return cachedRunningApps.paths;
  }
  if (pendingRunningAppsPromise) {
    return pendingRunningAppsPromise;
  }

  pendingRunningAppsPromise = (async () => {
    try {
      const result = new Set<string>();
      if (IS_WINDOWS) {
        const psScript = `
$procs = @(Get-Process | Where-Object {
  ($_.Path -or $_.SessionId -gt 0) -and (
    $_.MainWindowHandle -ne [IntPtr]::Zero -or
    ($_.Threads | Where-Object { $_.WaitReason -ne [System.Diagnostics.ThreadWaitReason]::Suspended } | Select-Object -First 1)
  )
})
$hasSystemSettings = $false
foreach ($p in $procs) {
  if ($p.ProcessName -ieq 'SystemSettings') {
    $hasSystemSettings = $true
    break
  }
}

$keepSystemSettings = $true
if ($hasSystemSettings) {
  $hasFrameWindow = @(Get-Process -Name ApplicationFrameHost -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero }).Count -gt 0
  if (-not $hasFrameWindow) {
    $keepSystemSettings = $false
  } else {
    Add-Type @'
${WIN_APPFRAME_CS}
'@
    $ssPids = @($procs | Where-Object { $_.ProcessName -ieq 'SystemSettings' } | ForEach-Object { [int]$_.Id })
    $keepSystemSettings = [RaycastWinAppFrame]::HasOpenWindow($ssPids)
  }
}

$out = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
foreach ($p in $procs) {
  if (-not $keepSystemSettings -and $p.ProcessName -ieq 'SystemSettings') {
    continue
  }
  if ($p.Path) {
    [void]$out.Add($p.Path)
  } elseif ($p.SessionId -gt 0 -and $p.ProcessName) {
    [void]$out.Add("__procname__:$($p.ProcessName.ToLowerInvariant())")
  }
}
$out
`;
        const raw = await runWinPowerShell(psScript);
        for (const line of raw.split(/\r?\n/)) {
          const trimmed = line.trim();
          if (trimmed) {
            result.add(normalizePathKey(trimmed));
          }
        }
      } else {
        const { stdout } = await execFileAsync("/bin/ps", ["-axo", "comm"]);
        for (const line of stdout.split("\n")) {
          const idx = line.indexOf(".app/Contents/MacOS/");
          if (idx === -1) continue;
          // Exclude nested helper apps inside another .app bundle
          const bundlePath = line.slice(0, idx + 4).trim();
          if (!bundlePath || bundlePath.slice(0, -4).includes(".app/"))
            continue;
          result.add(bundlePath);
          result.add(getCanonicalPath(bundlePath));
        }
      }
      cachedRunningApps = { timestamp: Date.now(), paths: result };

      const serialized = JSON.stringify(Array.from(result).sort());
      if (lastPersistedRunningAppsJson !== serialized) {
        lastPersistedRunningAppsJson = serialized;
        getMirrorCache()?.set(RUNNING_APPS_MIRROR_KEY, serialized);
      }
      return result;
    } catch {
      return new Set<string>();
    } finally {
      pendingRunningAppsPromise = null;
    }
  })();

  return pendingRunningAppsPromise;
}

export async function getRunningUserAppPaths(): Promise<Set<string>> {
  const result = new Set<string>();
  try {
    if (IS_WINDOWS) {
      const psScript = `
$out = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
$procs = @(Get-Process | Where-Object {
  $_.Path -and
  $_.ProcessName -ine 'explorer' -and
  $_.ProcessName -ine 'Raycast' -and
  $_.MainWindowHandle -ne [IntPtr]::Zero
})
foreach ($p in $procs) {
  [void]$out.Add($p.Path)
}
$hasFrameWindow = @(Get-Process -Name ApplicationFrameHost -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero }).Count -gt 0
if ($hasFrameWindow) {
  try {
    Add-Type @'
${WIN_APPFRAME_CS}
'@
    foreach ($uwpPid in [RaycastWinAppFrame]::GetHostedPids()) {
      try {
        $proc = Get-Process -Id $uwpPid -ErrorAction SilentlyContinue
        if ($proc -and $proc.Path -and $proc.ProcessName -ine 'ApplicationFrameHost' -and $proc.ProcessName -ine 'Raycast' -and $proc.ProcessName -ine 'explorer') {
          [void]$out.Add($proc.Path)
        }
      } catch {}
    }
  } catch {}
}
$out
`;
      const raw = await runWinPowerShell(psScript);
      for (const line of raw.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (trimmed) result.add(normalizePathKey(trimmed));
      }
      return result;
    }

    const jxaScript = `
ObjC.import("AppKit");
function run() {
  const running = $.NSWorkspace.sharedWorkspace.runningApplications;
  const out = [];
  for (let i = 0; i < running.count; i++) {
    const app = running.objectAtIndex(i);
    if (app.terminated) continue;
    if (Number(app.activationPolicy) !== 0) continue;
    const url = app.bundleURL;
    if (!url || url.isNil()) continue;
    const p = ObjC.unwrap(url.path);
    if (p && p.endsWith(".app") && !p.includes(".app/Contents/")) {
      out.push(p);
    }
  }
  return JSON.stringify(Array.from(new Set(out)));
}
`;
    const raw = await runAppleScript(jxaScript, [], { language: "JavaScript" });
    const parsed = JSON.parse(raw || "[]");
    if (Array.isArray(parsed)) {
      for (const p of parsed) {
        if (typeof p === "string" && p.trim()) {
          result.add(p);
          result.add(getCanonicalPath(p));
        }
      }
    }
  } catch {
    return result;
  }
  return result;
}

/**
 * Windows에서 `.exe` 경로 목록 및 UWP/기본 앱 별칭 정규식에 해당하는 실행 중 프로세스를 종료합니다.
 * - 일반 종료(`force = false`): `CloseMainWindow()` 및 UWP 호스트 창 `WM_CLOSE` 전송만 수행해 저장되지 않은 작업 손실을 방지합니다.
 * - 강제 종료(`force = true`): 사용자가 확인 대화상자에서 승인한 경우에만 `Stop-Process -Force`를 실행합니다.
 */
async function quitWindowsTargets(
  targetPaths: string[],
  regexPatterns: string[],
  force = false,
): Promise<{ closedCount: number; remainingCount: number }> {
  if (targetPaths.length === 0 && regexPatterns.length === 0) {
    return { closedCount: 0, remainingCount: 0 };
  }

  const psScript = `
$targets = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
$rawTargets = $env:TARGET_PATHS_JSON | ConvertFrom-Json
foreach ($t in @($rawTargets)) {
  if ($t) { [void]$targets.Add([string]$t) }
}
$regexes = @()
$rawRegexes = $env:TARGET_REGEXES_JSON | ConvertFrom-Json
foreach ($pat in @($rawRegexes)) {
  if ($pat) {
    $regexes += [regex]::new([string]$pat, [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
  }
}

$matchedProcs = @()
foreach ($proc in (Get-Process | Where-Object {
  $_.Path -and
  $_.ProcessName -ine 'explorer' -and
  $_.ProcessName -ine 'Raycast' -and (
    $_.MainWindowHandle -ne [IntPtr]::Zero -or
    ($_.Threads | Where-Object { $_.WaitReason -ne [System.Diagnostics.ThreadWaitReason]::Suspended } | Select-Object -First 1)
  )
})) {
  $p = $proc.Path
  $matched = $targets.Contains($p)
  if (-not $matched) {
    foreach ($re in $regexes) {
      if ($re.IsMatch($p)) {
        $matched = $true
        break
      }
    }
  }
  if ($matched) {
    $matchedProcs += $proc
  }
}

$closedApps = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
$forceQuit = ($env:FORCE_QUIT -eq '1')

if ($forceQuit) {
  foreach ($proc in $matchedProcs) {
    try {
      Stop-Process -Id $proc.Id -Force -ErrorAction Stop
      [void]$closedApps.Add($proc.Path)
    } catch {}
  }
} else {
  # 1차: 메인 윈도우가 있는 프로세스는 정상 종료(CloseMainWindow) 시도
  foreach ($proc in $matchedProcs) {
    if ($proc.MainWindowHandle -ne [IntPtr]::Zero) {
      try {
        if ($proc.CloseMainWindow()) {
          [void]$closedApps.Add($proc.Path)
        }
      } catch {}
    }
  }

  # 2차: ApplicationFrameWindow 호스트를 쓰는 UWP 앱은 호스트 창에 WM_CLOSE(0x0010)만 전송해 정상 종료 시도
  $uwpCandidates = @($matchedProcs | Where-Object {
    -not $closedApps.Contains($_.Path) -and $_.MainWindowHandle -eq [IntPtr]::Zero
  })
  if ($uwpCandidates.Count -gt 0) {
    $hasFrameWindow = @(Get-Process -Name ApplicationFrameHost -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero }).Count -gt 0
    if ($hasFrameWindow) {
      try {
        Add-Type @'
${WIN_APPFRAME_CS}
'@
        foreach ($proc in $uwpCandidates) {
          try {
            if ([RaycastWinAppFrame]::CloseHostedAppWindow([int]$proc.Id)) {
              [void]$closedApps.Add($proc.Path)
            }
          } catch {}
        }
      } catch {}
    }
  }
}

$remainingApps = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
foreach ($proc in $matchedProcs) {
  if (-not $closedApps.Contains($proc.Path)) {
    [void]$remainingApps.Add($proc.Path)
  }
}

[PSCustomObject]@{
  closed = $closedApps.Count
  remaining = $remainingApps.Count
} | ConvertTo-Json -Compress
`;

  const rawOut = await runWinPowerShell(psScript, {
    TARGET_PATHS_JSON: JSON.stringify(targetPaths),
    TARGET_REGEXES_JSON: JSON.stringify(regexPatterns),
    FORCE_QUIT: force ? "1" : "0",
  });
  try {
    const parsed = JSON.parse(rawOut.trim()) as {
      closed?: number;
      remaining?: number;
    };
    return {
      closedCount: Number(parsed?.closed) || 0,
      remainingCount: Number(parsed?.remaining) || 0,
    };
  } catch {
    return { closedCount: 0, remainingCount: 0 };
  }
}

/**
 * Windows 앱 아이템(`.exe`, `.lnk`, `shell:AppsFolder\...`)에서 실제 종료 대상 `.exe` 경로 및 별칭 정규식 목록을 추출합니다.
 */
async function resolveWindowsQuitTargets(
  items: AppItem[],
): Promise<{ exePaths: string[]; regexPatterns: string[] }> {
  const lnkItems = items.map((i) => i.path).filter((p) => /\.lnk$/i.test(p));
  const lnkMap =
    lnkItems.length > 0 ? await resolveWindowsLnkTargets(lnkItems) : new Map();

  const exePaths: string[] = [];
  const regexPatterns: string[] = [];
  for (const item of items) {
    if (isWindowsShellAppTarget(item.path)) {
      for (const re of getWindowsAliasPatterns(item.path)) {
        regexPatterns.push(re.source);
      }
      continue;
    }
    let candidate = item.path;
    if (/\.lnk$/i.test(item.path)) {
      const info = lnkMap.get(normalizePathKey(item.path));
      if (info?.targetPath) {
        candidate = info.targetPath;
      }
    }
    if (/\.exe$/i.test(candidate) && !isProtectedApp(candidate)) {
      exePaths.push(candidate);
      for (const re of getWindowsAliasPatterns(candidate)) {
        regexPatterns.push(re.source);
      }
    }
  }
  return {
    exePaths: Array.from(new Set(exePaths)),
    regexPatterns: Array.from(new Set(regexPatterns)),
  };
}

async function runMacTerminateScript(
  targetPaths: string[],
  force: boolean,
): Promise<number> {
  const action = force ? "forceTerminate" : "terminate";
  const jxaScript = `
ObjC.import("AppKit");
function run(argv) {
  const targets = new Set(JSON.parse(argv[0]));
  const running = $.NSWorkspace.sharedWorkspace.runningApplications;
  let quitCount = 0;
  for (let i = 0; i < running.count; i++) {
    const app = running.objectAtIndex(i);
    if (app.terminated) continue;
    const url = app.bundleURL;
    if (!url || url.isNil()) continue;
    const p = ObjC.unwrap(url.path);
    if (!p) continue;
    const resolved = ObjC.unwrap($(p).stringByResolvingSymlinksInPath);
    if (targets.has(p) || (resolved && targets.has(resolved))) {
      if (app.${action}) {
        quitCount += 1;
      }
    }
  }
  return String(quitCount);
}
`;
  const rawCount = await runAppleScript(
    jxaScript,
    [JSON.stringify(targetPaths)],
    { language: "JavaScript" },
  );
  return parseInt(rawCount, 10) || 0;
}

async function executeQuitTargets(
  items: AppItem[],
  force: boolean,
): Promise<{
  closedCount: number;
  remainingCount: number;
  hadTargets: boolean;
}> {
  const appTargets = items.filter(
    (item) => getItemType(item) === "app" && !isProtectedApp(item.path),
  );
  if (appTargets.length === 0) {
    return { closedCount: 0, remainingCount: 0, hadTargets: false };
  }

  let result: { closedCount: number; remainingCount: number };
  if (IS_WINDOWS) {
    const { exePaths, regexPatterns } =
      await resolveWindowsQuitTargets(appTargets);
    result = await quitWindowsTargets(exePaths, regexPatterns, force);
  } else {
    const targetPaths = Array.from(
      new Set(
        appTargets.flatMap((item) => [item.path, getCanonicalPath(item.path)]),
      ),
    );
    const closedCount = await runMacTerminateScript(targetPaths, force);
    result = { closedCount, remainingCount: 0 };
  }

  if (result.closedCount > 0) {
    invalidateRunningAppsCache();
  }
  return { ...result, hadTargets: true };
}

export async function quitSingleApp(app: AppItem): Promise<boolean> {
  if (getItemType(app) !== "app" || isProtectedApp(app.path)) {
    return false;
  }

  try {
    const { closedCount, remainingCount } = await executeQuitTargets(
      [app],
      false,
    );
    if (closedCount > 0) {
      await showToast({
        style: Toast.Style.Success,
        title: t.quitAppSuccessTitle(app.name),
      });
      return true;
    }
    if (remainingCount > 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: t.quitGracefulFailedTitle(app.name),
        message: t.quitGracefulFailedMessage,
      });
      return false;
    }
    await showToast({
      style: Toast.Style.Failure,
      title: t.noRunningAppsTitle,
    });
    return false;
  } catch (err) {
    await showFailureToast(err, { title: t.errorTitle });
    return false;
  }
}

export async function quitAllAppsInFolder(
  items: AppItem[],
  folderName: string,
): Promise<number> {
  try {
    const { closedCount, remainingCount, hadTargets } =
      await executeQuitTargets(items, false);
    if (!hadTargets || (closedCount === 0 && remainingCount === 0)) {
      await showToast({
        style: Toast.Style.Failure,
        title: t.noRunningAppsTitle,
      });
      return 0;
    }
    if (closedCount === 0 && remainingCount > 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: t.quitGracefulFailedAllTitle,
        message: t.quitGracefulFailedMessage,
      });
      return 0;
    }
    await showToast({
      style: Toast.Style.Success,
      title: t.quitAllSuccessTitle,
      message: t.quitAllSuccessMessage(closedCount, folderName),
    });
    return closedCount;
  } catch (err) {
    await showFailureToast(err, { title: t.errorTitle });
    return 0;
  }
}

export async function forceQuitSingleApp(app: AppItem): Promise<boolean> {
  if (getItemType(app) !== "app" || isProtectedApp(app.path)) {
    return false;
  }

  const confirmed = await confirmAlert({
    title: t.forceQuitConfirmTitle(app.name),
    message: t.forceQuitConfirmMessage,
    primaryAction: {
      title: t.forceQuitApp(app.name),
      style: Alert.ActionStyle.Destructive,
    },
  });
  if (!confirmed) return false;

  try {
    const { closedCount } = await executeQuitTargets([app], true);
    if (closedCount > 0) {
      await showToast({
        style: Toast.Style.Success,
        title: t.quitAppSuccessTitle(app.name),
      });
      return true;
    }
    await showToast({
      style: Toast.Style.Failure,
      title: t.noRunningAppsTitle,
    });
    return false;
  } catch (err) {
    await showFailureToast(err, { title: t.errorTitle });
    return false;
  }
}

export async function forceQuitAllAppsInFolder(
  items: AppItem[],
  folderName: string,
): Promise<number> {
  const hasTargets = items.some(
    (item) => getItemType(item) === "app" && !isProtectedApp(item.path),
  );
  if (!hasTargets) {
    await showToast({
      style: Toast.Style.Failure,
      title: t.noRunningAppsTitle,
    });
    return 0;
  }

  const confirmed = await confirmAlert({
    title: t.forceQuitAllConfirmTitle(folderName),
    message: t.forceQuitAllConfirmMessage,
    primaryAction: {
      title: t.forceQuitAllApps,
      style: Alert.ActionStyle.Destructive,
    },
  });
  if (!confirmed) return 0;

  try {
    const { closedCount } = await executeQuitTargets(items, true);
    if (closedCount === 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: t.noRunningAppsTitle,
      });
      return 0;
    }
    await showToast({
      style: Toast.Style.Success,
      title: t.quitAllSuccessTitle,
      message: t.quitAllSuccessMessage(closedCount, folderName),
    });
    return closedCount;
  } catch (err) {
    await showFailureToast(err, { title: t.errorTitle });
    return 0;
  }
}
