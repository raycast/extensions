import type { Application } from "@raycast/api";
import { execFile } from "child_process";
import { Dirent, existsSync, lstatSync, readdirSync, readFileSync, statSync } from "fs";
import { homedir } from "os";
import config from "parse-git-config";
import { dirname, join, posix, win32 } from "path";
import { promisify } from "util";
import type { CachedProjectEntry, ProjectEntry } from "./types";

const execFileAsync = promisify(execFile);

export const isWindows = process.platform === "win32";
export const remotePrefix = "vscode-remote://";

export function isRemoteProject(projectPath: string): boolean {
  return projectPath.startsWith(remotePrefix);
}

export function getEditorAppNameShort(vscodeApp?: Pick<Application, "name" | "path">): string {
  const rawName = vscodeApp?.name || (vscodeApp?.path ? (vscodeApp.path.split(/[/\\]/).pop() ?? "") : "");
  return rawName.replace(/^Visual Studio /i, "").replace(/\.(app|exe)$/i, "");
}

export function getDefaultStoragePath(
  vscodeApp?: Pick<Application, "name" | "path">,
  platform: NodeJS.Platform = process.platform,
  home: string = homedir(),
  appData: string | undefined = process.env.APPDATA,
): string {
  const folderName = getEditorAppNameShort(vscodeApp);
  if (platform === "win32") {
    const roaming = appData || win32.join(home, "AppData", "Roaming");
    return win32.join(roaming, folderName, "User", "globalStorage", "alefragnani.project-manager");
  }
  return posix.join(
    home,
    "Library",
    "Application Support",
    folderName,
    "User",
    "globalStorage",
    "alefragnani.project-manager",
  );
}

export function getMacOSCLIPath(
  vscodeApp: Pick<Application, "name" | "path">,
  fileExists: (targetPath: string) => boolean = existsSync,
): string {
  const defaultCli = posix.join(vscodeApp.path, "Contents", "Resources", "app", "bin", "code");
  if (fileExists(defaultCli)) {
    return defaultCli;
  }
  const stem = getEditorAppNameShort(vscodeApp)
    .toLowerCase()
    .replace(/\s*-\s*/g, "-")
    .replace(/\s+/g, "-")
    .replace(/^vscodium/, "codium");
  const altCli = stem ? posix.join(vscodeApp.path, "Contents", "Resources", "app", "bin", stem) : "";
  return altCli && fileExists(altCli) ? altCli : defaultCli;
}

export function resolveWindowsCLIJsPath(
  executablePath: string,
  fsOps: {
    fileExists: (targetPath: string) => boolean;
    readDir: (dirPath: string) => Pick<Dirent, "name" | "isDirectory">[];
    getMtimeMs: (targetPath: string) => number;
  } = {
    fileExists: existsSync,
    readDir: (dirPath) => readdirSync(dirPath, { withFileTypes: true }),
    getMtimeMs: (targetPath) => statSync(targetPath).mtimeMs,
  },
): string | undefined {
  const installDir = win32.dirname(executablePath);
  const directCliJs = win32.join(installDir, "resources", "app", "out", "cli.js");
  if (fsOps.fileExists(directCliJs)) {
    return directCliJs;
  }

  try {
    const versionedCandidates = fsOps
      .readDir(installDir)
      .filter((entry) => entry.isDirectory() && /^[0-9a-f]{10}$/i.test(entry.name))
      .map((entry) => ({
        dirPath: win32.join(installDir, entry.name),
        cliJsPath: win32.join(installDir, entry.name, "resources", "app", "out", "cli.js"),
      }))
      .filter((candidate) => fsOps.fileExists(candidate.cliJsPath));

    if (versionedCandidates.length === 0) {
      return undefined;
    }

    return versionedCandidates.reduce((latest, current) =>
      fsOps.getMtimeMs(current.dirPath) > fsOps.getMtimeMs(latest.dirPath) ? current : latest,
    ).cliJsPath;
  } catch {
    return undefined;
  }
}

export function getEditorCLICommand(
  vscodeApp: Pick<Application, "name" | "path">,
  args: string[],
  platform: NodeJS.Platform = process.platform,
  cliJsResolver: (executablePath: string) => string | undefined = resolveWindowsCLIJsPath,
  fileExists: (targetPath: string) => boolean = existsSync,
): { file: string; args: string[]; env?: NodeJS.ProcessEnv; windowsHide?: boolean } | undefined {
  if (platform === "win32") {
    const cliJsPath = cliJsResolver(vscodeApp.path);
    if (!cliJsPath) {
      return undefined;
    }
    return {
      file: vscodeApp.path,
      args: [cliJsPath, ...args],
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", VSCODE_DEV: "" },
      windowsHide: true,
    };
  }

  return {
    file: getMacOSCLIPath(vscodeApp, fileExists),
    args,
  };
}

export async function runEditorCLI(vscodeApp: Pick<Application, "name" | "path">, args: string[]): Promise<boolean> {
  const command = getEditorCLICommand(vscodeApp, args);
  if (!command) {
    return false;
  }
  await execFileAsync(command.file, command.args, {
    env: command.env,
    windowsHide: command.windowsHide,
  });
  return true;
}

export function expandProjectPath(
  rawPath: string,
  home: string = homedir(),
  platform: NodeJS.Platform = process.platform,
): string {
  if (!rawPath || isRemoteProject(rawPath)) {
    return rawPath;
  }
  const expanded = rawPath.replace(/^\$home(?=[/\\]|$)/, home);
  if (platform === "win32") {
    return win32.normalize(expanded);
  }
  return expanded !== rawPath ? posix.normalize(expanded) : expanded;
}

export function normalizeProjectPathKey(
  rawPath: string,
  home: string = homedir(),
  platform: NodeJS.Platform = process.platform,
): string {
  const expanded = expandProjectPath(rawPath, home, platform);
  if (isRemoteProject(expanded)) {
    return expanded;
  }
  if (platform === "win32") {
    return expanded.replace(/[\\/]+$/, "").toLowerCase();
  }
  return expanded.replace(/\/+$/, "");
}

export function isWindowsTerminalApp(app?: Pick<Application, "path" | "windowsAppId">): boolean {
  if (!app) {
    return false;
  }
  if (app.windowsAppId?.startsWith("Microsoft.WindowsTerminal") === true) {
    return true;
  }
  return win32.basename(app.path).toLowerCase() === "wt.exe";
}

export function getWindowsTerminalExecutable(
  terminalApp: Pick<Application, "path" | "windowsAppId">,
  localAppData: string | undefined = process.env.LOCALAPPDATA,
  home: string = homedir(),
): string {
  if (terminalApp.windowsAppId) {
    const packageFamilyName = terminalApp.windowsAppId.split("!")[0];
    const baseLocalAppData = localAppData || win32.join(home, "AppData", "Local");
    if (packageFamilyName) {
      return win32.join(baseLocalAppData, "Microsoft", "WindowsApps", packageFamilyName, "wt.exe");
    }
    return win32.join(baseLocalAppData, "Microsoft", "WindowsApps", "wt.exe");
  }
  return terminalApp.path;
}

export async function openInWindowsTerminal(
  terminalApp: Pick<Application, "path" | "windowsAppId">,
  folderPath: string,
): Promise<void> {
  const executable = getWindowsTerminalExecutable(terminalApp);
  await execFileAsync(executable, ["-d", folderPath], { windowsHide: true });
}

export function isAppInstalled(
  app?: Pick<Application, "path" | "windowsAppId">,
  platform: NodeJS.Platform = process.platform,
  fileExists: (targetPath: string) => boolean = existsSync,
): boolean {
  if (!app) {
    return false;
  }
  if (platform === "win32" && (app.windowsAppId || /[\\/]Microsoft[\\/]WindowsApps[\\/]/i.test(app.path))) {
    return true;
  }
  return Boolean(app.path) && fileExists(app.path);
}

export function getProjectsLocationPath(
  configuredPath: string | undefined,
  defaultStoragePath: string,
): { path: string; error?: string } {
  if (!configuredPath) {
    return { path: defaultStoragePath };
  }
  if (!existsSync(configuredPath)) {
    return { path: configuredPath, error: `Projects Location path does not exist: ${configuredPath}` };
  }
  const stat = lstatSync(configuredPath);
  if (stat.isDirectory()) {
    return { path: configuredPath };
  }
  if (stat.isFile()) {
    return { path: dirname(configuredPath) };
  }
  return { path: configuredPath, error: `Projects Location path is not a directory: ${configuredPath}` };
}

export function getProjectEntries(
  storagePath: string,
  options: {
    hideProjectsWithoutTag?: boolean;
    hideProjectsNotEnabled?: boolean;
    home?: string;
    platform?: NodeJS.Platform;
  } = {},
): ProjectEntry[] {
  const {
    hideProjectsWithoutTag = false,
    hideProjectsNotEnabled = false,
    home = homedir(),
    platform = process.platform,
  } = options;
  const savedProjectsFile = join(storagePath, "projects.json");
  const cachedProjectsFiles = [
    join(storagePath, "projects_cache_git.json"),
    join(storagePath, "projects_cache_any.json"),
    join(storagePath, "projects_cache_vscode.json"),
  ];

  let projectEntries: ProjectEntry[] = [];
  const seenKeys = new Set<string>();

  if (existsSync(savedProjectsFile)) {
    const savedProjects: ProjectEntry[] = JSON.parse(readFileSync(savedProjectsFile, "utf8"));
    for (const entry of savedProjects) {
      const rootPath = expandProjectPath(entry.rootPath, home, platform);
      seenKeys.add(normalizeProjectPathKey(rootPath, home, platform));
      projectEntries.push({
        ...entry,
        id: entry.id ?? rootPath,
        rootPath,
      });
    }
  }

  for (const cachedFile of cachedProjectsFiles) {
    if (existsSync(cachedFile)) {
      const cachedEntries: CachedProjectEntry[] = JSON.parse(readFileSync(cachedFile, "utf8"));
      for (const { name, fullPath } of cachedEntries) {
        const rootPath = expandProjectPath(fullPath, home, platform);
        const key = normalizeProjectPathKey(rootPath, home, platform);
        if (seenKeys.has(key)) {
          continue;
        }
        seenKeys.add(key);
        projectEntries.push({ id: rootPath, name, rootPath, tags: [], enabled: true });
      }
    }
  }

  if (hideProjectsWithoutTag) {
    projectEntries = projectEntries.filter(({ tags }) => Array.isArray(tags) && tags.length > 0);
  }

  if (hideProjectsNotEnabled) {
    projectEntries = projectEntries.filter((entry) => entry.enabled !== false);
  }

  return projectEntries;
}

export function getProjectTags(projectEntries: ProjectEntry[]): string[] {
  return projectEntries.reduce((tags: string[], project: ProjectEntry) => {
    project.tags?.forEach((tag) => {
      if (!tags.includes(tag)) {
        tags.push(tag);
      }
    });
    return tags.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
  }, []);
}

export function filterProjectsByTag(projects: ProjectEntry[], selectedTag: string): ProjectEntry[] {
  return projects.filter((project) => (selectedTag ? project.tags?.includes(selectedTag) : true));
}

export function getProjectsGroupedByTag(projects: ProjectEntry[]): Map<string, ProjectEntry[]> {
  const groupedProjects = new Map<string, ProjectEntry[]>();
  for (const project of projects) {
    const tags = project.tags?.length > 0 ? project.tags : ["[no tags]"];
    for (const tag of tags) {
      const existing = groupedProjects.get(tag) ?? [];
      groupedProjects.set(tag, [...existing, project]);
    }
  }
  return new Map([...groupedProjects.entries()].sort());
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function filterAndSortProjects(projects: ProjectEntry[], searchText: string): ProjectEntry[] {
  if (!searchText) {
    return projects;
  }
  const searchRgx = new RegExp([...searchText].map(escapeRegex).join(".*"), "i");
  const search = searchText.toLowerCase();

  return projects
    .filter((item) => searchRgx.test(item.name))
    .sort((a, b) => {
      const aName = a.name.toLowerCase();
      const bName = b.name.toLowerCase();
      if (aName === search) {
        return aName === bName ? 0 : -1;
      }
      if (bName === search) {
        return 1;
      }
      return Number(bName.includes(search)) - Number(aName.includes(search));
    });
}

export function isGitRepo(projectPath: string): boolean {
  if (!projectPath || isRemoteProject(projectPath) || !existsSync(projectPath)) {
    return false;
  }
  try {
    const gitConfig = config.sync({ cwd: projectPath, path: ".git/config", expandKeys: true });
    return Boolean(gitConfig?.core);
  } catch {
    return false;
  }
}
