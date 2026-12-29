import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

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
  try {
    const { stdout } = await run(
      "/usr/bin/git",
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
