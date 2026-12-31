import { Cache, environment } from "@raycast/api";
import { runPowerShellScript } from "@raycast/utils";
import fsSync from "fs";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";

// 현재 실행 환경이 Windows인지 판별 (macOS와 Windows 분기 기준)
export const IS_WINDOWS = process.platform === "win32";

interface LnkTargetInfo {
  targetPath: string;
  arguments: string;
  iconLocation: string;
  mtimeMs?: number;
  size?: number;
}

const LNK_CACHE_NAMESPACE = "win_lnk_targets_v1";
const LNK_CACHE_KEY = "targets_map_v2";
let supportPathEnsured = false;
let memoryLnkTargets: Record<string, LnkTargetInfo> | null = null;

function ensureSupportPathOnce(): void {
  if (supportPathEnsured) return;
  fsSync.mkdirSync(environment.supportPath, { recursive: true });
  supportPathEnsured = true;
}

/**
 * Creates a lazy, error-safe Raycast `Cache` getter bound to a namespace.
 */
export function createSafeCacheGetter(namespace: string): () => Cache | null {
  let instance: Cache | null | undefined;
  return () => {
    if (instance !== undefined) return instance;
    try {
      ensureSupportPathOnce();
      instance = new Cache({ namespace });
    } catch {
      instance = null;
    }
    return instance;
  };
}

/**
 * Atomically writes text or binary data to disk via a temp file + rename.
 */
export async function writeFileAtomic(
  targetPath: string,
  data: string | Uint8Array,
): Promise<void> {
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
  try {
    await fs.writeFile(tmpPath, data);
    await fs.rename(tmpPath, targetPath);
  } catch (err) {
    await fs.unlink(tmpPath).catch(() => {});
    throw err;
  }
}

const getLnkCache = createSafeCacheGetter(LNK_CACHE_NAMESPACE);

function loadLnkTargetMap(): Record<string, LnkTargetInfo> {
  if (memoryLnkTargets !== null) return memoryLnkTargets;
  try {
    const raw = getLnkCache()?.get(LNK_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, LnkTargetInfo>;
      if (parsed && typeof parsed === "object") {
        memoryLnkTargets = parsed;
        return memoryLnkTargets;
      }
    }
  } catch {
    // 손상된 캐시는 무시하고 새로 구성
  }
  memoryLnkTargets = {};
  return memoryLnkTargets;
}

/**
 * Windows UWP / Microsoft Store 앱 실행용 `shell:AppsFolder\...` 식별자인지 확인합니다.
 */
export function isWindowsShellAppTarget(p: string): boolean {
  return /^shell:AppsFolder\\[A-Za-z0-9._\-!]+$/i.test(p.trim());
}

/**
 * 현재 OS에서 유효한 로컬 절대 경로(macOS `/...`, Windows `C:\...` 또는 UNC `\\server\share`)인지 검사합니다.
 */
export function isLocalAbsolutePath(p?: string): boolean {
  if (!p) return false;
  const trimmed = p.trim();
  if (!trimmed) return false;
  if (IS_WINDOWS) {
    return (
      /^[a-zA-Z]:[\\/]/.test(trimmed) ||
      /^\\\\[^\\/?*<>|]+\\[^\\/?*<>|]+/.test(trimmed)
    );
  }
  return trimmed.startsWith("/");
}

/**
 * JSON 백업 복원 및 실행 시 보안상 차단해야 하는 위험한 스크립트 확장자인지 확인합니다.
 */
export function isBlockedScriptPath(p: string): boolean {
  if (IS_WINDOWS) {
    return /\.(bat|cmd|ps1|vbs|vbe|js|jse|wsf|wsh|hta|scr|msi|msp|reg|com|pif)$/i.test(
      p.trim(),
    );
  }
  return /\.(sh|command|zsh|bash)$/i.test(p.trim());
}

/**
 * 로컬 경로 끝의 불필요한 슬래시(`/` 또는 `\`)를 제거합니다.
 * 루트 경로(`/` 또는 `C:\`)는 보존합니다.
 */
export function stripTrailingPathSlashes(p: string): string {
  if (IS_WINDOWS) {
    if (/^[a-zA-Z]:[\\/]+$/.test(p)) {
      return `${p[0]}:\\`;
    }
    return p.replace(/[\\/]+$/, "");
  }
  return p === "/" ? "/" : p.replace(/\/+$/, "");
}

/**
 * 실행 파일(앱) 경로인지 확장자 또는 UWP AppID 기준으로 판별합니다.
 */
export function isAppFilePath(p: string): boolean {
  const trimmed = stripTrailingPathSlashes(p.trim());
  if (IS_WINDOWS) {
    return (
      /\.(exe|lnk|appref-ms)$/i.test(trimmed) ||
      isWindowsShellAppTarget(trimmed)
    );
  }
  return trimmed.toLowerCase().endsWith(".app");
}

/**
 * 파일명이나 경로 끝의 OS별 앱 확장자(`.app`, `.exe`, `.lnk`, `.appref-ms`)를 제거합니다.
 */
export function stripAppExtension(nameOrPath: string): string {
  return nameOrPath
    .replace(/[\\/]+$/, "")
    .replace(/\.(app|exe|lnk|appref-ms)$/i, "");
}

/**
 * 경로 비교 및 중복 제거를 위한 정규화 키를 반환합니다.
 * Windows 로컬 경로 및 shell:AppsFolder 대상은 대소문자를 구분하지 않으므로 정규화 후 소문자로 통일하며,
 * URL/딥링크는 경로와 쿼리 대소문자·슬래시를 그대로 보존합니다.
 */
export function normalizePathKey(p: string): string {
  const trimmed = p.trim();
  if (IS_WINDOWS) {
    if (isLocalAbsolutePath(trimmed) || isWindowsShellAppTarget(trimmed)) {
      return path.win32
        .normalize(stripTrailingPathSlashes(trimmed))
        .toLowerCase();
    }
    return trimmed;
  }
  if (trimmed.startsWith("/")) {
    return stripTrailingPathSlashes(trimmed);
  }
  return trimmed;
}

/**
 * 클립보드에서 읽은 `file://` URI 또는 따옴표로 감싸진 로컬 파일 경로를 안전하게 디코딩합니다.
 * Windows 탐색기의 '경로로 복사'는 양쪽 큰따옴표(`"C:\..."`)를 포함하므로 함께 제거합니다.
 */
export function decodeClipboardFilePath(rawCandidate: string): string {
  let trimmed = rawCandidate.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  if (!trimmed) return "";

  if (/^file:\/\//i.test(trimmed)) {
    try {
      return stripTrailingPathSlashes(fileURLToPath(trimmed));
    } catch {
      const stripped = decodeURIComponent(trimmed.replace(/^file:\/\//i, ""));
      // Windows file:///C:/... 형태에서 선행 슬래시 제거
      if (IS_WINDOWS && /^\/[a-zA-Z]:[\\/]/.test(stripped)) {
        return stripTrailingPathSlashes(
          path.win32.normalize(stripped.slice(1)),
        );
      }
      return stripTrailingPathSlashes(stripped);
    }
  }
  return stripTrailingPathSlashes(trimmed);
}

/**
 * Windows 환경에서 `@raycast/utils`의 `runPowerShellScript`를 통해 PowerShell 스크립트를 실행합니다.
 * PowerShell 5.1의 `-Command -` 다중 줄/here-string/인코딩 문제를 피하기 위해
 * 환경변수 값과 스크립트를 순수 ASCII Base64로 인코딩한 단일 행 부트스트래퍼로 전달합니다.
 */
export async function runWinPowerShell(
  script: string,
  envVars?: Record<string, string>,
  timeoutMs = 15000,
): Promise<string> {
  if (!IS_WINDOWS) {
    throw new Error("PowerShell execution is only supported on Windows.");
  }

  let envSetup = "";
  for (const [key, value] of Object.entries(envVars ?? {})) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      throw new Error(`Invalid PowerShell environment variable name: ${key}`);
    }
    const valB64 = Buffer.from(String(value), "utf8").toString("base64");
    envSetup += `[System.Environment]::SetEnvironmentVariable('${key}', [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${valB64}')), 'Process'); `;
  }

  const scriptB64 = Buffer.from(script, "utf8").toString("base64");
  const bootstrapScript = `$ProgressPreference = 'SilentlyContinue'; [Console]::OutputEncoding = [System.Text.Encoding]::UTF8; try { ${envSetup}& ([scriptblock]::Create([System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${scriptB64}')))) } catch { [Console]::Error.WriteLine($_.ToString()); exit 1 }\n`;

  const output = await runPowerShellScript(bootstrapScript, {
    timeout: timeoutMs,
  });
  return output.replace(/\r?\n$/, "");
}

function isCachedLnkStatFresh(
  stat: { mtimeMs: number; size: number },
  cached: LnkTargetInfo,
): boolean {
  return (
    cached.mtimeMs !== undefined &&
    cached.size !== undefined &&
    Math.abs(stat.mtimeMs - cached.mtimeMs) <= 1 &&
    stat.size === cached.size
  );
}

/**
 * 캐시된 Windows `.lnk` 바로가기 대상(`.exe`) 정보를 동기적으로 조회합니다.
 * 파일 수정 시각 또는 크기가 달라졌다면 오래된 캐시를 무효화하고 `null`을 반환합니다.
 */
export function getCachedLnkTargetSync(lnkPath: string): LnkTargetInfo | null {
  const map = loadLnkTargetMap();
  const key = normalizePathKey(lnkPath);
  const cached = map[key];
  if (!cached) return null;

  try {
    const stat = fsSync.statSync(lnkPath);
    if (!isCachedLnkStatFresh(stat, cached)) {
      delete map[key];
      return null;
    }
    return cached;
  } catch {
    delete map[key];
    return null;
  }
}

/**
 * 여러 Windows `.lnk` 바로가기의 실제 대상 경로, 인자, 아이콘 위치를 한 번의 PowerShell 호출로 해석해 캐시합니다.
 * 파일 mtime/size가 변경되었거나 `forceRefresh`가 true이면 캐시를 무시하고 다시 해석합니다.
 */
export async function resolveWindowsLnkTargets(
  lnkPaths: string[],
  forceRefresh = false,
): Promise<Map<string, LnkTargetInfo>> {
  const result = new Map<string, LnkTargetInfo>();
  if (!IS_WINDOWS || lnkPaths.length === 0) return result;

  const map = loadLnkTargetMap();
  let mapDirty = false;
  const dedupedByKey = new Map<string, string>();
  for (const rawPath of lnkPaths) {
    if (!/\.lnk$/i.test(rawPath)) continue;
    const key = normalizePathKey(rawPath);
    if (!dedupedByKey.has(key)) {
      dedupedByKey.set(key, rawPath);
    }
  }

  const statEntries = await Promise.all(
    Array.from(dedupedByKey.entries()).map(async ([key, rawPath]) => ({
      key,
      rawPath,
      stat: await fs.stat(rawPath).catch(() => null),
    })),
  );

  const toResolve: Array<{
    rawPath: string;
    key: string;
    mtimeMs: number;
    size: number;
  }> = [];

  for (const { key, rawPath, stat } of statEntries) {
    if (!stat) {
      if (key in map) {
        delete map[key];
        mapDirty = true;
      }
      continue;
    }
    const cached = map[key];
    if (!forceRefresh && cached && isCachedLnkStatFresh(stat, cached)) {
      result.set(key, cached);
    } else {
      toResolve.push({
        rawPath,
        key,
        mtimeMs: stat.mtimeMs,
        size: stat.size,
      });
    }
  }

  if (toResolve.length === 0) {
    if (mapDirty) {
      try {
        getLnkCache()?.set(LNK_CACHE_KEY, JSON.stringify(map));
      } catch {
        // 디스크 캐시 저장 실패는 무시
      }
    }
    return result;
  }

  const statByKey = new Map(
    toResolve.map((item) => [
      item.key,
      { mtimeMs: item.mtimeMs, size: item.size },
    ]),
  );

  const psScript = `
$paths = $env:LNK_LIST_JSON | ConvertFrom-Json
$shell = New-Object -ComObject WScript.Shell
$items = @()
foreach ($p in $paths) {
  try {
    if (Test-Path -LiteralPath $p) {
      $sc = $shell.CreateShortcut($p)
      $items += [PSCustomObject]@{
        path = $p
        targetPath = [string]$sc.TargetPath
        arguments = [string]$sc.Arguments
        iconLocation = [string]$sc.IconLocation
      }
    }
  } catch {}
}
$items | ConvertTo-Json -Compress
`;

  try {
    const rawOut = await runWinPowerShell(
      psScript,
      { LNK_LIST_JSON: JSON.stringify(toResolve.map((item) => item.rawPath)) },
      20000,
    );
    const trimmed = rawOut.trim();
    const resolvedKeys = new Set<string>();
    if (trimmed) {
      const parsed = JSON.parse(trimmed) as
        | Array<{
            path?: string;
            targetPath?: string;
            arguments?: string;
            iconLocation?: string;
          }>
        | {
            path?: string;
            targetPath?: string;
            arguments?: string;
            iconLocation?: string;
          };
      const list = Array.isArray(parsed) ? parsed : [parsed];
      for (const entry of list) {
        if (!entry?.path) continue;
        const key = normalizePathKey(entry.path);
        const statMeta = statByKey.get(key);
        const info: LnkTargetInfo = {
          targetPath: (entry.targetPath || "").trim(),
          arguments: (entry.arguments || "").trim(),
          iconLocation: (entry.iconLocation || "").trim(),
          mtimeMs: statMeta?.mtimeMs,
          size: statMeta?.size,
        };
        map[key] = info;
        result.set(key, info);
        resolvedKeys.add(key);
        mapDirty = true;
      }
    }
    for (const item of toResolve) {
      if (!resolvedKeys.has(item.key) && item.key in map) {
        delete map[item.key];
        mapDirty = true;
      }
    }
  } catch {
    // 바로가기 해석 실패 시 기존 반환 맵으로 안전하게 폴백
  }

  if (mapDirty) {
    try {
      getLnkCache()?.set(LNK_CACHE_KEY, JSON.stringify(map));
    } catch {
      // 디스크 캐시 저장 실패는 무시
    }
  }

  return result;
}

const uwpExecutableCache = new Map<string, string | null>();

/**
 * Windows UWP / Microsoft Store 앱(`shell:AppsFolder\<PackageFamilyName>!<AppId>`)의
 * 실제 실행 가능한 `.exe` 경로(AppExecutionAlias 우선, 없으면 패키지 내 Executable)를 해석합니다.
 */
export async function resolveWindowsUwpExecutable(
  shellTarget: string,
): Promise<string | null> {
  if (!IS_WINDOWS || !isWindowsShellAppTarget(shellTarget)) {
    return null;
  }

  const key = normalizePathKey(shellTarget);
  if (uwpExecutableCache.has(key)) {
    const cached = uwpExecutableCache.get(key) ?? null;
    if (!cached) {
      return null;
    }
    // AppExecutionAlias(%LOCALAPPDATA%\Microsoft\WindowsApps\*.exe)는 NTFS reparse point라
    // Node의 fsSync.existsSync()가 false를 반환할 수 있으므로 캐시된 절대 경로를 그대로 신뢰합니다.
    if (
      /\\microsoft\\windowsapps\\/i.test(cached) ||
      fsSync.existsSync(cached)
    ) {
      return cached;
    }
    uwpExecutableCache.delete(key);
  }

  const afterPrefix = shellTarget.trim().replace(/^shell:AppsFolder\\/i, "");
  const [familyName, appIdSuffix = ""] = afterPrefix.split("!", 2);
  if (!familyName) {
    uwpExecutableCache.set(key, null);
    return null;
  }

  const psScript = `
$family = $env:UWP_FAMILY
$aumidSuffix = $env:UWP_APPID
$pkg = Get-AppxPackage | Where-Object { $_.PackageFamilyName -ieq $family } | Select-Object -First 1
if (-not $pkg -or -not $pkg.InstallLocation) { exit 0 }
$manifestPath = Join-Path $pkg.InstallLocation 'AppxManifest.xml'
if (-not (Test-Path -LiteralPath $manifestPath)) { exit 0 }
[xml]$xml = Get-Content -LiteralPath $manifestPath -Raw
$apps = @($xml.Package.Applications.Application)
if ($apps.Count -eq 0) { exit 0 }
$match = $null
if ($aumidSuffix) {
  $match = $apps | Where-Object { $_.Id -ieq $aumidSuffix } | Select-Object -First 1
}
if (-not $match) {
  $match = $apps | Select-Object -First 1
}

# 1. AppExecutionAlias 우선 (%LOCALAPPDATA%\\Microsoft\\WindowsApps\\<Alias>)
$aliasNodes = @()
if ($match) {
  $aliasNodes = @($match.SelectNodes(".//*[local-name()='ExecutionAlias']"))
}
if ($aliasNodes.Count -eq 0 -and $apps.Count -eq 1) {
  $aliasNodes = @($xml.SelectNodes("//*[local-name()='ExecutionAlias']"))
}
$winAppsDir = Join-Path $env:LOCALAPPDATA 'Microsoft\\WindowsApps'
foreach ($node in $aliasNodes) {
  $alias = [string]$node.Alias
  if ($alias) {
    $aliasPath = Join-Path $winAppsDir $alias
    if (Test-Path -LiteralPath $aliasPath) {
      Write-Output $aliasPath
      exit 0
    }
  }
}

# 2. 패키지 설치 경로 내 Executable 폴백
if ($match -and $match.Executable) {
  $exeFull = Join-Path $pkg.InstallLocation ([string]$match.Executable)
  if (Test-Path -LiteralPath $exeFull) {
    Write-Output $exeFull
    exit 0
  }
}
`;

  try {
    const raw = await runWinPowerShell(
      psScript,
      {
        UWP_FAMILY: familyName,
        UWP_APPID: appIdSuffix,
      },
      15000,
    );
    const resolved = raw.trim();
    if (resolved && isLocalAbsolutePath(resolved)) {
      uwpExecutableCache.set(key, resolved);
      return resolved;
    }
  } catch {
    // 해석 실패 시 null 반환하여 호출부가 기본 브라우저 등으로 안전하게 폴백
  }

  uwpExecutableCache.set(key, null);
  return null;
}
