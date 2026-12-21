import { promises as fs } from "node:fs";
import { homedir } from "node:os";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Link, LinkingError } from "../link";
import { readWindow } from "./accessibility";

const editors = new Map([
  ["com.microsoft.VSCode", { app: "Visual Studio Code", data: "Code", scheme: "vscode" }],
  [
    "com.microsoft.VSCodeInsiders",
    { app: "Visual Studio Code Insiders", data: "Code - Insiders", scheme: "vscode-insiders" },
  ],
]);

export const vscodeApps = new Set(editors.keys());

type Project = { path: string; workspace: boolean };

function localPath(value: unknown): string | undefined {
  if (typeof value !== "string") return;
  if (isAbsolute(value)) return resolve(value);
  try {
    const url = new URL(value);
    if (url.protocol === "file:" && !url.hostname && !url.search && !url.hash) return resolve(fileURLToPath(url));
  } catch {
    // VS Code can expose an empty or non-file editor URI.
  }
}

async function projects(data: string): Promise<Project[]> {
  const storage = join(homedir(), "Library/Application Support", data, "User/workspaceStorage");
  const entries = await fs.readdir(storage, { withFileTypes: true }).catch(() => []);
  const result = new Map<string, Project>();
  // Read only VS Code's path metadata. The state database and settings can contain unrelated private data.
  for (const entry of entries) {
    if (!entry.isDirectory() || !/^[\da-f]{32}$/i.test(entry.name)) continue;
    try {
      const metadata = JSON.parse(await fs.readFile(join(storage, entry.name, "workspace.json"), "utf8"));
      const workspace = typeof metadata.workspace === "string";
      const path = localPath(workspace ? metadata.workspace : metadata.folder);
      if (path && (!workspace || path.endsWith(".code-workspace"))) result.set(path, { path, workspace });
    } catch {
      // Stale storage entries may no longer have a workspace descriptor.
    }
  }
  return [...result.values()];
}

function contains(folder: string, file: string) {
  const path = relative(folder, file);
  return path !== ".." && !path.startsWith(".." + sep) && !isAbsolute(path);
}

// On macOS the project follows the editor and precedes any location or profile.
function projectLabel(title: string, document?: string) {
  const separator = " — ";
  const clean = title.trim().replace(/^● /, "");
  const editor = document ? basename(document) : clean.split(separator, 1)[0];
  if (!document && clean === editor) return clean;
  const prefix = editor + separator;
  return clean.startsWith(prefix) ? clean.slice(prefix.length) : "";
}

export async function vscodeLinks(bundleId: string, includeActiveFile = false): Promise<Link[]> {
  const editor = editors.get(bundleId);
  if (!editor) throw new LinkingError("This VS Code edition is not supported.");
  const window = await readWindow<{ title: string; document: string }>(
    bundleId,
    'return { title: text(window, "AXTitle"), document: text(window, "AXDocument") };',
  );
  if (!window) throw new LinkingError("Open a local folder or saved workspace in VS Code first.");
  const document = localPath(window.document);
  if (window.document && !document) throw new LinkingError("Open a saved file in a local VS Code project first.");

  const title = projectLabel(window.title, document);
  const matches = (label: string) => title === label || title.startsWith(label + " — ");
  const candidates = (await projects(editor.data)).filter((project) => {
    const name = basename(project.path, project.workspace ? ".code-workspace" : undefined);
    const named = matches(name) || (project.workspace && matches(name + " (Workspace)"));
    return named && (project.workspace || !document || contains(project.path, document));
  });
  const valid = [];
  for (const project of candidates) {
    const stat = await fs.stat(project.path).catch(() => undefined);
    if (project.workspace ? stat?.isFile() : stat?.isDirectory()) valid.push(project);
  }
  if (valid.length !== 1) {
    throw new LinkingError(
      "Could not identify one local VS Code project. Use the default window title and open a saved file in the project.",
    );
  }
  const project = valid[0];
  // Only the format picker offers a second target. The two quick commands always link the project.
  const prefix = editor.scheme + "://file";
  const activeFile: Link | undefined =
    includeActiveFile && document && (await fs.stat(document).catch(() => undefined))?.isFile()
      ? { kind: "item", app: editor.app, title: basename(document), url: prefix + pathToFileURL(document).pathname }
      : undefined;
  const path = pathToFileURL(project.workspace ? project.path : join(project.path, "/")).pathname;
  return [{ kind: "project", app: editor.app, title: basename(project.path), url: prefix + path, activeFile }];
}
