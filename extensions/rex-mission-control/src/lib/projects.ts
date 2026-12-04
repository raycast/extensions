import { getPreferenceValues } from "@raycast/api";
import { showFailureToast, useCachedPromise, useCachedState } from "@raycast/utils";
import { readdirSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { useEffect, useRef, useState } from "react";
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

/**
 * The projects on this Mac, and those on the given hosts as each of the live ones answers. What a
 * host said last time is shown until then, and a host that can't be listed is named in a toast.
 */
export function useProjects(hosts: string[], live: string[]) {
  const local = useCachedPromise(async () => localProjects(), []);
  const [remote, setRemote] = useCachedState<Record<string, Project[]>>("remote-projects", {});
  const [pending, setPending] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const asked = useRef(new Set<string>());
  const reachable = live.join("\n");

  // Each host is asked once, when it first answers, and again on a refresh
  useEffect(() => {
    for (const host of reachable ? reachable.split("\n") : []) {
      if (asked.current.has(host)) continue;
      asked.current.add(host);
      setPending((n) => n + 1);
      hostProjects(host)
        .then(
          (projects) => setRemote((all) => ({ ...all, [host]: projects })),
          (error) => {
            asked.current.delete(host);
            showFailureToast(error, { title: `Couldn't List Projects on ${host}` });
          },
        )
        .finally(() => setPending((n) => n - 1));
    }
  }, [reachable, attempt]);

  return {
    projects: [...(local.data ?? []), ...hosts.flatMap((host) => remote[host] ?? [])],
    isLoading: local.isLoading || pending > 0,
    refresh: () => {
      local.revalidate();
      asked.current.clear();
      setAttempt((n) => n + 1);
    },
  };
}
