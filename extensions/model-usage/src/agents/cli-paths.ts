import { accessSync, constants, statSync } from "node:fs";
import { homedir } from "node:os";
import { posix, win32 } from "node:path";

type Cli = "claude" | "agy" | "gh";

/** Raycast can start without the shell's PATH. Prefer known installs, including native Windows executables. */
export function cliPaths(name: Cli, platform = process.platform, env = process.env, home = homedir()): string[] {
  if (platform !== "win32") {
    const local = posix.join(home, ".local", "bin", name);
    const standard = ["/opt/homebrew/bin/" + name, "/usr/local/bin/" + name];
    return name === "gh"
      ? [...standard, local, posix.join(home, "Library/Application Support/com.conductor.app/bin/gh")]
      : [local, ...standard];
  }

  const local = env.LOCALAPPDATA || win32.join(home, "AppData", "Local");
  const dirs = {
    claude: win32.join(home, ".local", "bin"),
    agy: win32.join(local, "agy", "bin"),
    gh: win32.join(env.ProgramFiles || "C:\\Program Files", "GitHub CLI"),
  };
  // Never run a shell wrapper or search the current directory for a credential helper.
  const fromPath = (env.PATH ?? env.Path ?? "").split(";").map((dir) => dir.trim().replace(/^"(.*)"$/, "$1"));
  return [...new Set([dirs[name], ...fromPath])]
    .filter((dir) => /^[A-Za-z]:[\\/]/.test(dir))
    .map((dir) => win32.join(dir, name + ".exe"));
}

export function findCli(name: Cli): string | undefined {
  return cliPaths(name).find((file) => {
    try {
      accessSync(file, constants.X_OK);
      return statSync(file).isFile();
    } catch {
      return false;
    }
  });
}
