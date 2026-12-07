export interface Settings {
  server?: string;
  token?: string;
  access?: "direct" | "browser" | "service";
  clientId?: string;
  clientSecret?: string;
}

export interface Due {
  date: string;
  time?: string;
  tz?: string;
}
export interface Task {
  id: string;
  title?: string;
  description?: string | null;
  deadline?: string | null;
  project_id?: string | null;
  priority?: number;
  due?: Due | null;
  start?: string | null;
  recurrence?: string | null;
  completed_at?: number | null;
  deleted_at?: number | null;
  skipped?: boolean;
}
export interface Project {
  color?: string;
  id: string;
  name: string;
  archived?: boolean;
  deleted_at?: number | null;
  role?: string;
}
export interface TaskDraft {
  title: string;
  project_id?: string;
  priority: number;
  due?: Due;
  description?: string;
}

export class SetupError extends Error {}

export function serverOrigin(input = ""): string {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new SetupError(
      "Enter your OpenTodo server URL in extension settings.",
    );
  }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(loopback && url.protocol === "http:")) {
    throw new Error("Use an HTTPS server URL. Localhost also accepts HTTP.");
  }
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/"
  ) {
    throw new Error(
      "Enter the server origin without a path, credentials, query, or fragment.",
    );
  }
  return url.origin;
}

export async function connect(
  settings: Settings,
  cachedAccess: (origin: string) => Promise<string>,
  fetcher = fetch,
) {
  const origin = serverOrigin(settings.server);
  const edge: Record<string, string> = {};
  if (settings.access === "service") {
    if (!settings.clientId?.trim() || !settings.clientSecret?.trim()) {
      throw new SetupError(
        "Enter both Cloudflare service token fields in extension settings.",
      );
    }
    edge["CF-Access-Client-Id"] = settings.clientId.trim();
    edge["CF-Access-Client-Secret"] = settings.clientSecret.trim();
  } else if (settings.access === "browser") {
    edge["cf-access-token"] = await cachedAccess(origin);
  }

  async function request(
    path: string,
    method = "GET",
    body?: unknown,
    key?: string,
    bearer = true,
  ): Promise<unknown> {
    const headers: Record<string, string> = {
      Accept: "application/json",
      ...edge,
    };
    if (bearer) {
      if (!settings.token?.trim())
        throw new SetupError(
          "Enter an OpenTodo API token in extension settings.",
        );
      headers.Authorization = "Bearer " + settings.token.trim();
    }
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (key) headers["Idempotency-Key"] = key;
    let response: Response;
    let data: unknown;
    try {
      response = await fetcher(origin + "/api/v1/" + path, {
        method,
        headers,
        body: JSON.stringify(body),
        redirect: "manual",
        credentials: "omit",
        signal: AbortSignal.timeout(10000),
      });
      if (response.headers.get("content-type")?.includes("json"))
        data = await response.json();
    } catch (error) {
      if (error instanceof SyntaxError)
        throw new Error("OpenTodo returned invalid JSON.");
      throw new Error(
        "Cannot reach OpenTodo. Check the server address, TLS certificate, tunnel, or Tailscale connection.",
      );
    }
    if (response.headers.get("cf-mitigated") === "challenge")
      throw new Error(
        "Cloudflare requires a browser challenge on the API. Check the hostname policy.",
      );
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location") ?? "";
      if (/cloudflareaccess\.com|\/cdn-cgi\/access\//i.test(location))
        throw new Error(
          "Cloudflare Access requires sign-in. Open Check Connection or select service-token access.",
        );
      throw new Error(
        "The server redirected the API request. Enter the final HTTPS origin in settings.",
      );
    }
    if (response.status === 524)
      throw new Error("Cloudflare timed out waiting for the OpenTodo server.");
    if (
      [502, 503, 504, 530].includes(response.status) &&
      response.headers.has("cf-ray")
    )
      throw new Error(
        "Cloudflare cannot reach OpenTodo. Check the tunnel and its origin.",
      );
    if (
      data === undefined &&
      response.headers.has("cf-ray") &&
      [200, 401, 403].includes(response.status)
    )
      throw new Error(
        "Cloudflare returned an access page. Check your Access session or service-token policy.",
      );
    if (!response.ok) {
      const code = record(record(data).error).code;
      if (response.status === 401)
        throw new Error(
          "OpenTodo rejected the API token. Check it in extension settings.",
        );
      if (code === "insufficient_scope" || code === "token_restricted")
        throw new Error(
          "The OpenTodo token does not allow this action or workspace.",
        );
      if (code === "encryption_enabled")
        throw new Error("Open this encrypted account in the OpenTodo app.");
      if (response.status === 403)
        throw new Error(
          "Your OpenTodo account lacks permission for this action.",
        );
      if (response.status === 429)
        throw new Error("OpenTodo is rate limiting requests. Try again later.");
      if (response.status === 409)
        throw new Error(
          "OpenTodo reported a conflict. Refresh the task list before retrying.",
        );
      const message = record(record(data).error).message;
      throw new Error(
        typeof message === "string"
          ? message
          : "OpenTodo returned HTTP " + response.status + ".",
      );
    }
    if (!data || typeof data !== "object")
      throw new Error(
        "Expected an OpenTodo JSON response. Check the server URL and access policy.",
      );
    return data;
  }

  async function account() {
    const data = record(await request("me"));
    const user = record(data.user);
    const scope = record(data.auth).scope;
    if (typeof user.id !== "string" || typeof scope !== "string")
      throw new Error("OpenTodo returned an unexpected account response.");
    const excluded = data.agent_excluded_projects;
    return {
      excludedProjects:
        Array.isArray(excluded) &&
        excluded.every((id) => typeof id === "string")
          ? (excluded as string[])
          : undefined,
      name: String(user.name || user.email || "OpenTodo user"),
      scope,
      encrypted: record(data.encryption).enabled !== false,
    };
  }
  async function tasks() {
    const { tasks } = record(await request("tasks"));
    if (!Array.isArray(tasks) || !tasks.every((t) => typeof t?.id === "string"))
      throw new Error("OpenTodo returned an unexpected task list.");
    return tasks as Task[];
  }
  async function projects() {
    const { projects } = record(await request("projects"));
    if (
      !Array.isArray(projects) ||
      !projects.every(
        (p) => typeof p?.id === "string" && typeof p.name === "string",
      )
    )
      throw new Error("OpenTodo returned an unexpected project list.");
    return projects as Project[];
  }
  return {
    origin,
    account,
    tasks,
    projects,
    async health() {
      const data = record(
        await request("health", "GET", undefined, undefined, false),
      );
      if (data.status !== "ok" || typeof data.version !== "string")
        throw new Error(
          "This address did not return an OpenTodo health response.",
        );
      return data.version;
    },
    async create(draft: TaskDraft, key: string) {
      const me = await account();
      if (me.encrypted)
        throw new Error(
          "Use OpenTodo to create tasks in an encrypted account.",
        );
      if (!canWrite(me.scope))
        throw new Error("Creating a task requires a full OpenTodo token.");
      return taskResponse(
        await request(
          draft.due ? "tasks?default_reminder=true" : "tasks",
          "POST",
          draft,
          key,
        ),
      );
    },
    async complete(task: Task) {
      const path = "tasks/" + encodeURIComponent(task.id);
      if (task.recurrence) {
        if (!task.due?.date)
          throw new Error(
            "Open this recurring task in OpenTodo to complete it.",
          );
        // Address the displayed occurrence even if another device already advanced the series.
        await request(
          path +
            "/occurrences/" +
            encodeURIComponent(task.due.date) +
            "/complete",
          "POST",
          {},
        );
      } else {
        await request(path, "PATCH", { completed_at: Date.now() });
      }
    },
  };
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : {};
}

function taskResponse(value: unknown): Task {
  const task = record(value);
  if (typeof task.id !== "string")
    throw new Error(
      "OpenTodo did not confirm the task ID. Retry this form to check the same create request.",
    );
  return task as unknown as Task;
}

export function canWrite(scope: string) {
  return scope === "full" || scope === "admin";
}
export function taskURL(origin: string, id: string) {
  return origin + "/?task=" + encodeURIComponent(id);
}
