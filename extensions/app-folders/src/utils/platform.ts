import { Cache, environment } from "@raycast/api";
import { spawn } from "child_process";
import crypto from "crypto";
import fsSync from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";

// 현재 실행 환경이 Windows인지 판별 (macOS와 Windows 분기 기준)
export const IS_WINDOWS = process.platform === "win32";

export interface LnkTargetInfo {
  targetPath: string;
  arguments: string;
  iconLocation: string;
}

const LNK_CACHE_NAMESPACE = "win_lnk_targets_v1";
const LNK_CACHE_KEY = "targets_map_v1";
let lnkCacheInstance: Cache | null | undefined;
let memoryLnkTargets: Record<string, LnkTargetInfo> | null = null;

function getLnkCache(): Cache | null {
  if (lnkCacheInstance !== undefined) return lnkCacheInstance;
  try {
    fsSync.mkdirSync(environment.supportPath, { recursive: true });
    lnkCacheInstance = new Cache({ namespace: LNK_CACHE_NAMESPACE });
  } catch {
    lnkCacheInstance = null;
  }
  return lnkCacheInstance;
}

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
function stripTrailingPathSlashes(p: string): string {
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
 * Windows 환경에서 PowerShell 스크립트를 UTF-8 출력 및 환경변수 전달 방식으로 안전하게 실행합니다.
 * 인자를 문자열 보간 대신 `envVars`로 전달하므로 경로 특수문자/인젝션 위험이 없습니다.
 */
export function runWinPowerShell(
  script: string,
  envVars?: Record<string, string>,
  timeoutMs = 15000,
): Promise<string> {
  if (!IS_WINDOWS) {
    return Promise.reject(
      new Error("PowerShell execution is only supported on Windows."),
    );
  }

  return new Promise((resolve, reject) => {
    // 한국어 등 비ASCII 경로/앱 이름이 깨지지 않도록 UTF-8 입출력 인코딩을 강제하고,
    // 모듈 로드 진행률 CLIXML 노이즈를 억제합니다.
    const fullScript = `$ProgressPreference = 'SilentlyContinue'\n[Console]::OutputEncoding = [System.Text.Encoding]::UTF8\n${script}`;
    const encoded = Buffer.from(fullScript, "utf16le").toString("base64");

    // Windows PowerShell 5.1의 `-Command -` stdin 파싱 버그(here-string/Add-Type 이후 조기 종료)를 피하기 위해
    // -EncodedCommand를 우선 사용하고, 명령행 길이 제한을 넘는 경우에만 임시 .ps1 파일로 실행합니다.
    let psArgs: string[];
    let tempScriptPath: string | null = null;
    if (encoded.length <= 28000) {
      psArgs = [
        "-NoLogo",
        "-NoProfile",
        "-NonInteractive",
        "-EncodedCommand",
        encoded,
      ];
    } else {
      tempScriptPath = path.join(
        os.tmpdir(),
        `raycast-ps-${crypto.randomUUID()}.ps1`,
      );
      fsSync.writeFileSync(tempScriptPath, `\ufeff${fullScript}`, "utf8");
      psArgs = [
        "-NoLogo",
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        tempScriptPath,
      ];
    }

    const cleanupTempScript = () => {
      if (!tempScriptPath) return;
      const target = tempScriptPath;
      tempScriptPath = null;
      try {
        fsSync.unlinkSync(target);
      } catch {
        // Ignore temp file cleanup errors
      }
    };

    const child = spawn("powershell.exe", psArgs, {
      env: envVars ? { ...process.env, ...envVars } : process.env,
      windowsHide: true,
    });

    let stdout = "";
    let stderr = "";
    let finished = false;

    const timer = setTimeout(() => {
      if (finished) return;
      finished = true;
      child.kill();
      cleanupTempScript();
      reject(new Error(`PowerShell timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("error", (err) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      cleanupTempScript();
      reject(err);
    });
    child.on("close", (code) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      cleanupTempScript();
      if (code === 0) {
        resolve(stdout.replace(/\r?\n$/, ""));
      } else {
        reject(
          new Error(
            stderr.trim() || `PowerShell exited with status code ${code}`,
          ),
        );
      }
    });
  });
}

/**
 * 캐시된 Windows `.lnk` 바로가기 대상(`.exe`) 정보를 동기적으로 조회합니다.
 */
export function getCachedLnkTargetSync(lnkPath: string): LnkTargetInfo | null {
  const map = loadLnkTargetMap();
  return map[normalizePathKey(lnkPath)] ?? null;
}

/**
 * 여러 Windows `.lnk` 바로가기의 실제 대상 경로, 인자, 아이콘 위치를 한 번의 PowerShell 호출로 해석해 캐시합니다.
 */
export async function resolveWindowsLnkTargets(
  lnkPaths: string[],
  forceRefresh = false,
): Promise<Map<string, LnkTargetInfo>> {
  const result = new Map<string, LnkTargetInfo>();
  if (!IS_WINDOWS || lnkPaths.length === 0) return result;

  const map = loadLnkTargetMap();
  const toResolve: string[] = [];

  for (const rawPath of lnkPaths) {
    if (!/\.lnk$/i.test(rawPath)) continue;
    const key = normalizePathKey(rawPath);
    const cached = map[key];
    if (!forceRefresh && cached) {
      result.set(key, cached);
    } else {
      toResolve.push(rawPath);
    }
  }

  if (toResolve.length === 0) return result;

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
      { LNK_LIST_JSON: JSON.stringify(toResolve) },
      20000,
    );
    const trimmed = rawOut.trim();
    if (!trimmed) return result;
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
    let updated = false;
    for (const entry of list) {
      if (!entry?.path) continue;
      const key = normalizePathKey(entry.path);
      const info: LnkTargetInfo = {
        targetPath: (entry.targetPath || "").trim(),
        arguments: (entry.arguments || "").trim(),
        iconLocation: (entry.iconLocation || "").trim(),
      };
      map[key] = info;
      result.set(key, info);
      updated = true;
    }
    if (updated) {
      try {
        getLnkCache()?.set(LNK_CACHE_KEY, JSON.stringify(map));
      } catch {
        // 디스크 캐시 저장 실패는 무시
      }
    }
  } catch {
    // 바로가기 해석 실패 시 빈 맵으로 안전하게 폴백
  }

  return result;
}
