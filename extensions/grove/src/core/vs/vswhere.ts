import { execFile } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";

/** A Visual Studio installation that can open solutions (Windows only). */
export interface VsInstallation {
  instanceId: string;
  displayName: string;
  /** Full version, e.g. "18.8.12105.206". */
  version: string;
  installationPath: string;
  devenvPath: string;
  isPrerelease: boolean;
}

/** "Visual Studio Professional 2026 (18.8)", plus " Preview" for prereleases. */
export function vsLabel(vs: VsInstallation): string {
  const [major = 0, minor = 0] = parseVersion(vs.version);
  return `${vs.displayName} (${major}.${minor})${vs.isPrerelease ? " Preview" : ""}`;
}

export function defaultVsWherePath(env: NodeJS.ProcessEnv = process.env): string {
  const programFilesX86 = env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)";
  return path.win32.join(programFilesX86, "Microsoft Visual Studio", "Installer", "vswhere.exe");
}

/** Runs `vswhere -all -prerelease -format json -utf8`. Returns [] when it is missing, fails or takes over 10 s. */
export function findInstallations(vswherePath = defaultVsWherePath(), timeoutMs = 10_000): Promise<VsInstallation[]> {
  if (process.platform !== "win32" || !fs.existsSync(vswherePath)) {
    return Promise.resolve([]);
  }
  return new Promise((resolve) => {
    execFile(
      vswherePath,
      ["-all", "-prerelease", "-format", "json", "-utf8"],
      { encoding: "utf8", timeout: timeoutMs, windowsHide: true, maxBuffer: 16 * 1024 * 1024 },
      (error, stdout) => resolve(error ? [] : parseVsWhere(stdout)),
    );
  });
}

interface VsWhereInstance {
  instanceId?: string;
  displayName?: string;
  installationVersion?: string;
  installationPath?: string;
  productPath?: string;
  isPrerelease?: boolean;
  isLaunchable?: boolean;
}

/** Keeps launchable IDEs (devenv.exe), newest first and releases before prereleases of the same version. */
export function parseVsWhere(json: string): VsInstallation[] {
  let instances: unknown;
  try {
    instances = JSON.parse(json);
  } catch {
    return [];
  }
  if (!Array.isArray(instances)) {
    return [];
  }
  return (instances as VsWhereInstance[])
    .filter(
      (i) =>
        typeof i === "object" &&
        i !== null &&
        typeof i.productPath === "string" &&
        i.productPath.toLowerCase().endsWith("devenv.exe") &&
        i.isLaunchable !== false &&
        typeof i.installationPath === "string",
    )
    .map((i) => ({
      instanceId: i.instanceId ?? "",
      displayName: i.displayName ?? "Visual Studio",
      version: i.installationVersion ?? "0.0",
      installationPath: i.installationPath!,
      devenvPath: i.productPath!,
      isPrerelease: i.isPrerelease === true,
    }))
    .sort((a, b) => compareVersions(b.version, a.version) || Number(a.isPrerelease) - Number(b.isPrerelease));
}

/**
 * The installation that opens solutions: one whose instanceId matches `preferred`, or whose
 * major version does ("18"); otherwise (and for "newest") the newest.
 */
export function preferredInstallation(
  installations: readonly VsInstallation[],
  preferred: string | undefined,
): VsInstallation | undefined {
  const want = (preferred ?? "").trim().toLowerCase();
  if (want && want !== "newest") {
    const match =
      installations.find((vs) => vs.instanceId.toLowerCase() === want) ??
      installations.find((vs) => String(parseVersion(vs.version)[0]) === want);
    if (match) {
      return match;
    }
  }
  return installations[0];
}

function parseVersion(version: string): number[] {
  return version.split(".").map((part) => Number.parseInt(part, 10) || 0);
}

function compareVersions(a: string, b: string): number {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) {
      return d;
    }
  }
  return 0;
}
