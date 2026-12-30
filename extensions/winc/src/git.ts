import { execFile } from "node:child_process";
import { access, constants, realpath } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

// Share one lookup across workers, including a missing toolchain. The macOS
// Git launcher can show an installation dialog even for a read-only check.
let gitPath: Promise<string | undefined> | undefined;

async function findGit(): Promise<string | undefined> {
  try {
    const { stdout } = await run("/usr/bin/xcode-select", ["-p"], { timeout: 2000 });
    const developerDir = stdout.trim();
    if (!isAbsolute(developerDir)) return undefined;
    const executable = await realpath(join(developerDir, "usr", "bin", "git"));
    if (executable === "/usr/bin/git") return undefined;
    await access(executable, constants.X_OK);
    return executable;
  } catch {
    return undefined;
  }
}

export interface GitStatus {
  branch: string;
  changes: number;
  conflicts: number;
  ahead: number;
  behind: number;
}

export function parseGitStatus(output: string): GitStatus | undefined {
  let branch = "";
  let oid = "";
  let changes = 0;
  let conflicts = 0;
  let ahead = 0;
  let behind = 0;
  const records = output.split("\0");
  for (let i = 0; i < records.length; i++) {
    const entry = records[i];
    if (!entry) continue;
    if (entry.startsWith("# branch.head ")) {
      branch = entry.slice("# branch.head ".length);
    } else if (entry.startsWith("# branch.oid ")) {
      oid = entry.slice("# branch.oid ".length);
    } else if (entry.startsWith("# branch.ab ")) {
      const counts = /^# branch\.ab \+(\d+) -(\d+)$/.exec(entry);
      if (counts) {
        ahead = Number(counts[1]);
        behind = Number(counts[2]);
      }
    } else if (/^[12u?] /.test(entry)) {
      changes++;
      if (entry.startsWith("u ")) conflicts++;
      // A rename or copy carries its original path in a second NUL-delimited field.
      if (entry.startsWith("2 ")) i++;
    }
  }

  if (!branch) return undefined;
  if (branch === "(detached)") branch = "HEAD " + oid.slice(0, 7);
  return { branch, changes, conflicts, ahead, behind };
}

export async function readGitStatus(path: string, signal?: AbortSignal): Promise<GitStatus | undefined> {
  if (signal?.aborted) return undefined;
  gitPath ??= findGit();
  const executable = await gitPath;
  if (!executable || signal?.aborted) return undefined;

  try {
    const { stdout } = await run(
      executable,
      [
        "--no-optional-locks",
        "-c",
        "core.fsmonitor=false",
        "status",
        "--porcelain=v2",
        "--branch",
        "--ahead-behind",
        "--untracked-files=normal",
        "-z",
      ],
      {
        cwd: path,
        env: { ...process.env, GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0" },
        timeout: 4000,
        signal,
      },
    );
    return parseGitStatus(stdout);
  } catch {
    // A missing Git installation, non-repository or slow checkout must not block opening a project.
    return undefined;
  }
}
