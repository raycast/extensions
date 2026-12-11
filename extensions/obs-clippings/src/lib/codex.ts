import { spawn } from "node:child_process";
import { existsSync, promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";

const RUN_TIMEOUT_MS = 5 * 60_000;
const LIST_TIMEOUT_MS = 30_000;

// Codex features that give the model tools. Summarizing needs none, and the article text is untrusted
// web content, so every way for it to run commands, open apps or drive a browser is switched off.
const DISABLED_FEATURES = ["shell_tool", "unified_exec", "apps", "browser_use", "computer_use"];

const MODEL_SLUG = /^[\w.:/-]+$/;

/** Finds the Codex CLI. Raycast doesn't always inherit the shell's PATH, so common install locations are checked too. */
export function resolveCodexCommand(configured?: string): string {
  if (configured?.trim()) return configured.trim();

  const home = os.homedir();
  const candidates =
    process.platform === "win32"
      ? [
          path.join(process.env.APPDATA ?? path.join(home, "AppData", "Roaming"), "npm", "codex.cmd"),
          path.join(home, "scoop", "shims", "codex.exe"),
          path.join(
            process.env.LOCALAPPDATA ?? path.join(home, "AppData", "Local"),
            "Microsoft",
            "WinGet",
            "Links",
            "codex.exe",
          ),
        ]
      : [
          "/opt/homebrew/bin/codex",
          "/usr/local/bin/codex",
          path.join(home, ".local", "bin", "codex"),
          path.join(home, ".npm-global", "bin", "codex"),
        ];
  return candidates.find((candidate) => existsSync(candidate)) ?? "codex";
}

/** Quotes an argument for cmd.exe, which runs .cmd shims such as the npm-installed codex.cmd. */
function quoteForCmd(arg: string): string {
  return /^[\w.:/\\=-]+$/.test(arg) ? arg : `"${arg.replace(/"/g, '""')}"`;
}

function runCodex(
  command: string,
  args: string[],
  options: { stdin?: string; cwd: string; timeoutMs: number },
): Promise<{ stdout: string; stderr: string }> {
  // .cmd and .bat files can only be started through the shell on Windows.
  const viaShell = process.platform === "win32" && !/\.exe$/i.test(command);
  const child = viaShell
    ? spawn([command, ...args].map(quoteForCmd).join(" "), { cwd: options.cwd, shell: true, windowsHide: true })
    : spawn(command, args, { cwd: options.cwd, windowsHide: true });

  return new Promise((resolve, reject) => {
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`Codex didn't finish within ${Math.round(options.timeoutMs / 1000)} seconds.`));
    }, options.timeoutMs);

    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("error", (error: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      reject(
        error.code === "ENOENT"
          ? new Error("Couldn't find the Codex CLI. Install it, or set Codex Path in the extension preferences.")
          : error,
      );
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) {
        resolve({ stdout, stderr });
      } else if (viaShell && code === 1 && /not recognized/i.test(stderr)) {
        reject(new Error("Couldn't find the Codex CLI. Install it, or set Codex Path in the extension preferences."));
      } else if (/log ?in|auth/i.test(stderr) && /not|required|expired/i.test(stderr)) {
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
