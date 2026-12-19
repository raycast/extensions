import * as childProcess from "child_process";
import * as fs from "fs";
import * as path from "path";

const POSIX_PYTHON_CANDIDATES = [
  "/opt/homebrew/bin/python3",
  "/usr/local/bin/python3",
  "/usr/bin/python3",
  "python3",
];
const WIN32_PYTHON_VERSIONS = ["314", "313", "312", "311"];
const WIN32_ABSOLUTE_RE = /^(?:[A-Za-z]:[\\/]|\\\\[^\\/])/;
const EXEC_TIMEOUT_MS = 15000;
const EXEC_MAX_BUFFER_BYTES = 1048576;
const PYTHON_BASENAME_RE = /^python(?:3(?:\.\d+)?)?(?:\.exe)?$/i;
const CLI_BASENAME_RE = /^(?:compliahead|nomos)(?:\.exe)?$/i;

export interface CliExecResult {
  ok: boolean;
  data: Record<string, unknown> | null;
  error: string | null;
}

export function isValidInputString(
  value: unknown,
  maxLen: number,
): value is string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > maxLen
  ) {
    return false;
  }
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (
      code < 32 ||
      code === 127 ||
      (code >= 0x202a && code <= 0x202e) ||
      (code >= 0x2066 && code <= 0x2069) ||
      code === 0x200e ||
      code === 0x200f ||
      code === 0x061c
    ) {
      return false;
    }
  }
  return true;
}

export function normalizeWorkspaceRoot(workspaceRoot?: unknown): string {
  if (typeof workspaceRoot === "string" && workspaceRoot.trim()) {
    return workspaceRoot.trim();
  }
  return "";
}

function envValue(
  env: NodeJS.ProcessEnv | Record<string, string | undefined>,
  key: string,
  platform: string,
): string | undefined {
  if (platform !== "win32") {
    return env[key];
  }
  const hit = Object.keys(env).find(
    (k) => k.toUpperCase() === key.toUpperCase(),
  );
  return hit === undefined ? undefined : env[hit];
}

export function buildPythonCandidates(
  configured?: string,
  platform?: string,
  env?: NodeJS.ProcessEnv | Record<string, string | undefined>,
): string[] {
  const plat =
    typeof platform === "string" && platform ? platform : process.platform;
  const source = env ?? process.env;
  const win = plat === "win32";
  const isAbs = (p: string) =>
    win ? WIN32_ABSOLUTE_RE.test(p) : p.startsWith("/");
  const out: string[] = [];

  for (const pinned of [
    configured,
    envValue(source, "COMPLIAHEAD_PYTHON", plat),
    envValue(source, "NOMOS_PYTHON", plat),
  ]) {
    if (isValidInputString(pinned, 512) && isAbs(pinned)) {
      out.push(pinned);
    }
  }

  if (!win) {
    return [...new Set(out.concat(POSIX_PYTHON_CANDIDATES))];
  }

  const winDir = (key: string) => {
    const v = envValue(source, key, plat);
    return isValidInputString(v, 512) && WIN32_ABSOLUTE_RE.test(v) ? v : "";
  };
  const local = winDir("LOCALAPPDATA");
  const programFiles = winDir("ProgramFiles");
  if (local) {
    out.push(
      ...WIN32_PYTHON_VERSIONS.map((ver) =>
        path.win32.join(
          local,
          "Programs",
          "Python",
          `Python${ver}`,
          "python.exe",
        ),
      ),
    );
  }
  if (programFiles) {
    out.push(
      ...WIN32_PYTHON_VERSIONS.map((ver) =>
        path.win32.join(programFiles, `Python${ver}`, "python.exe"),
      ),
    );
  }
  out.push(
    ...WIN32_PYTHON_VERSIONS.slice(0, 3).map(
      (ver) => `C:\\Python${ver}\\python.exe`,
    ),
  );
  return [...new Set(out.concat(["python", "python3"]))];
}

function isRealDirectoryNonSymlink(dirPath: string): boolean {
  try {
    const st = fs.lstatSync(dirPath);
    if (!st.isDirectory() || st.isSymbolicLink()) {
      return false;
    }
    const resolved = realpathNative(dirPath);
    const norm = path.normalize(dirPath);
    const fold = (p: string) =>
      process.platform === "darwin" || process.platform === "win32"
        ? p.toLowerCase()
        : p;
    return fold(resolved) === fold(norm);
  } catch {
    return false;
  }
}

function realpathNative(target: string): string {
  return (fs.realpathSync.native || fs.realpathSync)(target);
}

export function isInsidePath(childReal: string, parentReal: string): boolean {
  if (!childReal || !parentReal) {
    return false;
  }
  const fold = (p: string) =>
    process.platform === "darwin" || process.platform === "win32"
      ? p.toLowerCase()
      : p;
  const child = fold(childReal);
  const parent = fold(parentReal);
  return (
    child === parent ||
    child.startsWith(parent.endsWith(path.sep) ? parent : parent + path.sep)
  );
}

export function trustedRepoRoot(): string {
  try {
    const real = realpathNative(path.resolve(__dirname, "..", ".."));
    const sentinel = fs.lstatSync(path.join(real, "governance"));
    return sentinel.isDirectory() && !sentinel.isSymbolicLink() ? real : "";
  } catch {
    return "";
  }
}

function resolveVerifiedRealpath(
  filePath: string,
  basenameRegex: RegExp,
  untrustedRoot?: string,
): string {
  try {
    if (!basenameRegex.test(path.basename(filePath))) {
      return "";
    }
    const resolved = realpathNative(filePath);
    const st = fs.lstatSync(resolved);
    if (!st.isFile() || !basenameRegex.test(path.basename(resolved))) {
      return "";
    }
    if (
      process.platform !== "win32" &&
      typeof process.getuid === "function" &&
      ((st.mode & 0o002) !== 0 || (st.uid !== 0 && st.uid !== process.getuid()))
    ) {
      return "";
    }
    if (untrustedRoot) {
      let wsReal = "";
      try {
        wsReal = realpathNative(untrustedRoot);
      } catch {
        wsReal = path.resolve(untrustedRoot);
      }
      if (wsReal !== trustedRepoRoot() && isInsidePath(resolved, wsReal)) {
        return "";
      }
    }
    return resolved;
  } catch {
    return "";
  }
}

function resolveFromPath(
  exeNames: string[],
  basenameRegex: RegExp,
  untrustedRoot?: string,
): string {
  const rawDirs = String(process.env.PATH || "").split(path.delimiter);
  const dirs = [
    ...new Set(
      rawDirs.concat(
        process.platform === "win32"
          ? []
          : ["/opt/homebrew/bin", "/usr/local/bin"],
      ),
    ),
  ];
  for (const dir of dirs) {
    if (!dir || !path.isAbsolute(dir)) {
      continue;
    }
    for (const exe of exeNames) {
      const resolved = resolveVerifiedRealpath(
        path.join(dir, exe),
        basenameRegex,
        untrustedRoot,
      );
      if (resolved) {
        return resolved;
      }
    }
  }
  return "";
}

export function resolvePython(
  untrustedRoot?: string,
  configuredPython?: string,
): string {
  for (const candidate of buildPythonCandidates(
    configuredPython || "",
    process.platform,
    process.env,
  )) {
    const bare = !candidate.includes("/") && !candidate.includes("\\");
    const exe = process.platform === "win32" ? `${candidate}.exe` : candidate;
    const real = bare
      ? resolveFromPath([exe], PYTHON_BASENAME_RE, untrustedRoot)
      : resolveVerifiedRealpath(candidate, PYTHON_BASENAME_RE, untrustedRoot);
    if (real) {
      return real;
    }
  }
  return "";
}

export function resolveCli(untrustedRoot?: string): string {
  for (const pinnedCli of [
    process.env.COMPLIAHEAD_CLI_PATH || "",
    process.env.NOMOS_CLI_PATH || "",
  ]) {
    if (isValidInputString(pinnedCli, 512) && path.isAbsolute(pinnedCli)) {
      const realPinned = resolveVerifiedRealpath(
        pinnedCli,
        CLI_BASENAME_RE,
        untrustedRoot,
      );
      if (realPinned) {
        return realPinned;
      }
    }
  }
  const repo = trustedRepoRoot();
  if (repo) {
    for (const scriptName of ["compliahead", "nomos"]) {
      const bundled = resolveVerifiedRealpath(
        path.join(repo, scriptName),
        CLI_BASENAME_RE,
        untrustedRoot,
      );
      if (bundled) {
        return bundled;
      }
    }
  }
  const primary =
    process.platform === "win32" ? ["compliahead.exe"] : ["compliahead"];
  const legacy = process.platform === "win32" ? ["nomos.exe"] : ["nomos"];
  return (
    resolveFromPath(primary, CLI_BASENAME_RE, untrustedRoot) ||
    resolveFromPath(legacy, CLI_BASENAME_RE, untrustedRoot)
  );
}

export function buildCliInvocation(
  untrustedRoot?: string,
): { file: string; prefixArgs: string[] } | null {
  const cli = resolveCli(untrustedRoot);
  if (!cli) {
    return null;
  }
  let direct = /\.exe$/i.test(cli);
  if (
    !direct &&
    process.platform !== "win32" &&
    path.dirname(cli) !== trustedRepoRoot()
  ) {
    try {
      fs.accessSync(cli, fs.constants.X_OK);
      direct = true;
    } catch {
      direct = false;
    }
  }
  if (direct) {
    return { file: cli, prefixArgs: [] };
  }
  const py = resolvePython(untrustedRoot);
  return py ? { file: py, prefixArgs: ["-I", cli] } : null;
}

export function buildCleanEnv(resolvedRoot: string): NodeJS.ProcessEnv {
  const rawPath = process.env.PATH;
  const rawHome = process.env.HOME;
  const rawLang = process.env.LANG;
  const clean: NodeJS.ProcessEnv = {
    PATH: isValidInputString(rawPath, 4096)
      ? rawPath
      : "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin",
    HOME: isValidInputString(rawHome, 512) ? rawHome : "",
    LANG: isValidInputString(rawLang, 128) ? rawLang : "C.UTF-8",
    PYTHONSAFEPATH: "1",
    PYTHONNOUSERSITE: "1",
    PYTHONUTF8: "1",
    COMPLIAHEAD_ROOT: resolvedRoot,
  };
  for (const envKey of [
    "USERPROFILE",
    "LOCALAPPDATA",
    "XDG_DATA_HOME",
    "SYSTEMROOT",
    "SystemRoot",
    "COMSPEC",
  ]) {
    const val = process.env[envKey];
    if (isValidInputString(val, 512)) {
      clean[envKey] = val;
    }
  }
  return clean;
}

export function execCliJson(
  root: string,
  subArgs: string[],
): Promise<CliExecResult> {
  return new Promise((resolve) => {
    if (!isValidInputString(root, 4096) || !Array.isArray(subArgs)) {
      resolve({
        ok: false,
        data: null,
        error: "INVALID_WORKSPACE_OR_ARGUMENTS",
      });
      return;
    }
    const resolvedRoot = path.resolve(root);
    if (!isRealDirectoryNonSymlink(resolvedRoot)) {
      resolve({
        ok: false,
        data: null,
        error: "INVALID_OR_SYMLINK_WORKSPACE_DIRECTORY",
      });
      return;
    }
    for (const item of subArgs) {
      if (
        typeof item !== "string" ||
        item.includes("\0") ||
        item.length > 4096
      ) {
        resolve({
          ok: false,
          data: null,
          error: "INVALID_SUBCOMMAND_ARGUMENT",
        });
        return;
      }
    }
    const invocation = buildCliInvocation(resolvedRoot);
    if (!invocation) {
      resolve({
        ok: false,
        data: null,
        error: "MISSING_TRUSTED_PYTHON_OR_CLI_BINARY",
      });
      return;
    }
    childProcess.execFile(
      invocation.file,
      [...invocation.prefixArgs, ...subArgs],
      {
        cwd: resolvedRoot,
        env: buildCleanEnv(resolvedRoot),
        shell: false,
        timeout: EXEC_TIMEOUT_MS,
        maxBuffer: EXEC_MAX_BUFFER_BYTES,
        windowsHide: true,
      },
      (err, stdout, stderr) => {
        const rawOut = String(stdout || "").trim();
        const rawErr = String(stderr || "").trim();
        let data: Record<string, unknown> | null = null;
        let parseError: string | null = null;
        if (!rawOut) {
          parseError = "EMPTY_CLI_JSON_OUTPUT";
        } else {
          try {
            const parsed: unknown = JSON.parse(rawOut);
            if (
              parsed &&
              typeof parsed === "object" &&
              !Array.isArray(parsed)
            ) {
              data = parsed as Record<string, unknown>;
            } else {
              parseError = "INVALID_CLI_JSON_OBJECT";
            }
          } catch {
            parseError = "INVALID_CLI_JSON_OUTPUT";
          }
        }
        if (!data && rawErr) {
          try {
            const parsedErr: unknown = JSON.parse(rawErr);
            if (
              parsedErr &&
              typeof parsedErr === "object" &&
              !Array.isArray(parsedErr)
            ) {
              data = parsedErr as Record<string, unknown>;
              parseError = null;
            }
          } catch {
            // Preserve parseError when neither stdout nor stderr is valid JSON
          }
        }
        if (!data) {
          data = {
            raw_stdout: String(stdout || ""),
            raw_stderr: String(stderr || ""),
          };
        }
        resolve({
          ok: !err && parseError === null,
          data,
          error: err ? String(stderr || err.message) : parseError,
        });
      },
    );
  });
}

export async function checkComplianceGaps(workspaceRoot?: string) {
  const normalized = normalizeWorkspaceRoot(workspaceRoot);
  if (!normalized) {
    return {
      ready: false,
      data: null,
      error: "WORKSPACE_DIRECTORY_NOT_CONFIGURED",
    };
  }
  const root = path.resolve(normalized);
  const res = await execCliJson(root, ["publish-check"]);
  const hasExplicitReadyTrue = res.data !== null && res.data.ready === true;
  const ready = res.ok && hasExplicitReadyTrue;
  const error =
    res.error ||
    (res.ok && !hasExplicitReadyTrue && res.data?.ready !== false
      ? "MISSING_EXPLICIT_READY_FLAG"
      : null);
  return { ready, data: res.data, error };
}
