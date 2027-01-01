import { getPreferenceValues } from "@raycast/api";
import { useCachedPromise, useCachedState, usePromise } from "@raycast/utils";
import { readdirSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { useRef } from "react";
import { Project } from "./model";
import { script } from "./rex";

// On macOS ~/code is ~/Code, so these are matched without regard to case
// Documents/GitHub is where GitHub Desktop clones to
const DEFAULT_ROOTS = [
  "Code",
  "Projects",
  "Developer",
  "dev",
  "src",
  "repos",
  "git",
  "GitHub",
  "Documents/GitHub",
  "workspace",
];

/** The folders searched for projects, as typed in the preferences or else the defaults */
export function searchedFolders() {
  const { projectFolders } = getPreferenceValues<Preferences.Projects>();
  const typed = (projectFolders ?? "")
    .split(",")
    .map((folder) => folder.trim())
    .filter(Boolean);
  return typed.length > 0 ? typed : DEFAULT_ROOTS.map((root) => `~/${root}`);
}

// A folder this Mac keeps from Raycast, such as Documents, reads as empty and holds no repo
function quietly<T>(read: () => T) {
  try {
    return read();
  } catch {
    return undefined;
  }
}

// Git repos directly inside each folder. A worktree's .git is a file, so worktrees are left out.
function localProjects() {
  const projects = new Map<string, Project>();
  for (const folder of searchedFolders()) {
    const root = folder.replace(/^~(?=$|\/)/, homedir());
    // Spelled as on disk, as macOS finds ~/code for ~/Code too
    const real = quietly(() => realpathSync.native(root));
    if (!real) continue;
    for (const name of quietly(() => readdirSync(real)) ?? []) {
      const git = quietly(() => statSync(join(real, name, ".git"), { throwIfNoEntry: false }));
      if (name.startsWith(".") || !git?.isDirectory()) continue;
      projects.set(join(real, name), { path: join(real, name), name, host: "", modified: git.mtimeMs });
    }
  }
  return [...projects.values()].sort((a, b) => (b.modified ?? 0) - (a.modified ?? 0));
}

async function hostProjects(host: string): Promise<Project[]> {
  const { projects } = await script<{ projects: unknown }>(host, "projects.lua", { roots: searchedFolders() });
  // Lua has one kind of table, so an empty list arrives as {}
  const paths = Array.isArray(projects) ? (projects as string[]) : [];
  return [...new Set(paths)].map((path) => ({ path, name: path.split("/").pop() ?? path, host }));
}

type Listed = { host: string; projects?: Project[]; error?: string };

/**
 * The projects on this Mac, and those on the given hosts as each of the live ones answers. What a
 * host said last time is shown until then. A host that can't be listed is returned in failed.
 */
export function useProjects(hosts: string[], live: string[]) {
  const local = useCachedPromise(async () => localProjects(), []);
  const [remote, setRemote] = useCachedState<Record<string, Project[]>>("remote-projects", {});
  // A newer request, such as a refresh, aborts the one before, so an older reply can't replace a newer list
  const abortable = useRef<AbortController>(null);
  const listed = usePromise(
    (reachable: string) => {
      const signal = abortable.current?.signal;
      return Promise.all(
        (reachable ? reachable.split("\n") : []).map((host): Promise<Listed> =>
          hostProjects(host).then(
            // Each host's projects are shown as soon as it answers, without waiting on the others
            (projects) => {
              if (!signal?.aborted) setRemote((all) => ({ ...all, [host]: projects }));
              return { host, projects };
            },
            (error) => ({ host, error: error instanceof Error ? error.message : String(error) }),
          ),
        ),
      );
    },
    [live.join("\n")],
    { abortable },
  );

  return {
    projects: [...(local.data ?? []), ...hosts.flatMap((host) => remote[host] ?? [])],
    isLoading: local.isLoading || listed.isLoading,
    failed: (listed.data ?? []).filter((result) => result.error) as { host: string; error: string }[],
    refresh: () => {
      local.revalidate();
      listed.revalidate();
    },
  };
}
