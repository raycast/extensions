import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve, sep } from "node:path";

const STATE_PATH = join(homedir(), "Library", "Application Support", "winc", "state.json");

export async function readRecentProjects(statePath = STATE_PATH): Promise<string[]> {
  let json: string;
  try {
    json = await readFile(statePath, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return [];
    }
    throw error;
  }

  const state: unknown = JSON.parse(json);
  if (!state || typeof state !== "object" || !("recent" in state) || !Array.isArray(state.recent)) {
    throw new Error("The recent project list in Winc’s state.json has an unexpected format.");
  }

  const paths = new Set<string>();
  for (const entry of state.recent) {
    if (typeof entry === "string" && isAbsolute(entry) && !entry.includes("\0")) {
      paths.add(resolve(entry));
    }
  }

  const projects = Array.from(paths);
  // An inaccessible folder should not prevent opening the other projects.
  const checks = await Promise.allSettled(projects.map((path) => stat(path)));
  return projects.filter((_, index) => {
    const result = checks[index];
    return result?.status === "fulfilled" && result.value.isDirectory();
  });
}

export function projectLabel(path: string, alias?: string) {
  const name = basename(path) || path;
  const parent = basename(dirname(path));
  const shortPath = parent ? join(parent, name) : path;
  const homePath = path.startsWith(homedir() + sep) ? "~" + path.slice(homedir().length) : path;
  return {
    title: alias || name,
    subtitle: { value: shortPath, tooltip: path },
    keywords: [name, path, homePath, ...path.split(sep).filter(Boolean)],
  };
}
