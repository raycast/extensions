import { execute, findExecutable } from "./workstream.ts";
import type { Repository } from "./workstream.ts";

type PullRequest = {
  status: "merged" | "open" | "draft" | "closed";
  number: number;
  title: string;
  url: string;
};

type PRResult =
  PullRequest | { status: "none" } | { status: "unavailable"; message: string };

export function parsePRs(json: string): PullRequest | { status: "none" } {
  const prs = JSON.parse(json);
  if (!Array.isArray(prs)) throw new Error("Unexpected pull request response.");
  if (prs.length === 0) return { status: "none" };

  const pr = prs[0];
  if (
    !pr ||
    !Number.isInteger(pr.number) ||
    typeof pr.title !== "string" ||
    typeof pr.url !== "string" ||
    typeof pr.isDraft !== "boolean"
  )
    throw new Error("Unexpected pull request response.");

  const fields = { number: pr.number, title: pr.title, url: pr.url };
  switch (pr.state) {
    case "MERGED":
      return { ...fields, status: "merged" };
    case "OPEN":
      return { ...fields, status: pr.isDraft ? "draft" : "open" };
    case "CLOSED":
      return { ...fields, status: "closed" };
    default:
      throw new Error("Unexpected pull request state.");
  }
}

function githubRepository(origin: string): string | undefined {
  const url = URL.parse(
    origin.includes("://")
      ? origin
      : origin.replace(/^(?:[^@/:]+@)?([^/:]+):/, "ssh://$1/"),
  );
  if (!url || !["https:", "http:", "ssh:", "git:"].includes(url.protocol))
    return;
  const host = url.hostname === "ssh.github.com" ? "github.com" : url.hostname;
  if (
    !host ||
    (host !== "github.com" && host !== process.env.GH_HOST?.toLowerCase())
  )
    return;

  const slug = url.pathname
    .replace(/\/$/, "")
    .replace(/\.git$/, "")
    .match(/^\/([\w.-]+\/[\w.-]+)$/)?.[1];
  if (slug) return `${host}/${slug}`;
}

async function fetchRepoPR(repo: Repository, gh: string): Promise<PRResult> {
  if (!repo.branch || repo.branch === "(detached)")
    return { status: "unavailable", message: "No branch is checked out." };

  let origin: string;
  try {
    const { stdout } = await execute("git", ["remote", "get-url", "origin"], {
      cwd: repo.path,
    });
    origin = stdout.trim();
  } catch {
    return {
      status: "unavailable",
      message: "Could not read the origin remote.",
    };
  }

  const target = githubRepository(origin);
  if (!target)
    return {
      status: "unavailable",
      message: "Origin is not a recognized GitHub remote.",
    };

  try {
    const { stdout } = await execute(
      gh,
      [
        "pr",
        "list",
        "--repo",
        target,
        "--head",
        repo.branch,
        "--state",
        "all",
        "--json",
        "number,title,url,state,isDraft,mergedAt",
        "--limit",
        "1",
      ],
      {
        cwd: repo.path,
        env: { ...process.env, GH_PROMPT_DISABLED: "1" },
        timeout: 20_000,
      },
    );
    return parsePRs(stdout);
  } catch (error) {
    const stderr = (error as { stderr?: string }).stderr?.trim();
    return {
      status: "unavailable",
      message:
        stderr ||
        (error instanceof SyntaxError
          ? "Could not read the GitHub CLI response."
          : "GitHub CLI could not complete the lookup."),
    };
  }
}

export async function fetchStreamPRs(repos: Repository[]) {
  const counts = {
    merged: 0,
    open: 0,
    draft: 0,
    closed: 0,
    none: 0,
    unavailable: 0,
  };
  if (repos.length === 0) return { repos: [], counts };

  const gh = await findExecutable("gh");
  if (!gh)
    throw new Error(
      "GitHub CLI (gh) was not found. Install gh to check pull requests.",
    );

  const results = await Promise.all(
    repos.map(async (repo) => ({ repo, result: await fetchRepoPR(repo, gh) })),
  );
  for (const { result } of results) counts[result.status]++;
  return { repos: results, counts };
}
