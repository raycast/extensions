import { execFile } from "node:child_process";
import { access, constants, lstat, open, realpath, stat } from "node:fs/promises";
import { isIP } from "node:net";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { promisify } from "node:util";
import { reader } from "./reader";

const run = promisify(execFile);
const states = ["Connected", "Disconnected", "Connecting", "Dropped"] as const;
const helpers = ["missing", "different", "outdated", "present", "unknown"] as const;
export const protection = [
  "Off",
  "Block malware",
  "Block malware, ads, and trackers",
  "Block malware, ads, trackers, and adult content",
] as const;

export function parseStatusData(data: unknown) {
  if (!data || typeof data !== "object") throw new Error("Unknown connection state");
  const record = data as Record<string, unknown>;
  const state = states.find((value) => value === record.state);
  if (!state && record.state !== "NoLocalData") throw new Error("Unknown connection state");
  const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : undefined);
  const flag = (value: unknown) => (typeof value === "boolean" ? value : undefined);
  return {
    state,
    server: text(record.server),
    session: typeof record.session === "string" && /^[a-f0-9]{64}$/.test(record.session) ? record.session : undefined,
    available: flag(record.available),
    city: text(record.city),
    country: text(record.country),
    secureCore: flag(record.secureCore),
    entry: record.secureCore === true ? text(record.entry) : undefined,
    ip: state === "Connected" && typeof record.ip === "string" && isIP(record.ip) ? record.ip : undefined,
    load:
      typeof record.load === "number" && Number.isInteger(record.load) && record.load >= 0 && record.load <= 100
        ? record.load
        : undefined,
    p2p: flag(record.p2p),
    level: typeof record.netshield === "number" && Number.isInteger(record.netshield) ? record.netshield : undefined,
    netshieldUnset: record.netshield === undefined && record.netshieldUnset === true,
    customDNS: flag(record.customDNS),
    free: flag(record.free),
    helper: helpers.find((value) => value === record.helper) ?? "unknown",
    reports: flag(record.reports),
  };
}

export function parseStatus(output: string) {
  return parseStatusData(JSON.parse(output));
}

const prefixes = ["/opt/homebrew", "/usr/local"];
const maxReceiptBytes = 256 * 1024;

function trustedOwner(uid: number) {
  return uid === 0 || uid === process.getuid?.();
}

async function isSafeDirChain(startDir: string, stopAt: string) {
  let current = startDir;
  while (true) {
    const info = await (current === stopAt ? stat(current) : lstat(current));
    if (!info.isDirectory() || !trustedOwner(info.uid) || (info.mode & 0o002) !== 0) return false;
    if (current === stopAt) return true;
    const parent = dirname(current);
    if (parent === current) return false;
    current = parent;
  }
}

async function isSafeExecutable(filePath: string, prefix: string) {
  const info = await lstat(filePath);
  if (!info.isFile() || !trustedOwner(info.uid) || (info.mode & 0o002) !== 0) return false;
  await access(filePath, constants.X_OK);
  return isSafeDirChain(dirname(filePath), prefix);
}

async function readTrustedReceipt(receiptPath: string) {
  let handle;
  try {
    handle = await open(receiptPath, constants.O_RDONLY | constants.O_NOFOLLOW);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ELOOP") return undefined;
    throw error;
  }
  try {
    const info = await handle.stat();
    if (!info.isFile() || !trustedOwner(info.uid) || (info.mode & 0o002) !== 0 || info.size > maxReceiptBytes)
      return undefined;
    const text = await handle.readFile("utf8");
    return JSON.parse(text);
  } catch (error) {
    if (error instanceof SyntaxError) return undefined;
    throw error;
  } finally {
    await handle.close().catch(() => undefined);
  }
}

function isAllowedPythonTarget(pyReal: string, keg: string, prefix: string) {
  if (pyReal.startsWith(keg + "/")) return true;
  const cellar = join(prefix, "Cellar") + "/";
  if (!pyReal.startsWith(cellar)) return false;
  const formulaDir = pyReal.slice(cellar.length).split("/")[0];
  return /^python@[0-9]+(?:\.[0-9]+)*$/.test(formulaDir);
}

export async function verifyBrewExecutable(brew: string, roots = prefixes) {
  for (const prefix of roots) {
    const expected = join(prefix, "bin/brew");
    if (brew !== expected) continue;
    try {
      const realPrefix = await realpath(prefix);
      const brewReal = await realpath(brew);
      if (brewReal !== join(realPrefix, "bin/brew") && brewReal !== join(realPrefix, "Homebrew/bin/brew")) return false;
      return await isSafeExecutable(brewReal, realPrefix);
    } catch {
      return false;
    }
  }
  return false;
}

// Follow Homebrew's active links, never the highest directory left in the Cellar.
// A release or formula revision can change without changing the CLI interface.
export async function findClient(roots = prefixes) {
  let conflict = false;
  for (const prefix of roots) {
    let realPrefix: string;
    try {
      realPrefix = await realpath(prefix);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
      throw error;
    }
    const cellar = join(realPrefix, "Cellar/proton-vpn-cli");
    for (const launcher of ["opt/proton-vpn-cli/bin/protonvpn", "bin/protonvpn"]) {
      let target: string;
      try {
        target = await realpath(join(realPrefix, launcher));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
        throw error;
      }
      const bin = dirname(target);
      const keg = dirname(dirname(bin));
      // Only safe path components may be shown in a copyable Terminal command.
      if (
        dirname(keg) !== cellar ||
        !/^[0-9][a-zA-Z0-9._+-]*$/.test(basename(keg)) ||
        target !== join(keg, "libexec/bin/protonvpn")
      ) {
        conflict = true;
        continue;
      }
      try {
        const receipt = await readTrustedReceipt(join(keg, "INSTALL_RECEIPT.json"));
        if (receipt?.source?.tap === "stevelacey/tap") {
          const pyReal = await realpath(join(bin, "python3"));
          if (
            isAllowedPythonTarget(pyReal, keg, realPrefix) &&
            (await isSafeExecutable(target, realPrefix)) &&
            (await isSafeExecutable(pyReal, realPrefix))
          ) {
            return bin;
          }
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
      conflict = true;
    }
  }
  if (conflict) return "conflict";
  for (const prefix of roots) {
    const brew = join(prefix, "bin/brew");
    try {
      await access(brew, constants.X_OK);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
      throw error;
    }
    if (await verifyBrewExecutable(brew, roots)) return { brew };
    conflict = true;
  }
  return conflict ? "conflict" : "brew";
}

export type Step =
  | "brew"
  | "tools"
  | "install"
  | "conflict"
  | "unsupported"
  | "setup"
  | "repair"
  | "mismatch"
  | "review"
  | "account"
  | "privacy";
export type Report = {
  status?: ReturnType<typeof parseStatus>;
  step?: Step;
  error?: string;
  errorSummary?: string;
  netShield?: string;
  officialApp?: boolean;
  executable?: string;
  pending?: string;
  version?: string;
};

export function nextStep(status: ReturnType<typeof parseStatus>): Step | undefined {
  if (status.helper === "missing") return "setup";
  if (status.helper === "outdated") return "repair";
  if (status.helper === "different") return "mismatch";
  if (status.helper !== "present") return "review";
  if (!status.state) return "account";
  if (status.reports !== false) return "privacy";
}

export function statusError(error: unknown): Report {
  const failure = error as NodeJS.ErrnoException & { killed?: boolean };
  if (failure.code === "EACCES" || failure.code === "EPERM")
    return {
      errorSummary: "CLI access denied.",
      error: "Check Raycast’s access to the Proton VPN CLI, then refresh.",
    };
  if (failure.code === "READER_CHANGED")
    return {
      errorSummary: "Check for an extension update.",
      error: "Raycast can’t read local status with this CLI version. Check for an extension update.",
    };
  if (failure.killed)
    return { errorSummary: "The CLI timed out.", error: "The local status check timed out. Refresh to try again." };
  return {
    errorSummary: "Check the CLI installation.",
    error: "Raycast couldn’t read the VPN status. Check the CLI installation, then refresh.",
  };
}

export function buildStatusReport(bin: string, status: ReturnType<typeof parseStatus>, officialApp?: boolean): Report {
  return {
    status,
    netShield: status.level !== undefined ? protection[status.level] : undefined,
    officialApp,
    executable: join(bin, "protonvpn"),
    version: basename(dirname(dirname(bin))),
    step: nextStep(status),
  };
}

export async function runStatusReader(
  args: string[],
  {
    signal,
    timeout = 5000,
    maxBuffer = 16 * 1024,
    arch = process.arch,
  }: { signal?: AbortSignal; timeout?: number; maxBuffer?: number; arch?: NodeJS.Architecture } = {},
): Promise<{ bin: string; stdout: string; officialApp?: boolean } | { report: Report }> {
  const base = {
    signal,
    cwd: homedir(),
    env: {
      HOME: homedir(),
      TMPDIR: tmpdir(),
      PATH: "/usr/bin:/bin:/usr/sbin:/sbin",
      PYTHONNOUSERSITE: "1",
      PYTHONDONTWRITEBYTECODE: "1",
    },
  };
  const checkOptions = { ...base, timeout: 5000, maxBuffer: 16 * 1024 };
  try {
    const bin = await findClient();
    if (typeof bin === "object") {
      if (arch !== "arm64") return { report: { step: "unsupported" } };
      try {
        await run("/usr/bin/xcode-select", ["--print-path"], checkOptions);
      } catch (error) {
        if (typeof (error as { code?: unknown }).code === "number") return { report: { step: "tools" } };
        throw error;
      }
      return { report: { step: "install", executable: bin.brew } };
    }
    if (bin === "brew") return { report: { step: arch === "arm64" ? "brew" : "unsupported" } };
    if (bin === "conflict") return { report: { step: bin } };

    const [{ stdout }, officialApp] = await Promise.all([
      run(join(bin, "python3"), ["-I", "-B", "-c", reader, ...args], { ...base, timeout, maxBuffer }).catch((error) => {
        if (error.code === 78) error.code = "READER_CHANGED";
        throw error;
      }),
      run("/usr/bin/pgrep", ["-x", "ProtonVPN"], checkOptions).then(
        () => true,
        (error) => (error.code === 1 ? false : undefined),
      ),
    ]);
    return { bin, stdout, officialApp };
  } catch (error) {
    return { report: statusError(error) };
  }
}

export function parseCombinedStatus<T>(
  output: string,
  parseDirectory: (raw: unknown) => T,
): { status: ReturnType<typeof parseStatus>; catalog?: T; directoryError?: true } {
  const payload = JSON.parse(output);
  if (!payload || typeof payload !== "object") throw new Error("Unexpected status payload");
  const record = payload as { status?: unknown; directory?: unknown; directoryError?: unknown };
  const status = parseStatusData(record.status);
  if (record.directoryError === true) return { status, directoryError: true };
  if (record.directory === null || record.directory === undefined) {
    return status.state ? { status, directoryError: true } : { status };
  }
  try {
    return { status, catalog: parseDirectory(record.directory) };
  } catch {
    return { status, directoryError: true };
  }
}

export async function readStatus(
  signal?: AbortSignal,
  mode?: "netshield" | "plan",
  arch: NodeJS.Architecture = process.arch,
): Promise<Report> {
  const extra = mode === "netshield" ? ["--netshield"] : mode === "plan" ? ["--plan"] : [];
  const result = await runStatusReader(extra, { signal, arch });
  if ("report" in result) return result.report;
  try {
    return buildStatusReport(result.bin, parseStatus(result.stdout), result.officialApp);
  } catch (error) {
    return statusError(error);
  }
}

export async function readStatusAndDirectory<T>(
  secureCore: boolean,
  parseDirectory: (raw: unknown) => T,
  signal?: AbortSignal,
  arch: NodeJS.Architecture = process.arch,
): Promise<{ report: Report; catalog?: T; directoryError?: boolean }> {
  const result = await runStatusReader([secureCore ? "--status-secure-core" : "--status-servers"], {
    signal,
    timeout: 8000,
    maxBuffer: 64 * 1024 * 1024,
    arch,
  });
  if ("report" in result) return { report: result.report };
  try {
    const parsed = parseCombinedStatus(result.stdout, parseDirectory);
    return {
      report: buildStatusReport(result.bin, parsed.status, result.officialApp),
      catalog: parsed.catalog,
      directoryError: parsed.directoryError,
    };
  } catch (error) {
    return { report: statusError(error) };
  }
}
