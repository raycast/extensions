import { basename, isAbsolute, join } from "node:path/posix";

export const groupTitles = {
  pinned: "Pinned",
  recent: "Recent",
  sidebar: "Other Projects",
} as const;
export type Project = {
  path: string;
  name: string;
  alias?: string;
  group: keyof typeof groupTitles;
  ssh?: { host: string; label: string };
};

// BaoCode stores a location, not an encoded URL: keep literal %, #, + and spaces in the folder.
export function sshHost(location: string): string | undefined {
  const host = /^ssh:\/\/([^/]+)\//.exec(location)?.[1];
  if (
    !host ||
    host.startsWith("-") ||
    host.startsWith("wsl+") ||
    /\s/.test(host) ||
    [...host].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127) ||
    location.includes("\0")
  )
    return;
  return host;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isLocalPath(path: unknown): path is string {
  return typeof path === "string" && isAbsolute(path) && !path.includes("\0");
}

const entries = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const fields = (value: unknown): Record<string, unknown> => (isRecord(value) ? value : {});

export function collectProjects(state: Record<string, unknown>, dataDirectory: string): Project[] {
  const sidebar = fields(state.sidebar);
  const ide = fields(state.ide);
  const names = fields(sidebar.projectNames);
  const hostNames = fields(sidebar.hostNames);
  const seen = new Set(Object.keys(fields(sidebar.hiddenProjects)));
  const workspaces = new Map<string, string>();
  for (const ws of entries(state.workspaces)) {
    // BaoCode restores a workspace under the current data directory, even if the saved path is stale.
    if (
      isRecord(ws) &&
      typeof ws.id === "string" &&
      ws.id &&
      basename(ws.id) === ws.id &&
      ws.id !== "." &&
      ws.id !== ".." &&
      typeof ws.name === "string" &&
      ws.name &&
      typeof ws.path === "string" &&
      Array.isArray(ws.folders)
    ) {
      workspaces.set(join(dataDirectory, "workspaces", ws.id), ws.name);
    }
  }

  const projects: Project[] = [];
  for (const [group, paths] of [
    ["pinned", sidebar.pinnedProjects],
    ["recent", ide.recentFolders],
    ["sidebar", sidebar.folders],
  ] as const) {
    for (const path of entries(paths)) {
      if (typeof path !== "string" || seen.has(path)) continue;
      const host = sshHost(path);
      if (!host && !isLocalPath(path)) continue;
      seen.add(path);
      const value = names[path];
      const alias = typeof value === "string" && value ? value : undefined;
      const folder = host ? path.slice(`ssh://${host}`.length) : path;
      const label = host && hostNames[host];
      projects.push({
        group,
        path,
        alias,
        name: workspaces.get(path) ?? alias ?? (basename(folder) || folder),
        ...(host && {
          ssh: {
            host,
            label: typeof label === "string" && label ? label : host,
          },
        }),
      });
    }
  }
  return projects;
}

const searchable = (value: string) => value.normalize("NFC").toLowerCase();

export function searchProjects(projects: Project[], query: string): Project[] {
  const needle = searchable(query.trim());
  return needle
    ? projects.filter(({ name, path, alias, ssh }) =>
        [name, path, alias, ssh?.label].some((field) => field !== undefined && searchable(field).includes(needle)),
      )
    : projects;
}

export function ideURL(path: string): string {
  if (!isLocalPath(path)) throw new Error("A local absolute path is required.");
  // FinderSync allows only alphanumerics and -._~/; URLSearchParams would encode spaces as '+'.
  const encoded = encodeURIComponent(path)
    .replace(/%2F/g, "/")
    .replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `baocode://ide?path=${encoded}`;
}
