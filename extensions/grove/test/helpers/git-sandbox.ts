import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { TempDir } from "./temp";

/**
 * Runs git with a config that ignores the machine's: no system or global config, a test
 * identity, `main` as the default branch, and file:// submodules allowed.
 */
const ISOLATED_CONFIG = [
  "-c",
  "user.name=Grove Tests",
  "-c",
  "user.email=grove-tests@example.invalid",
  "-c",
  "init.defaultBranch=main",
  "-c",
  "core.autocrlf=false",
  "-c",
  "commit.gpgsign=false",
  "-c",
  "protocol.file.allow=always",
];

/** A temp folder for building real git repos, worktrees and submodules. */
export class GitSandbox {
  private readonly temp = new TempDir();

  get root(): string {
    return this.temp.path;
  }

  /** Full path of a relative path ('/' separators are fine). */
  path(...relative: string[]): string {
    return this.temp.combine(...relative);
  }

  file(relative: string, content = ""): string {
    return this.temp.file(relative, content);
  }

  dir(relative: string): string {
    return this.temp.dir(relative);
  }

  /** Runs git in `workingDir` (relative to the sandbox) and returns its trimmed output. */
  git(workingDir: string, ...args: string[]): string {
    try {
      return execFileSync("git", [...ISOLATED_CONFIG, ...args], {
        cwd: path.join(this.root, workingDir),
        env: {
          ...process.env,
          GIT_CONFIG_NOSYSTEM: "1",
          GIT_CONFIG_GLOBAL: path.join(this.root, ".gitconfig-isolated"),
          GIT_TERMINAL_PROMPT: "0",
        },
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      }).trim();
    } catch (e) {
      const stderr = (e as { stderr?: string }).stderr ?? "";
      throw new Error(`git ${args.join(" ")} failed in ${workingDir || "."}: ${stderr}`);
    }
  }

  /** `git init`, then commits the given files (each containing its own name; default README.md). */
  initRepo(relative: string, ...files: string[]): string {
    fs.mkdirSync(this.path(relative), { recursive: true });
    this.git(relative, "init", "-q");
    for (const file of files.length > 0 ? files : ["README.md"]) {
      this.file(path.join(relative, file), file);
    }
    this.git(relative, "add", "-A");
    this.git(relative, "commit", "-q", "-m", "initial");
    return this.path(relative);
  }

  dispose(): void {
    this.temp.dispose();
  }
}

let cachedVersion: number[] | undefined;

/** True when the installed git is at least `major.minor`. */
export function gitAtLeast(major: number, minor: number): boolean {
  cachedVersion ??= (execFileSync("git", ["--version"], { encoding: "utf8" }).match(/(\d+)\.(\d+)/) ?? [])
    .slice(1)
    .map(Number);
  const [a = 0, b = 0] = cachedVersion;
  return a > major || (a === major && b >= minor);
}
