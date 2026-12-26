import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, delimiter, isAbsolute, join } from "node:path";

export interface Settings {
  projectFolders?: string;
  cliDirectory?: string;
}

export interface Project {
  path: string;
  name: string;
}

export interface Thread {
  threadId: string;
  title: string;
  link: string;
  status: string;
  updatedAt: string;
  runStartedAt?: string | null;
  waitingForInput?: boolean;
  settled?: boolean;
  pinned?: boolean;
  model?: string | null;
}

export type ThreadWithProject = Thread & { project: Project };

function projectKey(folder: string): string {
  return process.platform === "win32" ? folder.toLowerCase() : folder;
}

export function projectsFrom(settings: Settings): Project[] {
  const scratch = join(
    process.env.T3CODE_HOME || join(homedir(), ".t3"),
    "scratch",
  );
  const projects = new Map<string, Project>();
  if (existsSync(scratch))
    projects.set(projectKey(scratch), { path: scratch, name: "Scratch" });

  for (const entry of settings.projectFolders?.split(/\||\r?\n/) ?? []) {
    const trimmed = entry.trim();
    const folder = /^~[\\/]/.test(trimmed)
      ? join(homedir(), trimmed.slice(2))
      : trimmed;
    if (!folder) continue;
    if (!isAbsolute(folder))
      throw new Error(
        `Use an absolute path for the T3 project folder: ${folder}`,
      );
    const key = projectKey(folder);
    if (!projects.has(key))
      projects.set(key, { path: folder, name: basename(folder) || folder });
  }
  return [...projects.values()];
}

export async function discoverProjects(settings: Settings): Promise<Project[]> {
  const projects = new Map<string, Project>();
  for (const project of projectsFrom(settings)) {
    projects.set(projectKey(project.path), project);
  }

  const dbPath = join(
    process.env.T3CODE_HOME || join(homedir(), ".t3"),
    "userdata",
    "statev2.sqlite",
  );
  if (!existsSync(dbPath)) return [...projects.values()];

  try {
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(dbPath, { readOnly: true });
    try {
      const rows = db
        .prepare(
          "SELECT title, workspace_root FROM projection_projects WHERE deleted_at IS NULL AND archived_at IS NULL",
        )
        .all() as Array<{ title?: unknown; workspace_root?: unknown }>;
      for (const row of rows) {
        if (typeof row.workspace_root !== "string" || !row.workspace_root) {
          continue;
        }
        const key = projectKey(row.workspace_root);
        if (projects.has(key) || !existsSync(row.workspace_root)) continue;
        const name =
          typeof row.title === "string" && row.title.trim()
            ? row.title.trim()
            : basename(row.workspace_root) || row.workspace_root;
        projects.set(key, { path: row.workspace_root, name });
      }
    } finally {
      db.close();
    }
  } catch {
    // Fall back to Scratch and configured Project Folders when SQLite is unavailable.
  }

  return [...projects.values()];
}

function runT3(
  settings: Settings,
  project: Project,
  args: string[],
  prompt?: string,
): Promise<unknown> {
  const windows = process.platform === "win32";
  const binPath = [
    settings.cliDirectory,
    join(homedir(), ".t3", "bin"),
    process.env.PATH,
  ]
    .filter(Boolean)
    .join(delimiter);
  const env = { ...process.env };
  if (windows) {
    for (const key of Object.keys(env)) {
      if (key.toLowerCase() === "path") delete env[key];
    }
    env.NoDefaultCurrentDirectoryInExePath = "1";
  }
  env.PATH = binPath;

  // Project paths go through cwd and prompts through stdin. Thread IDs passed
  // to the Windows .cmd launcher are checked in settleThread.
  const executable = windows ? process.env.ComSpec || "cmd.exe" : "t3";
  const launchArgs = windows ? ["/d", "/c", "t3.cmd", ...args] : args;

  return new Promise((resolve, reject) => {
    const child = execFile(
      executable,
      launchArgs,
      {
        cwd: project.path,
        env,
        timeout: 30_000,
        maxBuffer: 16 * 1024 * 1024,
        windowsHide: true,
      },
      (error, stdout, stderr) => {
        if (error) {
          if (error.code === "ENOENT" && !existsSync(project.path)) {
            reject(new Error(`Project folder does not exist: ${project.path}`));
          } else if (
            error.code === "ENOENT" ||
            /not recognized as an internal or external command/i.test(stderr)
          ) {
            reject(
              new Error(
                "T3 CLI was not found. Enable the t3 command in T3 Code or set T3 CLI Directory in preferences.",
              ),
            );
          } else if (error.killed && prompt !== undefined) {
            reject(
              new Error(
                "T3 took too long to respond. Check Search T3 Threads before starting again.",
              ),
            );
          } else {
            reject(
              new Error(
                stderr.trim() ||
                  stdout.trim() ||
                  "T3 did not respond. Check that T3 Code is running.",
              ),
            );
          }
          return;
        }
        try {
          resolve(JSON.parse(stdout));
        } catch {
          const suffix =
            prompt !== undefined
              ? " Check Search T3 Threads before starting again."
              : "";
          reject(new Error(`The T3 CLI did not return valid JSON.${suffix}`));
        }
      },
    );
    child.stdin?.on("error", () => {
      // The process callback reports startup failures, including an early exit.
    });
    child.stdin?.end(prompt, "utf8");
  });
}

export async function listThreads(
  settings: Settings,
  project: Project,
): Promise<Thread[]> {
  const threads = await runT3(settings, project, [
    "thread",
    "list",
    "--project",
    ".",
    "--json",
  ]);
  if (!Array.isArray(threads))
    throw new Error(
      "This version of the T3 CLI returned an unexpected thread list.",
    );
  return threads as Thread[];
}

export async function startThread(
  settings: Settings,
  project: Project,
  prompt: string,
): Promise<Pick<Thread, "threadId" | "link">> {
  const result = (await runT3(
    settings,
    project,
    ["thread", "start", "--json", ".", "-"],
    prompt,
  )) as Partial<Thread> | null;
  if (typeof result?.threadId !== "string") {
    throw new Error(
      "T3 did not return a thread ID. Check Search T3 Threads before starting again.",
    );
  }
  if (typeof result.link === "string" && result.link)
    return { threadId: result.threadId, link: result.link };
  const threads = await listThreads(settings, project).catch(() => []);
  return {
    threadId: result.threadId,
    link:
      threads.find((thread) => thread.threadId === result.threadId)?.link ?? "",
  };
}

export async function settleThread(
  settings: Settings,
  project: Project,
  threadId: string,
): Promise<void> {
  if (!/^[a-z0-9_][a-z0-9_:.-]*$/i.test(threadId)) {
    throw new Error("T3 returned an unsupported thread ID.");
  }
  const safeProject = existsSync(project.path)
    ? project
    : { ...project, path: homedir() };
  await runT3(settings, safeProject, ["thread", "settle", "--json", threadId]);
}

export async function unsettleThread(
  settings: Settings,
  project: Project,
  threadId: string,
): Promise<void> {
  if (!/^[a-z0-9_][a-z0-9_:.-]*$/i.test(threadId)) {
    throw new Error("T3 returned an unsupported thread ID.");
  }
  const safeProject = existsSync(project.path)
    ? project
    : { ...project, path: homedir() };
  await runT3(settings, safeProject, [
    "thread",
    "unsettle",
    "--json",
    threadId,
  ]);
}

function t3HomeDir(): string {
  return process.env.T3CODE_HOME || join(homedir(), ".t3");
}

function loadThreadsFromDatabase(
  settings: Settings,
): ThreadWithProject[] | null {
  const userdataDir = join(t3HomeDir(), "userdata");
  const dbPath = join(userdataDir, "statev2.sqlite");
  if (!existsSync(dbPath)) return null;

  // Dynamic require keeps compatibility if node:sqlite is unavailable.
  let DatabaseSync: typeof import("node:sqlite").DatabaseSync;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    DatabaseSync = require("node:sqlite").DatabaseSync;
  } catch {
    return null;
  }

  let envId = "";
  const envIdPath = join(userdataDir, "environment-id");
  if (existsSync(envIdPath)) {
    envId = readFileSync(envIdPath, "utf8").trim();
  }

  const scratchKey = projectKey(join(t3HomeDir(), "scratch"));
  const configuredKeys = new Set(
    projectsFrom(settings).map((project) => projectKey(project.path)),
  );
  const filterToConfigured =
    Boolean(settings.projectFolders?.trim()) && configuredKeys.size > 0;

  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const rows = db
      .prepare(
        `
        SELECT
          t.thread_id,
          t.title,
          t.updated_at,
          t.payload_json,
          p.title AS project_title,
          p.workspace_root,
          r.status AS run_status,
          r.requested_at AS run_started_at,
          EXISTS (
            SELECT 1 FROM orchestration_v2_projection_runtime_requests req
            WHERE req.thread_id = t.thread_id AND req.resolved_at IS NULL
          ) AS waiting_for_input
        FROM orchestration_v2_projection_threads t
        JOIN projection_projects p ON p.project_id = t.project_id
        LEFT JOIN orchestration_v2_projection_runs r ON r.run_id = (
          SELECT r2.run_id FROM orchestration_v2_projection_runs r2
          WHERE r2.thread_id = t.thread_id
          ORDER BY r2.ordinal DESC
          LIMIT 1
        )
        WHERE t.deleted_at IS NULL
          AND t.archived_at IS NULL
          AND p.deleted_at IS NULL
          AND p.archived_at IS NULL
        ORDER BY t.updated_at DESC
        `,
      )
      .all() as Array<{
      thread_id: string;
      title: string | null;
      updated_at: string;
      payload_json: string;
      project_title: string | null;
      workspace_root: string;
      run_status: string | null;
      run_started_at: string | null;
      waiting_for_input: number;
    }>;

    const result: ThreadWithProject[] = [];
    for (const row of rows) {
      const workspaceKey = projectKey(row.workspace_root);
      if (filterToConfigured && !configuredKeys.has(workspaceKey)) continue;

      let payload: {
        settledOverride?: string | null;
        settledAt?: string | null;
        pinnedAt?: string | null;
        modelSelection?: { model?: string | null } | null;
      } = {};
      try {
        payload = JSON.parse(row.payload_json) as typeof payload;
      } catch {
        // Ignore malformed payload JSON and use column defaults.
      }

      const projectName =
        workspaceKey === scratchKey
          ? "Scratch"
          : row.project_title?.trim() ||
            basename(row.workspace_root) ||
            row.workspace_root;

      const settled =
        payload.settledOverride === "settled" ||
        (Boolean(payload.settledAt) && payload.settledOverride !== "unsettled");

      const link = envId
        ? `https://app.t3.codes/threads/${encodeURIComponent(envId)}/${encodeURIComponent(row.thread_id)}`
        : "";

      result.push({
        threadId: row.thread_id,
        title: row.title ?? "",
        link,
        status: row.run_status ?? "idle",
        updatedAt: row.updated_at,
        runStartedAt: row.run_started_at,
        waitingForInput: Boolean(row.waiting_for_input),
        settled,
        pinned: Boolean(payload.pinnedAt),
        model: payload.modelSelection?.model ?? null,
        project: { path: row.workspace_root, name: projectName },
      });
    }
    return result;
  } finally {
    db.close();
  }
}

export async function loadAllThreads(
  settings: Settings,
): Promise<{ threads: ThreadWithProject[]; errors: string[] }> {
  const fromDb = loadThreadsFromDatabase(settings);
  if (fromDb) return { threads: fromDb, errors: [] };

  const projects = await discoverProjects(settings);
  if (!projects.length) {
    throw new Error("Add a T3 Code project folder in extension preferences.");
  }

  const seen = new Map<string, ThreadWithProject>();
  const errors: string[] = [];
  const results = await Promise.allSettled(
    projects.map(async (project) => {
      const threads = await listThreads(settings, project);
      return threads.map((thread) => ({ ...thread, project }));
    }),
  );
  for (const [index, result] of results.entries()) {
    if (result.status === "fulfilled") {
      for (const row of result.value) seen.set(row.threadId, row);
    } else {
      errors.push(
        `${projects[index].name}: ${String(result.reason).replace(/^Error: /, "")}`,
      );
    }
  }
  const threads = [...seen.values()].sort(
    (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
  );
  return { threads, errors };
}

export function desktopLink(link: string): string | undefined {
  try {
    const url = new URL(link);
    if (
      url.protocol === "t3code:" &&
      url.host === "threads" &&
      /^\/[^/]+\/[^/]+\/?$/.test(url.pathname)
    )
      return url.href;
    if (
      url.origin === "https://app.t3.codes" &&
      /^\/threads\/[^/]+\/[^/]+\/?$/.test(url.pathname)
    ) {
      return `t3code:/${url.pathname}${url.search}`;
    }
  } catch {
    return undefined;
  }
}
