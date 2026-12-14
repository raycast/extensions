import { execFile } from "child_process";
import os from "os";
import path from "path";
import { expandPath, isWindows } from "@/lib/platform";

const MARKER = "__UNHARNESSED_RAYCAST_ENV__";

let memo: Promise<NodeJS.ProcessEnv> | undefined;

function readLoginShell(shell: string): Promise<NodeJS.ProcessEnv> {
  // A fixed script, no user input: print the environment between two markers so
  // any output from the shell's startup files is ignored.
  const script = `printf '%s' '${MARKER}'; command env -0; printf '%s' '${MARKER}'`;
  return new Promise((resolve, reject) => {
    execFile(
      shell,
      ["-ilc", script],
      {
        timeout: 5000,
        maxBuffer: 10 * 1024 * 1024,
        env: { ...process.env, DISABLE_AUTO_UPDATE: "true", ZSH_TMUX_AUTOSTARTED: "true", ZSH_TMUX_AUTOSTART: "false" },
      },
      (error, stdout) => {
        const start = stdout.indexOf(MARKER);
        const end = stdout.lastIndexOf(MARKER);
        if (start === -1 || end <= start) {
          reject(error ?? new Error(`No environment from ${shell}`));
          return;
        }
        const env: NodeJS.ProcessEnv = {};
        for (const entry of stdout.slice(start + MARKER.length, end).split("\0")) {
          const index = entry.indexOf("=");
          if (index > 0) env[entry.slice(0, index)] = entry.slice(index + 1);
        }
        if (!env.PATH) reject(new Error(`No PATH from ${shell}`));
        else resolve(env);
      },
    );
  });
}

function withFallbackPath(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const home = os.homedir();
  const extra = [
    path.join(home, ".local", "bin"),
    path.join(home, ".cargo", "bin"),
    "/opt/homebrew/bin",
    "/usr/local/bin",
    "/usr/bin",
    "/bin",
  ];
  const current = (env.PATH ?? "").split(path.delimiter).filter(Boolean);
  const merged = [...current, ...extra.filter((entry) => !current.includes(entry))];
  return { ...env, PATH: merged.join(path.delimiter) };
}

async function loadEnv(): Promise<NodeJS.ProcessEnv> {
  // Raycast for Windows passes the user's environment through; macOS apps get a
  // minimal PATH, so read the login shell's environment there.
  // The environment can hold secrets: keep it in memory only, never on disk.
  if (isWindows) return { ...process.env };

  const shells = [process.env.SHELL, "/bin/zsh"].filter((entry): entry is string => Boolean(entry));
  for (const shell of [...new Set(shells)]) {
    try {
      return withFallbackPath(await readLoginShell(shell));
    } catch {
      // Try the next shell.
    }
  }
  return withFallbackPath({ ...process.env });
}

/** The environment runs are spawned with: the user's login-shell environment on macOS. */
export function getSpawnEnv(): Promise<NodeJS.ProcessEnv> {
  memo ??= loadEnv().catch((error) => {
    memo = undefined;
    throw error;
  });
  return memo;
}

/**
 * Unharnessed's own folder as runs see it: `~/.unharnessed`, or the
 * UNHARNESSED_CODING_AGENT_DIR the user exports in their shell.
 */
export async function resolveAgentDir(): Promise<string> {
  const env = await getSpawnEnv().catch(() => process.env);
  const override = env.UNHARNESSED_CODING_AGENT_DIR;
  return override ? expandPath(override) : path.join(os.homedir(), ".unharnessed");
}
