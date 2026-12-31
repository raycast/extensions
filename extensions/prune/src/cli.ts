import { execFile } from "node:child_process";
import { constants } from "node:fs";
import { access, stat } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);
const minAPI = 1;
export const installCommand = "brew install gh0styx/tap/prune";
export const upgradeCommand = "brew upgrade gh0styx/tap/prune";

export class CliDependencyError extends Error {
  readonly kind: "missing" | "outdated" | "invalid";

  constructor(kind: CliDependencyError["kind"]) {
    super(
      {
        missing: "Install Prune CLI with Homebrew, then reopen this command.",
        outdated: "This Prune CLI is too old for this extension. Update it with Homebrew, then reopen this command.",
        invalid: "Set Prune CLI Path to an absolute path to an executable Prune CLI, or clear it to use Homebrew.",
      }[kind],
    );
    this.kind = kind;
  }
}

type ResolveOptions = {
  configuredPath?: string;
  candidates?: readonly string[];
  signal?: AbortSignal;
};

export async function resolveCli({ configuredPath, candidates, signal }: ResolveOptions = {}): Promise<string> {
  const custom = configuredPath?.trim();
  if (custom && !isAbsolute(custom)) throw new CliDependencyError("invalid");
  const brewPaths =
    process.arch === "arm64"
      ? ["/opt/homebrew/bin/prune", "/usr/local/bin/prune"]
      : ["/usr/local/bin/prune", "/opt/homebrew/bin/prune"];
  let found = false;
  for (const path of custom ? [custom] : (candidates ?? brewPaths)) {
    signal?.throwIfAborted();
    try {
      if (!(await stat(path)).isFile()) continue;
      await access(path, constants.X_OK);
    } catch {
      continue;
    }
    found = true;
    try {
      const { stdout } = await exec(path, ["capabilities", "--json"], { signal, timeout: 5_000 });
      const capability = JSON.parse(stdout) as { raycastAPI?: unknown };
      if (
        typeof capability?.raycastAPI === "number" &&
        Number.isInteger(capability.raycastAPI) &&
        capability.raycastAPI >= minAPI
      )
        return path;
    } catch {
      signal?.throwIfAborted();
    }
  }
  throw new CliDependencyError(found ? "outdated" : custom ? "invalid" : "missing");
}
