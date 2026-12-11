import { readdir, stat } from "node:fs/promises";
import { basename, dirname, join, relative } from "node:path";
import { FileKitError } from "../errors";
import { runFile } from "../shell/run";

const GIT = "/usr/bin/git";

async function git(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await runFile(GIT, ["-C", cwd, ...args], { timeoutMs: 15_000 });
  return stdout.trim();
}

export interface RepoInfo {
  root: string;
  branch?: string;
  commit: string;
  /** Web URL of the "origin" remote (or the first remote), if it's a known host or plain https. */
  web?: string;
  host?: "github" | "gitlab" | "bitbucket" | "other";
}

/** "git@github.com:me/app.git" or "https://github.com/me/app.git" → "https://github.com/me/app". */
export function remoteToWeb(remote: string): string | undefined {
  const r = remote.trim();
  let m = /^git@([^:]+):(.+?)(?:\.git)?\/?$/.exec(r);
  if (m) return `https://${m[1]}/${m[2]}`;
  m = /^ssh:\/\/git@([^/:]+)(?::\d+)?\/(.+?)(?:\.git)?\/?$/.exec(r);
  if (m) return `https://${m[1]}/${m[2]}`;
  m = /^https?:\/\/(?:[^@/]+@)?([^/]+)\/(.+?)(?:\.git)?\/?$/.exec(r);
  if (m) return `https://${m[1]}/${m[2]}`;
  return undefined;
}

export function hostOf(web: string | undefined): RepoInfo["host"] {
  if (!web) return undefined;
  if (/github/.test(web)) return "github";
  if (/gitlab/.test(web)) return "gitlab";
  if (/bitbucket/.test(web)) return "bitbucket";
  return "other";
}

export async function repoInfo(path: string): Promise<RepoInfo> {
  const dir = (await stat(path)).isDirectory() ? path : dirname(path);
  let root: string;
  try {
    root = await git(dir, ["rev-parse", "--show-toplevel"]);
  } catch {
    throw new FileKitError("not-supported", `${basename(path)} isn't in a git repository`);
  }
  const branch = await git(root, ["symbolic-ref", "--quiet", "--short", "HEAD"]).catch(() => undefined);
  const commit = await git(root, ["rev-parse", "HEAD"]).catch(() => "");
  const remotes = (await git(root, ["remote"]).catch(() => "")).split("\n").filter(Boolean);
  const remote = remotes.includes("origin") ? "origin" : remotes[0];
  const url = remote ? await git(root, ["remote", "get-url", remote]).catch(() => "") : "";
  const web = url ? remoteToWeb(url) : undefined;
  return { root, branch, commit, web, host: hostOf(web) };
}

/**
 * Link to a file (and line) on GitHub, GitLab or Bitbucket. With permalink, the link uses the commit,
 * so it keeps pointing at the same lines after later changes.
 */
export function fileLink(
  info: RepoInfo,
  path: string,
  options: { line?: number; endLine?: number; permalink?: boolean } = {},
): string {
  if (!info.web) throw new FileKitError("not-supported", "This repository has no web remote");
  const rel = relative(info.root, path).split("/").map(encodeURIComponent).join("/");
  const ref = options.permalink || !info.branch ? info.commit : encodeURIComponent(info.branch);
  const { line, endLine } = options;
  switch (info.host) {
    case "gitlab":
      return `${info.web}/-/blob/${ref}/${rel}${line ? `#L${line}${endLine ? `-${endLine}` : ""}` : ""}`;
    case "bitbucket":
      return `${info.web}/src/${ref}/${rel}${line ? `#lines-${line}${endLine ? `:${endLine}` : ""}` : ""}`;
    default:
      return `${info.web}/blob/${ref}/${rel}${line ? `#L${line}${endLine ? `-L${endLine}` : ""}` : ""}`;
  }
}

export type GitStatus = "modified" | "added" | "deleted" | "renamed" | "untracked" | "conflicted" | "ignored";

/** Changed files in the repository, by path relative to its root. */
export async function gitStatus(root: string): Promise<Map<string, GitStatus>> {
  const out = new Map<string, GitStatus>();
  const raw = await runFile(GIT, ["-C", root, "status", "--porcelain=v1", "-z", "--untracked-files=normal"], {
    timeoutMs: 30_000,
  }).then((r) => r.stdout);
  const parts = raw.split("\0");
  for (let i = 0; i < parts.length; i += 1) {
    const entry = parts[i];
    if (entry.length < 4) continue;
    const code = entry.slice(0, 2);
    const rel = entry.slice(3);
    const status: GitStatus =
      code === "??"
        ? "untracked"
        : code === "!!"
          ? "ignored"
          : /U|AA|DD/.test(code)
            ? "conflicted"
            : code.includes("R")
              ? "renamed"
              : code.includes("A")
                ? "added"
                : code.includes("D")
                  ? "deleted"
                  : "modified";
    out.set(rel, status);
    if (code.includes("R") || code.includes("C")) i += 1; // the original name follows
  }
  return out;
}

// MARK: Project health and structure

export interface HealthCheck {
  title: string;
  ok: boolean;
  detail: string;
}

/** A quick checklist of what a healthy project usually has. Read-only, no network. */
export async function projectHealth(root: string): Promise<HealthCheck[]> {
  const names = new Set(await readdir(root).catch(() => [] as string[]));
  const has = (re: RegExp) => [...names].some((n) => re.test(n));
  const dirHas = async (dir: string, re: RegExp) =>
    (await readdir(join(root, dir)).catch(() => [] as string[])).some((n) => re.test(n));
  const ci =
    (await dirHas(".github/workflows", /\.ya?ml$/)) ||
    has(/^\.gitlab-ci\.yml$|^\.circleci$|^Jenkinsfile$|^azure-pipelines\.yml$|^bitbucket-pipelines\.yml$/);
  const tests = has(/^(tests?|spec|__tests__)$/) || (await dirHas("src", /\.(test|spec)\./));
  const lock = has(
    /^(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb|Cargo\.lock|poetry\.lock|uv\.lock|Gemfile\.lock|go\.sum|composer\.lock)$/,
  );
  const manifest = has(
    /^(package\.json|pyproject\.toml|go\.mod|Cargo\.toml|Gemfile|composer\.json|pom\.xml|build\.gradle(\.kts)?|Package\.swift)$/,
  );
  const envCommitted =
    names.has(".env") &&
    (await git(root, ["ls-files", "--error-unmatch", ".env"])
      .then(() => true)
      .catch(() => false));
  return [
    { title: "README", ok: has(/^readme(\.|$)/i), detail: "Explains what the project is and how to run it" },
    { title: "License", ok: has(/^(licen[cs]e|copying)(\.|$)/i), detail: "Says how others may use the code" },
    { title: ".gitignore", ok: names.has(".gitignore"), detail: "Keeps build output and secrets out of git" },
    { title: "Lockfile", ok: !manifest || lock, detail: "Pins exact dependency versions" },
    { title: "Tests", ok: tests, detail: "A tests folder or *.test.* files" },
    { title: "Continuous integration", ok: ci, detail: "GitHub Actions, GitLab CI or similar" },
    {
      title: "Editor settings",
      ok: names.has(".editorconfig") || has(/^\.prettierrc|^\.eslintrc|^eslint\.config|^biome\.json|^ruff\.toml/),
      detail: "Formatting rules everyone shares",
    },
    {
      title: ".env not committed",
      ok: !envCommitted,
      detail: envCommitted ? ".env is tracked by git; remove it and rotate its secrets" : "Secrets stay out of git",
    },
  ];
}

/** A Mermaid flowchart of the folder structure, a few levels deep (files grouped as counts). */
export async function mermaidStructure(
  root: string,
  depth = 2,
  skip: (rel: string) => boolean = () => false,
): Promise<string> {
  const lines = ["graph LR"];
  let n = 0;
  const id = () => `n${(n += 1)}`;
  const label = (s: string) => s.replace(/["[\]{}()<>|]/g, " ").trim() || "(root)";
  const rootId = id();
  lines.push(`  ${rootId}["${label(basename(root))}/"]`);
  const visit = async (dir: string, parent: string, level: number) => {
    const entries = (await readdir(dir, { withFileTypes: true }).catch(() => []))
      .filter((e) => !e.name.startsWith("."))
      .sort((a, b) => a.name.localeCompare(b.name));
    const folders = entries.filter((e) => e.isDirectory() && !skip(relative(root, join(dir, e.name))));
    const files = entries.filter((e) => e.isFile());
    for (const f of folders.slice(0, 15)) {
      const child = id();
      lines.push(`  ${parent} --> ${child}["${label(f.name)}/"]`);
      if (level < depth) await visit(join(dir, f.name), child, level + 1);
    }
    if (files.length) {
      const child = id();
      lines.push(`  ${parent} -.- ${child}(["${files.length} file${files.length === 1 ? "" : "s"}"])`);
    }
  };
  await visit(root, rootId, 1);
  return lines.join("\n");
}
