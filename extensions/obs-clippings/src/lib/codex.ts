import { execFile, spawn, type ChildProcess } from "node:child_process";
import { existsSync, promises as fs, readFileSync, realpathSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const RUN_TIMEOUT_MS = 5 * 60_000;
const LIST_TIMEOUT_MS = 30_000;
// How long to wait for Codex to go away after a timeout before reporting the timeout anyway.
const KILL_GRACE_MS = 5_000;

// Codex features that give the model tools. Summarizing needs none, and the article text is untrusted
// web content, so every way for it to run commands, open apps or drive a browser is switched off.
const DISABLED_FEATURES = ["shell_tool", "unified_exec", "apps", "browser_use", "computer_use"];

const MODEL_SLUG = /^[\w.:/-]+$/;

const NOT_FOUND = "Couldn't find the Codex CLI. Install it, or set Codex Path in the extension preferences.";

/**
 * npm installs Codex on Windows as a `codex.cmd` script that starts the real `codex.exe`.
 * Scripts can only run through a shell, which would turn the arguments into shell text,
 * so this finds the executable the script starts.
 */
function nativeCodexForShim(shim: string): string | undefined {
  const shimDir = path.dirname(shim);
  const packageDirs = [path.join(shimDir, "node_modules", "@openai", "codex")];
  try {
    // The script names the package's entry point relative to its own folder (%dp0% or %~dp0).
    const entry = /%(?:~dp0|dp0%)\\?([^"\r\n]*?)\\bin\\codex\.js/i.exec(readFileSync(shim, "utf8"));
    if (entry) packageDirs.unshift(path.resolve(shimDir, entry[1]));
  } catch {
    // Not a readable script; the standard npm layout above is still tried.
  }

  const x64 = ["win32-x64", "x86_64-pc-windows-msvc"];
  const arm64 = ["win32-arm64", "aarch64-pc-windows-msvc"];
  const platforms = process.arch === "arm64" ? [arm64, x64] : [x64, arm64];

  for (const packageDir of packageDirs) {
    let realDir = packageDir;
    try {
      realDir = realpathSync(packageDir);
    } catch {
      // Keep the path as given.
    }
    for (const [name, triple] of platforms) {
      const candidates = [
        // The platform package, nested under @openai/codex or installed beside it.
        path.join(packageDir, "node_modules", "@openai", `codex-${name}`, "vendor", triple, "bin", "codex.exe"),
        path.join(realDir, "..", `codex-${name}`, "vendor", triple, "bin", "codex.exe"),
        // Older releases shipped the executable inside @openai/codex itself.
        path.join(packageDir, "vendor", triple, "bin", "codex.exe"),
        path.join(packageDir, "vendor", triple, "codex", "codex.exe"),
      ];
      const found = candidates.find((candidate) => existsSync(candidate));
      if (found) return found;
    }
  }
  return undefined;
}

/** Looks a command up the way Windows does, but only accepts an executable or an npm script that leads to one. */
function findOnWindowsPath(name: string): string | undefined {
  for (const dir of (process.env.PATH ?? "").split(path.delimiter).filter(Boolean)) {
    const exe = path.join(dir, `${name}.exe`);
    if (existsSync(exe)) return exe;
    const shim = path.join(dir, `${name}.cmd`);
    if (existsSync(shim)) {
      const native = nativeCodexForShim(shim);
      if (native) return native;
    }
  }
  return undefined;
}

function resolveWindowsCodex(configured?: string): string {
  const home = os.homedir();
  const value = configured?.trim().replace(/^"(.*)"$/, "$1");

  if (value) {
    if (/\.exe$/i.test(value)) return value;
    // A bare command name, as typed in a terminal.
    if (!/[\\/]/.test(value)) {
      const found = findOnWindowsPath(value.replace(/\.(cmd|bat|ps1)$/i, ""));
      if (found) return found;
      throw new Error(NOT_FOUND);
    }
    if (!path.extname(value) && existsSync(`${value}.exe`)) return `${value}.exe`;
    // A script such as npm's codex.cmd, or the extensionless file beside it.
    const shim = /\.(cmd|bat|ps1)$/i.test(value) ? value : `${value}.cmd`;
    const native = nativeCodexForShim(shim);
    if (native) return native;
    throw new Error(
      `Codex Path points to a script (${path.basename(value)}), and the codex.exe it starts wasn't found. Set Codex Path to codex.exe itself.`,
    );
  }

  const npmDir = path.join(process.env.APPDATA ?? path.join(home, "AppData", "Roaming"), "npm");
  const candidates = [
    nativeCodexForShim(path.join(npmDir, "codex.cmd")),
    path.join(home, "scoop", "shims", "codex.exe"),
    path.join(
      process.env.LOCALAPPDATA ?? path.join(home, "AppData", "Local"),
      "Microsoft",
      "WinGet",
      "Links",
      "codex.exe",
    ),
    path.join(home, ".local", "bin", "codex.exe"),
  ];
  const found = candidates.find((candidate) => candidate && existsSync(candidate)) ?? findOnWindowsPath("codex");
  if (!found) throw new Error(NOT_FOUND);
  return found;
}

/**
 * Finds the Codex CLI. Raycast doesn't always inherit the shell's PATH, so common install locations are checked too.
 * On Windows the result is always an .exe, so it can be started without a shell.
 */
export function resolveCodexCommand(configured?: string): string {
  if (process.platform === "win32") return resolveWindowsCodex(configured);
  if (configured?.trim()) return configured.trim();

  const home = os.homedir();
  const candidates = [
    "/opt/homebrew/bin/codex",
    "/usr/local/bin/codex",
    path.join(home, ".local", "bin", "codex"),
    path.join(home, ".npm-global", "bin", "codex"),
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? "codex";
}

/** Stops the process and anything it started. On Windows `child.kill()` would leave its children running. */
function killTree(child: ChildProcess) {
  if (process.platform === "win32" && child.pid) {
    execFile("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true }, () => undefined);
  } else {
    child.kill("SIGKILL");
  }
}

function runCodex(
  command: string,
  args: string[],
  options: { stdin?: string; cwd: string; timeoutMs: number },
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    // Always an argument array and never a shell: the arguments include file paths.
    const child = spawn(command, args, { cwd: options.cwd, windowsHide: true });

    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let giveUp: NodeJS.Timeout | undefined;
    const timeoutError = () => new Error(`Codex didn't finish within ${Math.round(options.timeoutMs / 1000)} seconds.`);

    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child);
      // The promise settles on "close", once the process is gone, so the caller can remove its folder.
      // If the process can't be stopped, don't keep the caller waiting.
      giveUp = setTimeout(() => reject(timeoutError()), KILL_GRACE_MS);
    }, options.timeoutMs);

    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    // Codex may exit before reading all of its input, for example when it isn't signed in.
    // Without a listener that EPIPE would be thrown; "close" reports why Codex exited instead.
    child.stdin.on("error", () => undefined);
    child.on("error", (error: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      clearTimeout(giveUp);
      reject(error.code === "ENOENT" ? new Error(NOT_FOUND) : error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      clearTimeout(giveUp);
      if (timedOut) {
        reject(timeoutError());
      } else if (code === 0) {
        resolve({ stdout, stderr });
      } else if (/log(ged)? ?in|sign(ed)? ?in|auth/i.test(stderr) && /not|required|expired|again/i.test(stderr)) {
        reject(new Error("Codex isn't signed in. Run `codex login` in a terminal."));
      } else {
        const lastLine = stderr.trim().split(/\r?\n/).filter(Boolean).pop() ?? "";
        reject(new Error(`Codex exited with code ${code}${lastLine ? `: ${lastLine}` : ""}`));
      }
    });

    child.stdin.end(options.stdin ?? "");
  });
}

/**
 * Sends one prompt to Codex non-interactively and returns its final message.
 * Runs with the user's Codex sign-in but not their config.toml, so their MCP servers and rules don't load;
 * in an empty temporary folder, with a read-only sandbox, no tools, and no saved session.
 */
export async function codexComplete(prompt: string, options: { command?: string; model?: string }): Promise<string> {
  if (options.model && !MODEL_SLUG.test(options.model)) {
    throw new Error(`"${options.model}" isn't a valid Codex model name.`);
  }

  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), "obs-clippings-codex-"));
  const outputFile = path.join(workDir, "summary.txt");
  try {
    const args = [
      "exec",
      "--skip-git-repo-check",
      "--ephemeral",
      "--ignore-user-config",
      "--ignore-rules",
      "--sandbox",
      "read-only",
      "--color",
      "never",
      "--cd",
      workDir,
      "--output-last-message",
      outputFile,
      ...DISABLED_FEATURES.flatMap((feature) => ["--disable", feature]),
      ...(options.model ? ["--model", options.model] : []),
      "-", // read the prompt from stdin
    ];
    await runCodex(resolveCodexCommand(options.command), args, {
      stdin: prompt,
      cwd: workDir,
      timeoutMs: RUN_TIMEOUT_MS,
    });
    const text = (await fs.readFile(outputFile, "utf8").catch(() => "")).trim();
    if (!text) throw new Error("Codex returned an empty summary.");
    return text;
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export interface CodexModel {
  id: string;
  name: string;
}

/** Lists the models the signed-in Codex account offers, from `codex debug models`. */
export async function listCodexModels(command?: string): Promise<CodexModel[]> {
  const { stdout } = await runCodex(resolveCodexCommand(command), ["debug", "models"], {
    cwd: os.tmpdir(),
    timeoutMs: LIST_TIMEOUT_MS,
  });
  const catalog = JSON.parse(stdout) as {
    models?: { slug?: string; display_name?: string; visibility?: string; priority?: number }[];
  };
  return (catalog.models ?? [])
    .filter((model) => model.slug && model.visibility !== "hide")
    .sort((a, b) => (a.priority ?? 999) - (b.priority ?? 999))
    .map((model) => ({ id: model.slug as string, name: model.display_name || (model.slug as string) }));
}
