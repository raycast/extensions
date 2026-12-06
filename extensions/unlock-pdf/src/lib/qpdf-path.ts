import { execFile } from "child_process";
import fs from "fs/promises";
import { homedir } from "os";
import path from "path";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

export function getQpdfInstallInfo(platform: NodeJS.Platform = process.platform) {
  return platform === "win32"
    ? {
        command: "winget install --id QPDF.QPDF --exact",
        url: "https://qpdf.readthedocs.io/en/stable/installation.html",
      }
    : { command: "brew install qpdf", url: "https://formulae.brew.sh/formula/qpdf" };
}

export class QpdfNotFoundError extends Error {
  constructor(public readonly isCustomPath: boolean) {
    super(
      isCustomPath
        ? "The QPDF Path preference does not point to a working qpdf executable. Update it or leave it blank for automatic detection."
        : `Install qpdf with: ${getQpdfInstallInfo().command}. Then run Unlock PDF again, or set QPDF Path in preferences.`,
    );
  }
}

export async function getQpdfCandidates(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
): Promise<string[]> {
  if (platform !== "win32") {
    return ["/opt/homebrew/bin/qpdf", "/usr/local/bin/qpdf", "/opt/local/bin/qpdf", "qpdf"];
  }

  const roots = [
    ...new Set(
      [
        env.ProgramW6432,
        env.ProgramFiles ?? "C:\\Program Files",
        env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)",
        ...(env.LOCALAPPDATA ? [path.win32.join(env.LOCALAPPDATA, "Programs")] : []),
      ].filter((root): root is string => Boolean(root)),
    ),
  ];
  const candidates: string[] = [];
  for (const root of roots) {
    candidates.push(path.win32.join(root, "qpdf", "bin", "qpdf.exe"));
    // The official Windows installer uses a versioned folder, e.g. "qpdf 12.3.2".
    const folders = await fs.readdir(root, { withFileTypes: true }).catch(() => []);
    const qpdfFolders = folders
      .filter((folder) => folder.isDirectory() && /^qpdf[ -]\d/i.test(folder.name))
      .sort((a, b) => b.name.localeCompare(a.name, undefined, { numeric: true }));
    for (const folder of qpdfFolders) {
      candidates.push(path.win32.join(root, folder.name, "bin", "qpdf.exe"));
    }
  }
  if (env.LOCALAPPDATA) {
    candidates.push(path.win32.join(env.LOCALAPPDATA, "Microsoft", "WinGet", "Links", "qpdf.exe"));
  }
  const userHome = env.USERPROFILE;
  if (userHome) candidates.push(path.win32.join(userHome, "scoop", "apps", "qpdf", "current", "bin", "qpdf.exe"));
  candidates.push(path.win32.join(env.ProgramData ?? "C:\\ProgramData", "chocolatey", "bin", "qpdf.exe"));
  candidates.push("qpdf.exe");
  return [...new Set(candidates)];
}

export async function resolveQpdfPath(customPath?: string): Promise<string> {
  let configuredPath = customPath?.trim() ?? "";
  if (
    (configuredPath.startsWith('"') && configuredPath.endsWith('"')) ||
    (configuredPath.startsWith("'") && configuredPath.endsWith("'"))
  ) {
    configuredPath = configuredPath.slice(1, -1);
  }
  if (configuredPath.startsWith("~/")) configuredPath = path.join(homedir(), configuredPath.slice(2));

  const candidates = configuredPath ? [configuredPath] : await getQpdfCandidates();
  for (const candidate of candidates) {
    try {
      const { stdout } = await execFileAsync(candidate, ["--version"], { timeout: 5000, windowsHide: true });
      if (/^qpdf version\b/im.test(stdout)) return candidate;
    } catch {
      // Try the next installation location.
    }
  }
  throw new QpdfNotFoundError(Boolean(configuredPath));
}
