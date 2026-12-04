import { execFile } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export const DEFAULT_SCRIPT_PATH =
  "/Applications/uPic.app/Contents/Resources/upic-upload.sh";

export type CopyFormat = "url" | "markdown";

export interface UPicPreferences {
  shortcutName?: string;
  copyFormat?: CopyFormat;
  scriptPath?: string;
}

const IMAGE_EXTENSIONS = new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "avif",
  "svg",
  "bmp",
  "heic",
  "heif",
  "ico",
  "tif",
  "tiff",
]);

const SAFE_PATH =
  "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin";

function execEnv(): NodeJS.ProcessEnv {
  return {
    ...process.env,
    PATH: process.env.PATH ? `${process.env.PATH}:${SAFE_PATH}` : SAFE_PATH,
  };
}

export function resolveScriptPath(customPath?: string): string {
  const trimmed = customPath?.trim();
  if (!trimmed) return DEFAULT_SCRIPT_PATH;
  if (trimmed.startsWith("~/")) {
    return path.join(os.homedir(), trimmed.slice(2));
  }
  return trimmed;
}

export function buildUploadArgs(
  scriptPath: string,
  filePaths: string[],
  shortcutName?: string,
): string[] {
  const args: string[] = [scriptPath];
  const shortcut = shortcutName?.trim();
  if (shortcut) {
    args.push("-s", shortcut);
  }
  args.push("--", ...filePaths);
  return args;
}

export function parseUploadedURLs(stdout: string): string[] {
  return stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^https?:\/\/\S+$/i.test(line));
}

export function isValidHttpURL(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      parsed.hostname.length > 0
    );
  } catch {
    return false;
  }
}

export function buildRemoteURLRoute(
  rawUrl: string,
  targetName?: string,
): string {
  const trimmed = rawUrl.trim();
  if (!isValidHttpURL(trimmed)) {
    throw new Error("Please enter a valid http:// or https:// URL.");
  }
  const params = new URLSearchParams();
  params.set("url", trimmed);
  const target = targetName?.trim();
  if (target) {
    params.set("target", target);
  }
  return `upic://upload-url?${params.toString()}`;
}

export function formatUploadedLinks(
  filePaths: string[],
  urls: string[],
  format: CopyFormat = "url",
): string {
  if (format === "url") {
    return urls.join("\n");
  }
  return urls
    .map((url, idx) => {
      const filePath = filePaths[idx] || "";
      const filename = path.basename(filePath);
      const ext = path.extname(filename).replace(/^\./, "").toLowerCase();
      const safeUrl = /[\s()<>]/.test(url) ? `<${url}>` : url;
      if (IMAGE_EXTENSIONS.has(ext) || !filename) {
        return `![](${safeUrl})`;
      }
      return `[${filename}](${safeUrl})`;
    })
    .join("\n");
}

export async function uploadFilesWithUPic(
  filePaths: string[],
  options: { scriptPath?: string; shortcutName?: string } = {},
): Promise<string[]> {
  if (filePaths.length === 0) return [];
  const scriptPath = resolveScriptPath(options.scriptPath);
  if (!fs.existsSync(scriptPath)) {
    throw new Error(
      `uPic upload helper not found at ${scriptPath}. Install uPic 2.0 or set Custom Upload Script Path in extension preferences.`,
    );
  }

  const args = buildUploadArgs(scriptPath, filePaths, options.shortcutName);
  try {
    const { stdout, stderr } = await execFileAsync("/bin/bash", args, {
      env: execEnv(),
      timeout: 120_000,
      maxBuffer: 4 * 1024 * 1024,
    });
    const urls = parseUploadedURLs(stdout);
    if (urls.length !== filePaths.length) {
      throw new Error(
        stderr.trim() || stdout.trim() || "uPic returned no URL.",
      );
    }
    return urls;
  } catch (err: unknown) {
    if (err && typeof err === "object" && "stderr" in err) {
      const stderrText = String(
        (err as { stderr?: unknown }).stderr || "",
      ).trim();
      if (stderrText) {
        throw new Error(stderrText);
      }
    }
    throw err instanceof Error ? err : new Error(String(err));
  }
}

export async function triggerUPicRoute(route: string): Promise<void> {
  await execFileAsync("/usr/bin/open", ["-g", route], {
    env: execEnv(),
    timeout: 10_000,
  });
}
