export type ProjectKind = "git" | "folder";

export type ProjectWorktree = {
  id: string;
  projectId: string;
  hostId: string;
  path: string;
  displayName: string;
  branch: string | null;
  isMain: boolean;
  isPinned: boolean;
  isArchived: boolean;
  comment: string | null;
};

export type OrcaProject = {
  id: string;
  displayName: string;
  kind: ProjectKind;
  repoSlug: string | null;
  remoteUrl: string | null;
  localPath: string | null;
  activeWorktrees: ProjectWorktree[];
};

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : {};

const asString = (value: unknown): string =>
  typeof value === "string" ? value : "";

const asNullableString = (value: unknown): string | null => {
  const trimmed = asString(value).trim();
  return trimmed ? trimmed : null;
};

function normalizeBranch(rawBranch: string | null): string | null {
  if (!rawBranch) return null;
  return rawBranch.replace(/^refs\/heads\//, "");
}

/**
 * An https address a browser can open, from the provider Orca recognised or
 * from the git remote. Null for a remote it cannot turn into one.
 */
export function deriveBrowserUrl(
  providerIdentity: Record<string, unknown>,
  gitRemoteIdentity: Record<string, unknown>,
): string | null {
  const provider = asNullableString(providerIdentity.provider);
  const owner = asNullableString(providerIdentity.owner);
  const repo = asNullableString(providerIdentity.repo);
  if (provider === "github" && owner && repo) {
    return `https://github.com/${owner}/${repo}`;
  }

  const remoteUrl = asNullableString(gitRemoteIdentity.remoteUrl);
  if (!remoteUrl) return null;

  if (remoteUrl.startsWith("https://") || remoteUrl.startsWith("http://")) {
    // A token embedded in the remote must never reach the browser URL.
    let url: URL;
    try {
      url = new URL(remoteUrl);
    } catch {
      return null;
    }
    url.username = "";
    url.password = "";
    return url.toString().replace(/\.git$/, "");
  }

  const scpMatch = /^git@([^:]+):(.+?)(?:\.git)?$/.exec(remoteUrl);
  if (scpMatch) return `https://${scpMatch[1]}/${scpMatch[2]}`;

  return null;
}

/**
 * The folder of each project on this machine. A project can be set up on
 * several hosts; the local setup wins, otherwise the first one listed.
 */
function parseLocalSetupPaths(setupsResult: unknown): Map<string, string> {
  const map = new Map<string, string>();
  const setups = asRecord(setupsResult).setups;
  if (!Array.isArray(setups)) return map;

  for (const rawSetup of setups) {
    const setup = asRecord(rawSetup);
    const projectId = asNullableString(setup.projectId);
    const hostId = asNullableString(setup.hostId);
    const path = asNullableString(setup.path);
    if (!projectId || !path) continue;
    if (hostId === "local" || !map.has(projectId)) map.set(projectId, path);
  }
  return map;
}

function parseActiveWorktreesByProject(
  worktreesResult: unknown,
): Map<string, ProjectWorktree[]> {
  const map = new Map<string, ProjectWorktree[]>();
  const worktrees = asRecord(worktreesResult).worktrees;
  if (!Array.isArray(worktrees)) return map;

  for (const rawWorktree of worktrees) {
    const worktree = asRecord(rawWorktree);
    const id = asNullableString(worktree.id);
    const projectId = asNullableString(worktree.projectId);
    if (!id || !projectId || worktree.isArchived === true) continue;

    const list = map.get(projectId) ?? [];
    list.push({
      id,
      projectId,
      hostId: asNullableString(worktree.hostId) ?? "local",
      path: asString(worktree.path),
      displayName: asNullableString(worktree.displayName) ?? "",
      branch: normalizeBranch(asNullableString(worktree.branch)),
      isMain: worktree.isMainWorktree === true,
      isPinned: worktree.isPinned === true,
      isArchived: false,
      comment: asNullableString(worktree.comment),
    });
    map.set(projectId, list);
  }

  // The main checkout first, then the pinned ones, then the rest by name.
  for (const list of map.values()) {
    list.sort((a, b) => {
      if (a.isMain !== b.isMain) return a.isMain ? -1 : 1;
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      return a.displayName.localeCompare(b.displayName, "en", {
        sensitivity: "base",
      });
    });
  }

  return map;
}

/** Joins `project list`, `project setups` and `worktree list` on the project id, sorted by name. */
export function parseProjects(
  projectListResult: unknown,
  projectSetupsResult: unknown,
  worktreeListResult: unknown,
): OrcaProject[] {
  const rawProjects = asRecord(projectListResult).projects;
  if (!Array.isArray(rawProjects)) return [];

  const localPathByProject = parseLocalSetupPaths(projectSetupsResult);
  const worktreesByProject = parseActiveWorktreesByProject(worktreeListResult);
  const projects: OrcaProject[] = [];

  for (const rawProject of rawProjects) {
    const project = asRecord(rawProject);
    const id = asNullableString(project.id);
    if (!id) continue;

    const providerIdentity = asRecord(project.providerIdentity);
    const gitRemoteIdentity = asRecord(project.gitRemoteIdentity);
    const owner = asNullableString(providerIdentity.owner);
    const repo = asNullableString(providerIdentity.repo);

    projects.push({
      id,
      displayName: asNullableString(project.displayName) ?? id,
      kind: project.kind === "folder" ? "folder" : "git",
      repoSlug: owner && repo ? `${owner}/${repo}` : null,
      remoteUrl: deriveBrowserUrl(providerIdentity, gitRemoteIdentity),
      localPath: localPathByProject.get(id) ?? null,
      activeWorktrees: worktreesByProject.get(id) ?? [],
    });
  }

  return projects.sort((a, b) =>
    a.displayName.localeCompare(b.displayName, "en", { sensitivity: "base" }),
  );
}

/**
 * The worktree `orca worktree activate` takes to show a project. Null when the
 * CLI cannot open it: folder workspaces cannot be activated from there yet, and
 * a git project with no active worktree has nothing to open.
 */
export function primaryWorktreeOf(
  project: OrcaProject,
): ProjectWorktree | null {
  if (project.kind === "folder") return null;
  return project.activeWorktrees[0] ?? null;
}
