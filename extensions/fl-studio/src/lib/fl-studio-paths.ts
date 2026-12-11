import { execFile } from "node:child_process";
import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { posix, win32 } from "node:path";
import { promisify } from "node:util";
import { normalizePathForCompare } from "./paths.js";

const execFileAsync = promisify(execFile);

export type PrimaryProjectsSource = "preference" | "fl-studio-config" | "default-path";

export type ResolvedPrimaryProjectsFolder =
  | { status: "found"; path: string; source: PrimaryProjectsSource }
  | { status: "missing"; checkedPaths: string[]; message: string };

export const MISSING_PROJECTS_FOLDER_MESSAGE =
  "Could not automatically find FL Studio's configured Projects folder. Set your Projects folder (matching FL Studio's User data / Projects folder) in Extension Preferences.";

type ResolveOptions = {
  preferencePath?: string;
  platform?: NodeJS.Platform;
  homeDir?: string;
  env?: NodeJS.ProcessEnv;
  readFileFn?: (path: string, encoding: BufferEncoding) => Promise<string>;
  isDirectoryFn?: (path: string) => Promise<boolean>;
  queryWindowsRegistryFn?: (key: string, valueName?: string) => Promise<string | null>;
};

const REG_QUERY_TIMEOUT_MS = 2_000;

function pathModuleFor(platform: NodeJS.Platform) {
  return platform === "win32" ? win32 : posix;
}

function normalizeCandidatePath(rawPath: string, platform: NodeJS.Platform): string | null {
  const trimmed = rawPath.trim();
  if (!trimmed) return null;
  const pathMod = pathModuleFor(platform);
  const normalized = pathMod.normalize(trimmed);
  if (normalized.length > 1 && (normalized.endsWith("/") || normalized.endsWith("\\"))) {
    // Preserve drive roots like C:\ or /
    const root = pathMod.parse(normalized).root;
    if (normalized !== root) return normalized.slice(0, -1);
  }
  return normalized;
}

function decodeXmlEntities(text: string): string {
  return text.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/giu, (match, entity: string) => {
    const lower = entity.toLowerCase();
    if (lower === "amp") return "&";
    if (lower === "lt") return "<";
    if (lower === "gt") return ">";
    if (lower === "quot") return '"';
    if (lower === "apos") return "'";
    if (lower.startsWith("#x")) {
      const code = Number.parseInt(lower.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    if (lower.startsWith("#")) {
      const code = Number.parseInt(lower.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return match;
  });
}

function parseVersionParts(name: string): number[] | null {
  const match = /^FL Studio\s+(\d+(?:\.\d+)*)$/iu.exec(name.trim());
  if (!match) return null;
  return match[1].split(".").map((part) => Number.parseInt(part, 10));
}

export function compareFlStudioVersionNames(left: string, right: string): number {
  const leftParts = parseVersionParts(left);
  const rightParts = parseVersionParts(right);
  if (leftParts && rightParts) {
    const length = Math.max(leftParts.length, rightParts.length);
    for (let index = 0; index < length; index++) {
      const diff = (rightParts[index] ?? 0) - (leftParts[index] ?? 0);
      if (diff !== 0) return diff;
    }
  } else if (leftParts) {
    return -1;
  } else if (rightParts) {
    return 1;
  }
  return right.localeCompare(left, "en", { numeric: true });
}

function uniquePaths(paths: readonly string[], platform: NodeJS.Platform): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const candidate of paths) {
    const normalized = normalizeCandidatePath(candidate, platform);
    if (!normalized) continue;
    const key = normalizePathForCompare(normalized, platform);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(normalized);
  }
  return result;
}

/**
 * Parses macOS Image-Line `reg.xml` and returns candidate FL Studio Projects folder paths,
 * ordered from highest-version `NewProjectFolder` down to `<Shared data>/FL Studio/Projects`.
 */
export function parseMacRegXmlProjectsPaths(xml: string): string[] {
  const newProjectFolders: Array<{ versionKey: string; path: string }> = [];
  const sharedDataPaths: string[] = [];
  const keyStack: string[] = [];

  const tokenPattern = /<Key\s+Name="([^"]+)"\s*(\/?)>|<\/Key>|<Value\s+Name="([^"]+)"[^>]*>([\s\S]*?)<\/Value>/gu;
  for (const match of xml.matchAll(tokenPattern)) {
    const [full, openKeyName, selfClosing, valueName, rawValue] = match;
    if (openKeyName !== undefined) {
      if (!selfClosing) keyStack.push(decodeXmlEntities(openKeyName));
      continue;
    }
    if (full === "</Key>") {
      keyStack.pop();
      continue;
    }
    if (valueName === undefined) continue;

    const decodedName = decodeXmlEntities(valueName);
    const decodedValue = decodeXmlEntities(rawValue).trim();
    if (!decodedValue) continue;

    const lowerStack = keyStack.map((segment) => segment.toLowerCase());
    const imageLineIndex = lowerStack.indexOf("image-line");
    if (imageLineIndex === -1) continue;
    const relativeKeys = keyStack.slice(imageLineIndex + 1);
    const lowerRelative = lowerStack.slice(imageLineIndex + 1);

    if (
      decodedName.toLowerCase() === "shared data" &&
      lowerRelative.length >= 2 &&
      lowerRelative[0] === "shared" &&
      lowerRelative[1] === "paths"
    ) {
      sharedDataPaths.push(posix.join(decodedValue, "FL Studio", "Projects"));
      continue;
    }

    if (decodedName.toLowerCase() === "newprojectfolder" && relativeKeys.length >= 1) {
      const flKey = relativeKeys[0];
      if (/^fl studio\b/iu.test(flKey)) {
        newProjectFolders.push({ versionKey: flKey, path: decodedValue });
      }
    }
  }

  newProjectFolders.sort((a, b) => compareFlStudioVersionNames(a.versionKey, b.versionKey));
  return uniquePaths([...newProjectFolders.map(({ path }) => path), ...sharedDataPaths], "darwin");
}

function expandWindowsEnvVars(value: string, env: NodeJS.ProcessEnv): string {
  const byLower = new Map<string, string>();
  for (const [key, entry] of Object.entries(env)) {
    if (entry !== undefined) byLower.set(key.toLowerCase(), entry);
  }
  return value.replace(/%([^%]+)%/gu, (match, name: string) => byLower.get(name.toLowerCase()) ?? match);
}

export function parseWindowsRegQueryValue(
  output: string,
  valueName: string,
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  const escaped = valueName.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  const pattern = new RegExp(`^\\s*${escaped}\\s+(REG_(?:SZ|EXPAND_SZ))\\s+(.+?)\\s*$`, "imu");
  const match = pattern.exec(output);
  if (!match) return null;
  const raw = match[2].trim();
  if (!raw) return null;
  return match[1].toUpperCase() === "REG_EXPAND_SZ" ? expandWindowsEnvVars(raw, env) : raw;
}

export function parseWindowsFlStudioSubkeys(output: string): string[] {
  const subkeys: string[] = [];
  for (const line of output.split(/\r?\n/u)) {
    const trimmed = line.trim();
    const match = /^HKEY_CURRENT_USER\\Software\\Image-Line\\(FL Studio[^\\]*)$/iu.exec(trimmed);
    if (match) subkeys.push(match[1]);
  }
  return subkeys.sort(compareFlStudioVersionNames);
}

async function defaultIsDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

async function defaultQueryWindowsRegistry(key: string, valueName?: string): Promise<string | null> {
  const args = valueName ? ["query", key, "/v", valueName] : ["query", key];
  try {
    const { stdout } = await execFileAsync("reg", args, {
      timeout: REG_QUERY_TIMEOUT_MS,
      windowsHide: true,
    });
    return stdout;
  } catch {
    return null;
  }
}

async function detectWindowsConfigPaths(
  queryFn: (key: string, valueName?: string) => Promise<string | null>,
  env: NodeJS.ProcessEnv,
): Promise<string[]> {
  const candidates: string[] = [];
  const rootOutput = await queryFn("HKCU\\Software\\Image-Line");
  if (rootOutput) {
    const versionKeys = parseWindowsFlStudioSubkeys(rootOutput);
    for (const versionKey of versionKeys) {
      const generalOutput = await queryFn(`HKCU\\Software\\Image-Line\\${versionKey}\\General`, "NewProjectFolder");
      const folder = generalOutput ? parseWindowsRegQueryValue(generalOutput, "NewProjectFolder", env) : null;
      if (folder) candidates.push(folder);
    }
  }

  const sharedOutput = await queryFn("HKCU\\Software\\Image-Line\\Shared\\Paths", "Shared data");
  const sharedData = sharedOutput ? parseWindowsRegQueryValue(sharedOutput, "Shared data", env) : null;
  if (sharedData) {
    candidates.push(win32.join(sharedData, "FL Studio", "Projects"));
  }
  return uniquePaths(candidates, "win32");
}

export function defaultFlStudioProjectsPath(platform = process.platform, home = homedir()): string {
  return pathModuleFor(platform).join(home, "Documents", "Image-Line", "FL Studio", "Projects");
}

export async function resolvePrimaryProjectsFolder({
  preferencePath,
  platform = process.platform,
  homeDir = homedir(),
  env = process.env,
  readFileFn = readFile,
  isDirectoryFn = defaultIsDirectory,
  queryWindowsRegistryFn = defaultQueryWindowsRegistry,
}: ResolveOptions = {}): Promise<ResolvedPrimaryProjectsFolder> {
  const explicit = preferencePath ? normalizeCandidatePath(preferencePath, platform) : null;
  if (explicit) {
    return { status: "found", path: explicit, source: "preference" };
  }

  const checkedPaths: string[] = [];

  if (platform === "darwin") {
    const regXmlPath = posix.join(homeDir, "Library", "Preferences", "Image-Line", "reg.xml");
    try {
      const xml = await readFileFn(regXmlPath, "utf8");
      for (const candidate of parseMacRegXmlProjectsPaths(xml)) {
        checkedPaths.push(candidate);
        if (await isDirectoryFn(candidate)) {
          return { status: "found", path: candidate, source: "fl-studio-config" };
        }
      }
    } catch {
      // Missing or unreadable reg.xml falls through to the standard OS default folder.
    }
  } else if (platform === "win32") {
    for (const candidate of await detectWindowsConfigPaths(queryWindowsRegistryFn, env)) {
      checkedPaths.push(candidate);
      if (await isDirectoryFn(candidate)) {
        return { status: "found", path: candidate, source: "fl-studio-config" };
      }
    }
  }

  const fallback = defaultFlStudioProjectsPath(platform, homeDir);
  if (
    !checkedPaths.some(
      (candidate) => normalizePathForCompare(candidate, platform) === normalizePathForCompare(fallback, platform),
    )
  ) {
    checkedPaths.push(fallback);
  }
  if (await isDirectoryFn(fallback)) {
    return { status: "found", path: fallback, source: "default-path" };
  }

  return {
    status: "missing",
    checkedPaths,
    message: MISSING_PROJECTS_FOLDER_MESSAGE,
  };
}
