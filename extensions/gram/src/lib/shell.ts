import { execFile, execFileSync } from "node:child_process";
import { userInfo } from "node:os";
import path from "node:path";
import util from "node:util";

export const execFilePromise = util.promisify(execFile);

export function shellEscape(arg: string): string {
  return `'${arg.replace(/'/g, "'\\''")}'`;
}

const POSIX_SHELL_NAMES = new Set(["sh", "bash", "zsh", "dash", "ksh", "ash", "mksh"]);

/**
 * Returns true when the given shell path's basename is a known POSIX shell
 * whose `-ilc` invocation accepts the POSIX-style command produced by
 * `shellEscape`.
 */
export function isPosixShell(shellPath: string): boolean {
  if (!shellPath) {
    return false;
  }
  return POSIX_SHELL_NAMES.has(path.basename(shellPath));
}

/**
 * Gets the user's default shell from the system.
 * Uses dscl (Directory Service) on macOS to read the UserShell attribute.
 * Falls back to /bin/zsh if unable to determine.
 */
function getUserShell(): string {
  try {
    const username = userInfo().username;
    const result = execFileSync("dscl", [".", "-read", `/Users/${username}`, "UserShell"], {
      encoding: "utf8",
    });
    // Output format: "UserShell: /path/to/shell"
    const match = result.match(/UserShell:\s*(.+)/);
    if (match?.[1]) {
      return match[1].trim();
    }
  } catch {
    // Fall through to default
  }
  return "/bin/zsh";
}

/**
 * Builds the `env -i ...` argv for running `command` and `args` inside an
 * interactive login shell. Extracted from `execWithCleanEnv` so unit tests
 * can assert the `-ilc` flag without spawning a shell process.
 *
 * A login-only `-l` shell skips `~/.zshrc`, where tools such as nvm, pyenv,
 * and oh-my-zsh configure PATH. Adding `-i` loads both login profiles and
 * interactive rc files, matching a normal terminal and Finder launches of Gram.
 *
 * Callers with non-POSIX user shells such as fish, nushell, elvish, xonsh, or
 * pwsh should pass `/bin/zsh` as `posixShell`, since those shells reject the
 * POSIX quoting used here. The user's profile still gets sourced by that shell.
 */
export function buildCleanEnvArgs(command: string, args: string[], posixShell: string, home: string): string[] {
  const escapedArgs = args.map(shellEscape).join(" ");
  const shellCommand = `${shellEscape(command)} ${escapedArgs}`;

  return [
    "-i",
    `HOME=${home}`,
    `USER=${process.env.USER || userInfo().username}`,
    posixShell,
    // Flags: interactive shell (-i), login shell (-l), execute command string (-c).
    "-ilc",
    shellCommand,
  ];
}

/**
 * Executes a command with a clean environment using `env -i` and an
 * interactive login shell. This isolates child processes from Raycast's
 * environment variables while resolving the user's terminal PATH.
 */
export async function execWithCleanEnv(command: string, args: string[]): Promise<void> {
  const userShell = getUserShell();

  // Non-POSIX shells (fish, nushell, elvish, xonsh, pwsh, ...) don't accept
  // the POSIX-style quoted command syntax built below, so fall back to /bin/zsh.
  // Note: Falling back to /bin/zsh will not load config files from non-POSIX shells (e.g. config.fish).
  const posixShell = isPosixShell(userShell) ? userShell : "/bin/zsh";

  const user = userInfo();
  await execFilePromise("env", buildCleanEnvArgs(command, args, posixShell, process.env.HOME || user.homedir));
}
