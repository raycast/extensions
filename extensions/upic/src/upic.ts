import { execFile } from "node:child_process";
import * as fs from "node:fs";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export const DEFAULT_SCRIPT_PATH =
  "/Applications/uPic.app/Contents/Resources/upic-upload.sh";
export const DEFAULT_CONFIG_CONNECTION_PATH = path.join(
  os.homedir(),
  ".config/upic/connection.json",
);
export const DEFAULT_CONNECTION_PATH = path.join(
  os.homedir(),
  "Library/Group Containers/group.svend.uPic/Automation/connection.json",
);

export type CopyFormat = "url" | "markdown";

export interface LocalServiceDescriptor {
  enabled: boolean;
  host: string;
  port: number;
  token: string;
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

const SAFE_PATH = [
  "/opt/homebrew/bin",
  "/usr/local/bin",
  path.join(os.homedir(), ".npm-global/bin"),
  path.join(os.homedir(), ".volta/bin"),
  path.join(os.homedir(), ".local/bin"),
  "/usr/bin",
  "/bin",
  "/usr/sbin",
  "/sbin",
].join(":");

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

export function resolveUPicCLIPath(override?: string | null): string | null {
  if (override !== undefined) {
    if (!override) return null;
    return fs.existsSync(override) ? override : null;
  }
  const pathDirs = (execEnv().PATH || "").split(":").filter(Boolean);
  for (const dir of pathDirs) {
    const candidate = path.join(dir, "upic");
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      return candidate;
    } catch {
      // continue searching
    }
  }
  return null;
}

export function readLocalServiceDescriptor(
  connectionFilePath?: string,
): LocalServiceDescriptor | null {
  const candidates = connectionFilePath
    ? [connectionFilePath]
    : [DEFAULT_CONFIG_CONNECTION_PATH, DEFAULT_CONNECTION_PATH];
  for (const candidate of candidates) {
    try {
      const raw = fs.readFileSync(candidate, "utf8");
      const parsed = JSON.parse(raw) as Partial<LocalServiceDescriptor>;
      if (typeof parsed.enabled !== "boolean") continue;
      if (!parsed.enabled || !parsed.port || !parsed.token) {
        return {
          enabled: false,
          host: parsed.host || "127.0.0.1",
          port: Number(parsed.port || 0),
          token: "",
        };
      }
      return {
        enabled: true,
        host: parsed.host || "127.0.0.1",
        port: Number(parsed.port),
        token: parsed.token,
      };
    } catch {
      continue;
    }
  }
  return null;
}

function checkLocalServiceHealth(
  info: LocalServiceDescriptor,
): Promise<boolean> {
  if (!info.enabled || !info.port || !info.token) return Promise.resolve(false);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };
    const req = http.request(
      {
        hostname: info.host || "127.0.0.1",
        port: info.port,
        path: "/v1/health",
        method: "GET",
        timeout: 1200,
      },
      (res) => {
        res.on("error", () => finish(false));
        res.resume();
        finish(res.statusCode === 200);
      },
    );
    req.on("error", () => finish(false));
    req.on("timeout", () => {
      req.destroy();
      finish(false);
    });
    req.end();
  });
}

async function uploadFileViaLocalService(
  filePath: string,
  service: LocalServiceDescriptor,
  destinationName?: string,
): Promise<string> {
  const stat = await fs.promises.stat(filePath);
  if (!stat.isFile()) {
    throw new Error(`Not a regular file: ${filePath}`);
  }
  const filename = path.basename(filePath);
  const headers: Record<string, string | number> = {
    Authorization: `Bearer ${service.token}`,
    "Content-Type": "application/octet-stream",
    "Content-Length": stat.size,
    "X-UPic-Client": "raycast-upic",
    "X-UPic-Filename": encodeURIComponent(filename),
    "X-UPic-Source-Path": encodeURIComponent(filePath),
    "X-UPic-Format": "url",
  };
  const dest = destinationName?.trim();
  if (dest) {
    headers["X-UPic-Destination"] = encodeURIComponent(dest);
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    let fileStream: fs.ReadStream | null = null;
    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      fileStream?.destroy();
      reject(err);
    };
    const succeed = (url: string) => {
      if (settled) return;
      settled = true;
      resolve(url);
    };

    const req = http.request(
      {
        hostname: service.host || "127.0.0.1",
        port: service.port,
        path: "/v1/upload",
        method: "POST",
        headers,
        timeout: 120_000,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("error", (err) => fail(err));
        res.on("aborted", () =>
          fail(
            new Error("uPic local service interrupted the upload response."),
          ),
        );
        res.on("close", () => {
          if (!settled && !res.complete) {
            fail(
              new Error(
                "uPic local service closed the connection before completing the response.",
              ),
            );
          }
        });
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          try {
            const env = JSON.parse(text) as {
              summary?: string;
              result?: {
                message?: string;
                items?: Array<{
                  status?: string;
                  url?: string;
                  formattedLink?: string;
                  errorMessage?: string;
                }>;
              };
            };
            const first = env.result?.items?.[0];
            if (
              res.statusCode === 200 &&
              first?.status === "succeeded" &&
              (first.url || first.formattedLink)
            ) {
              succeed(first.url || first.formattedLink || "");
              return;
            }
            fail(
              new Error(
                first?.errorMessage ||
                  env.result?.message ||
                  env.summary ||
                  `uPic local service returned HTTP ${res.statusCode}`,
              ),
            );
          } catch {
            fail(
              new Error(
                text || `uPic local service returned HTTP ${res.statusCode}`,
              ),
            );
          }
        });
      },
    );
    req.on("error", (err) => fail(err));
    req.on("timeout", () => {
      const timeoutErr = new Error("uPic local upload timed out.");
      req.destroy(timeoutErr);
      fail(timeoutErr);
    });

    fileStream = fs.createReadStream(filePath);
    fileStream.on("error", (err) => {
      req.destroy(err);
      fail(err);
    });
    fileStream.pipe(req);
  });
}

export function buildCLICommandArgs(
  filePaths: string[],
  destinationName?: string,
): string[] {
  const args = ["upload", "--format", "url"];
  const dest = destinationName?.trim();
  if (dest) {
    args.push("--target", dest);
  }
  args.push("--", ...filePaths);
  return args;
}

export function buildUploadArgs(
  scriptPath: string,
  filePaths: string[],
  shortcutName?: string,
  destinationName?: string,
): string[] {
  const args: string[] = [scriptPath];
  const shortcut = shortcutName?.trim();
  if (shortcut) {
    args.push("-s", shortcut);
  } else if (destinationName?.trim()) {
    args.push("-t", destinationName.trim());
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
      const safeFilename = filename.replace(/[\\[\]]/g, "\\$&");
      return `[${safeFilename}](${safeUrl})`;
    })
    .join("\n");
}

export async function uploadFilesWithUPic(
  filePaths: string[],
  options: {
    scriptPath?: string;
    shortcutName?: string;
    destinationName?: string;
    connectionFilePath?: string;
    cliPath?: string | null;
  } = {},
): Promise<string[]> {
  if (filePaths.length === 0) return [];

  const customShortcut = options.shortcutName?.trim() || "";
  if (!customShortcut) {
    const descriptor = readLocalServiceDescriptor(options.connectionFilePath);
    const cliPath = resolveUPicCLIPath(options.cliPath);

    if (cliPath && descriptor?.enabled) {
      const args = buildCLICommandArgs(filePaths, options.destinationName);
      try {
        const { stdout, stderr } = await execFileAsync(cliPath, args, {
          env: execEnv(),
          timeout: 120_000,
          maxBuffer: 4 * 1024 * 1024,
        });
        const urls = parseUploadedURLs(stdout);
        if (urls.length === filePaths.length) {
          return urls;
        }
        throw new Error(
          stderr.trim() || stdout.trim() || "upic CLI returned no URL.",
        );
      } catch (err: unknown) {
        if (err && typeof err === "object" && "stderr" in err) {
          const stderrText = String(
            (err as { stderr?: unknown }).stderr || "",
          ).trim();
          if (stderrText) throw new Error(stderrText);
        }
        throw err instanceof Error ? err : new Error(String(err));
      }
    }

    if (descriptor?.enabled && (await checkLocalServiceHealth(descriptor))) {
      const urls: string[] = [];
      for (const filePath of filePaths) {
        urls.push(
          await uploadFileViaLocalService(
            filePath,
            descriptor,
            options.destinationName,
          ),
        );
      }
      return urls;
    }
  }

  const scriptPath = resolveScriptPath(options.scriptPath);
  if (!fs.existsSync(scriptPath)) {
    throw new Error(
      `uPic upload helper not found at ${scriptPath}. Install uPic 2.0 or set Custom Upload Script Path in extension preferences.`,
    );
  }

  const args = buildUploadArgs(
    scriptPath,
    filePaths,
    options.shortcutName,
    options.destinationName,
  );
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
