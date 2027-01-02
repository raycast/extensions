import { createHash, randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { ALL_WORKSPACES_ID, sortWorkspaces } from "../lib/workspaces";
import { activeBlock, finishStretch, type FocusBlock } from "../lib/focus";
import { sameBlocks } from "../lib/work-blocks";
import {
  apiFeatures,
  requireTimeBlocks,
  requireCurrentApi,
  requireNote,
  requireTaskState,
  requireTimeEntry,
  type ApiDescription,
  type ApiFeatures,
} from "./compatibility";
import {
  OpenTodoApiError,
  OpenTodoErrorBody,
  ServerUpdateRequiredError,
} from "./errors";
import type {
  ActivityEvent,
  Attachment,
  AwayPeriod,
  Comment,
  CommentReaction,
  CustomFieldDef,
  HabitDetailResponse,
  HabitLogInput,
  HabitListResponse,
  HealthResponse,
  Label,
  LabelCreateInput,
  LabelPatchInput,
  MeResponse,
  Note,
  NoteCreateInput,
  NotePatchInput,
  Objective,
  ObjectiveCreateInput,
  ObjectivePatchInput,
  Project,
  ProjectCreateInput,
  ProjectPatchInput,
  QuickAddParseResponse,
  Reminder,
  ReminderCreateInput,
  RoutineProposal,
  RoutineRule,
  RoutineRun,
  SavedPlace,
  SavedView,
  SavedViewCreateInput,
  Section,
  SectionCreateInput,
  SectionPatchInput,
  Task,
  TaskCreateInput,
  TaskState,
  TaskOccurrence,
  TaskPatchInput,
  TimeEntry,
  Workspace,
  WorkspaceFeatures,
} from "./types";

export interface OpenTodoClientConfig {
  serverUrl: string;
  apiToken: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  readFocusBlock?: (scope: string) => FocusBlock | undefined;
}

// Keep credentials and server names out of persistent keys. The full token
// separates connections even when two tokens share the same prefix.
export function connectionScope({
  serverUrl,
  apiToken,
}: OpenTodoClientConfig): string {
  const url = serverUrl.trim().replace(/\/+$/, "");
  return createHash("sha256")
    .update(JSON.stringify([url, apiToken.trim()]))
    .digest("hex");
}

export function normalizeServerUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) {
    throw new OpenTodoApiError({
      status: 0,
      code: "invalid_config",
      message: "OpenTodo Server URL is not configured.",
    });
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new OpenTodoApiError({
      status: 0,
      code: "invalid_config",
      message: "Invalid OpenTodo Server URL.",
    });
  }
  if (
    !/^https?:\/\//i.test(trimmed) ||
    parsed.username ||
    parsed.password ||
    /[\\?#]/.test(trimmed)
  ) {
    throw new OpenTodoApiError({
      status: 0,
      code: "invalid_config",
      message:
        "Use the OpenTodo HTTPS URL without credentials, query or fragment.",
    });
  }
  // URL canonicalizes IP literals before we check the entire hostname.
  const loopback =
    parsed.hostname === "localhost" ||
    parsed.hostname === "[::1]" ||
    /^127(?:\.\d{1,3}){3}$/.test(parsed.hostname);
  if (parsed.protocol !== "https:" && !loopback) {
    throw new OpenTodoApiError({
      status: 0,
      code: "invalid_config",
      message:
        "Use HTTPS for OpenTodo. HTTP is only allowed on loopback addresses.",
    });
  }
  return parsed.href.replace(/\/+$/, "");
}

function parseRetryAfter(header: string | null): number | undefined {
  if (!header) return undefined;
  const num = Number(header);
  if (Number.isFinite(num) && num >= 0) return num;
  const dateMs = Date.parse(header);
  if (!Number.isNaN(dateMs)) {
    return Math.max(0, Math.ceil((dateMs - Date.now()) / 1000));
  }
  return undefined;
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  headers?: Record<string, string>;
  idempotent?: boolean;
  retry?: boolean;
  skipAuth?: boolean;
  signal?: AbortSignal;
}

export class OpenTodoClient {
  readonly baseUrl: string;
  readonly scope: string;
  private readonly apiToken: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly readFocusBlock: OpenTodoClientConfig["readFocusBlock"];
  private serverCheck?: Promise<ApiFeatures>;

  constructor(config: OpenTodoClientConfig) {
    this.baseUrl = normalizeServerUrl(config.serverUrl);
    this.scope = connectionScope(config);
    this.apiToken = config.apiToken.trim();
    this.timeoutMs = config.timeoutMs ?? 15_000;
    this.fetchImpl = config.fetchImpl ?? fetch;
    this.readFocusBlock = config.readFocusBlock;
  }

  get isWorkspaceScopedToken(): boolean {
    return this.apiToken.startsWith("otw_");
  }

  private buildUrl(path: string, query?: RequestOptions["query"]): string {
    const url = new URL(`${this.baseUrl}${path}`);
    if (query) {
      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined && value !== null && value !== "") {
          url.searchParams.set(key, String(value));
        }
      }
    }
    return url.toString();
  }

  async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    // Discovery, retries and backoff all count against the same deadline.
    const signal = options.signal ?? AbortSignal.timeout(this.timeoutMs);
    const method = options.method ?? "GET";
    const url = this.buildUrl(path, options.query);
    const headers: Record<string, string> = {
      Accept: "application/json",
      ...options.headers,
    };

    if (!options.skipAuth) {
      if (!this.apiToken) {
        throw new OpenTodoApiError({
          status: 401,
          code: "unauthorized",
          message: "OpenTodo API Token is not configured.",
        });
      }
      // All the concurrent reads on launch share one check. Retry failures on
      // refresh so an upgraded server can be used without restarting Raycast.
      await this.capabilities();
      headers["Authorization"] = `Bearer ${this.apiToken}`;
    }

    let encodedBody: string | undefined;
    if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
      encodedBody = JSON.stringify(options.body);
    }

    if (
      options.idempotent &&
      (method === "POST" || method === "PUT") &&
      !headers["Idempotency-Key"]
    ) {
      headers["Idempotency-Key"] = `rc-${randomUUID()}`;
    }

    const canRetry = method === "GET" || Boolean(headers["Idempotency-Key"]);
    const maxAttempts = canRetry && options.retry !== false ? 3 : 1;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const response = await this.fetchImpl(url, {
        method,
        headers,
        body: encodedBody,
        // Critical security rule from OpenTodo API docs:
        // Never follow redirects when sending Authorization: Bearer headers.
        redirect: "manual",
        signal,
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location") ?? "another URL";
        throw new OpenTodoApiError({
          status: response.status,
          code: "unexpected_redirect",
          message: `Server redirected to ${location}. Update your OpenTodo Server URL to the final HTTPS origin (redirects are not followed to protect your API token).`,
        });
      }

      if (response.status === 204) {
        return undefined as T;
      }

      const contentType = response.headers.get("content-type") ?? "";
      const rawText = await response.text();
      let parsed: unknown = undefined;
      if (rawText && contentType.includes("application/json")) {
        try {
          parsed = JSON.parse(rawText);
        } catch {
          parsed = undefined;
        }
      }

      if (response.ok) {
        return (parsed !== undefined ? parsed : rawText) as T;
      }

      const errBody = (parsed ?? {}) as OpenTodoErrorBody;
      const retryAfterSeconds = parseRetryAfter(
        response.headers.get("retry-after"),
      );
      const apiError = new OpenTodoApiError({
        status: response.status,
        code: errBody.error?.code ?? `http_${response.status}`,
        message:
          errBody.error?.message ??
          (rawText.slice(0, 240) || `HTTP ${response.status}`),
        field: errBody.error?.field,
        bodyVersion: errBody.error?.body_version,
        retryAfterSeconds,
      });

      if (
        response.status === 405 ||
        (response.status === 404 &&
          (path === "/api/v1/openapi.json" ||
            apiError.message.startsWith("unknown API route:")))
      ) {
        this.serverCheck = undefined;
        throw new ServerUpdateRequiredError();
      }

      if (apiError.isRateLimited() && attempt < maxAttempts) {
        const delayMs =
          retryAfterSeconds !== undefined
            ? Math.min(retryAfterSeconds * 1000, 5_000)
            : Math.min(
                400 * 2 ** (attempt - 1) + Math.floor(Math.random() * 150),
                3_000,
              );
        try {
          await sleep(delayMs, undefined, { signal });
        } catch (error) {
          // Node wraps an expired deadline in AbortError during backoff.
          // Raycast suppresses cancellations, but a timeout needs a retry.
          const reason: unknown = signal.reason;
          if (reason instanceof Error && reason.name === "TimeoutError")
            throw reason;
          throw error;
        }
        continue;
      }

      throw apiError;
    }

    throw new OpenTodoApiError({
      status: 500,
      code: "retry_exhausted",
      message: "Request failed after retries.",
    });
  }

  // ---- Health & Account ----

  async getHealth(): Promise<HealthResponse> {
    return this.request<HealthResponse>("/api/v1/health", { skipAuth: true });
  }

  capabilities() {
    return (this.serverCheck ??= this.checkServer().catch((error) => {
      this.serverCheck = undefined;
      throw error;
    }));
  }

  resetCapabilities() {
    this.serverCheck = undefined;
  }

  async requireFeature(feature: keyof ApiFeatures) {
    if (!(await this.capabilities())[feature]) {
      this.serverCheck = undefined;
      throw new ServerUpdateRequiredError();
    }
  }

  private async checkServer(): Promise<ApiFeatures> {
    const api = await this.request<ApiDescription>("/api/v1/openapi.json", {
      skipAuth: true,
    });
    requireCurrentApi(api);
    return apiFeatures(api);
  }

  async getMe(signal?: AbortSignal): Promise<MeResponse> {
    const me = await this.request<MeResponse>("/api/v1/me", { signal });
    if (typeof me?.encryption?.enabled !== "boolean") {
      throw new ServerUpdateRequiredError();
    }
    return me;
  }

  // ---- Workspaces ----

  async listWorkspaces(signal?: AbortSignal): Promise<Workspace[]> {
    const res = await this.request<{ workspaces: Workspace[] }>(
      "/api/v1/workspaces",
      { signal },
    );
    return sortWorkspaces(res.workspaces ?? []);
  }

  async createWorkspace(input: {
    name: string;
    icon?: string | null;
    color?: string | null;
  }): Promise<Workspace> {
    return this.request<Workspace>("/api/v1/workspaces", {
      method: "POST",
      body: input,
      idempotent: true,
    });
  }

  async updateWorkspace(
    id: string,
    patch: {
      name?: string;
      icon?: string | null;
      color?: string | null;
      features?: WorkspaceFeatures;
    },
  ): Promise<Workspace> {
    return this.request<Workspace>(
      `/api/v1/workspaces/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        body: patch,
      },
    );
  }

  async getWorkspaceActivity(
    workspaceId: string,
    params?: { cursor?: string; limit?: number; kind?: string },
  ): Promise<{ events: ActivityEvent[]; cursor?: string; more?: boolean }> {
    return this.request(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/activity`,
      {
        query: params,
      },
    );
  }

  // ---- Tasks ----

  async listTasks(
    params?: {
      workspace_id?: string;
      project_id?: string;
      include_deleted?: boolean;
      completed_after?: string | number;
      completed_before?: string | number;
      timezone?: string;
    },
    signal?: AbortSignal,
  ) {
    const workspace_id =
      params?.workspace_id === ALL_WORKSPACES_ID
        ? undefined
        : params?.workspace_id;
    const result = await this.request<{
      tasks: Task[];
      task_state?: Record<string, TaskState>;
    }>("/api/v1/tasks", {
      query: { ...params, workspace_id, include_state: true },
      signal,
    });
    const states = result?.task_state;
    if (
      !Array.isArray(result?.tasks) ||
      !states ||
      typeof states !== "object" ||
      Array.isArray(states)
    ) {
      throw new ServerUpdateRequiredError();
    }
    return result.tasks.map((task) => {
      requireTimeBlocks(task.time_blocks);
      return {
        ...task,
        task_state: requireTaskState(states[task.id], workspace_id),
      };
    });
  }

  async getTask(id: string): Promise<Task> {
    const task = await this.request<Task>(
      `/api/v1/tasks/${encodeURIComponent(id)}`,
    );
    if (
      task?.id !== id ||
      (task.title != null && typeof task.title !== "string") ||
      (task.description != null && typeof task.description !== "string")
    ) {
      throw new ServerUpdateRequiredError();
    }
    requireTimeBlocks(task.time_blocks);
    return task;
  }

  // Person links and work blocks can outlive the task list that opened
  // their form. A single-task read does not include effective ownership.
  async openTaskInWorkspace(
    id: string,
    workspaceId: string,
    signal?: AbortSignal,
  ): Promise<Task> {
    if (!workspaceId || workspaceId === ALL_WORKSPACES_ID)
      throw new Error("Refresh to resolve the task workspace.");
    const tasks = await this.listTasks({ workspace_id: workspaceId }, signal);
    const task = tasks.find(
      (t) => t.id === id && !t.completed_at && !t.deleted_at,
    );
    if (!task)
      throw new Error(
        "This task is no longer open in this workspace. Refresh and try again.",
      );
    return task;
  }

  async createTask(
    input: TaskCreateInput,
    opts?: { defaultReminder?: boolean },
  ): Promise<Task> {
    return this.request<Task>("/api/v1/tasks", {
      method: "POST",
      body: input,
      query: opts?.defaultReminder ? { default_reminder: true } : undefined,
      idempotent: true,
    });
  }

  async updateTask(
    id: string,
    patch: TaskPatchInput,
    opts?: { defaultReminder?: boolean; ifMatch?: string },
  ): Promise<Task> {
    if (patch.time_blocks !== undefined) {
      await this.requireFeature("blocks");
      requireTimeBlocks(patch.time_blocks);
    }
    const saved = await this.request<Task>(
      `/api/v1/tasks/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        // OpenTodo stores these separately. A time must not reappear when a
        // previously cleared start date is set again.
        body:
          patch.start === null || patch.start === "someday"
            ? { ...patch, start_time: null }
            : patch,
        query: opts?.defaultReminder ? { default_reminder: true } : undefined,
        headers: opts?.ifMatch
          ? { "If-Match": `"${opts.ifMatch}"` }
          : undefined,
      },
    );
    if (saved?.id !== id) throw new ServerUpdateRequiredError();
    requireTimeBlocks(saved.time_blocks);
    if (patch.time_blocks !== undefined) {
      if (
        !Array.isArray(saved.time_blocks) ||
        !sameBlocks(saved.time_blocks, patch.time_blocks) ||
        (patch.start !== undefined && (saved.start ?? null) !== patch.start) ||
        (patch.start_time !== undefined &&
          (saved.start_time ?? null) !== patch.start_time) ||
        (patch.due !== undefined &&
          (saved.due?.date !== patch.due?.date ||
            saved.due?.time !== patch.due?.time ||
            !!saved.due?.tz)) ||
        (patch.estimate_minutes !== undefined &&
          saved.estimate_minutes !== patch.estimate_minutes)
      )
        throw new ServerUpdateRequiredError();
    }
    return saved;
  }

  async deleteTask(id: string): Promise<void> {
    await this.request<void>(`/api/v1/tasks/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  }

  async purgeTask(id: string): Promise<void> {
    await this.request<void>(`/api/v1/tasks/${encodeURIComponent(id)}/purge`, {
      method: "DELETE",
    });
  }

  async appendTaskNote(
    id: string,
    text: string,
  ): Promise<{ append_id: string; body_version?: string }> {
    return this.request(`/api/v1/tasks/${encodeURIComponent(id)}/note/append`, {
      method: "POST",
      body: { text },
      idempotent: true,
    });
  }

  async getTaskOccurrences(
    id: string,
    from: string,
    to: string,
  ): Promise<TaskOccurrence[]> {
    const res = await this.request<{ occurrences?: TaskOccurrence[] }>(
      `/api/v1/tasks/${encodeURIComponent(id)}/occurrences`,
      { query: { from, to } },
    );
    return res.occurrences ?? [];
  }

  async completeTaskOccurrence(
    id: string,
    date: string,
    completedAt?: number,
  ): Promise<Task> {
    return this.request<Task>(
      `/api/v1/tasks/${encodeURIComponent(id)}/occurrences/${encodeURIComponent(date)}/complete`,
      {
        method: "POST",
        body: completedAt !== undefined ? { completed_at: completedAt } : {},
      },
    );
  }

  async skipTaskOccurrence(id: string, date: string): Promise<Task> {
    return this.request<Task>(
      `/api/v1/tasks/${encodeURIComponent(id)}/occurrences/${encodeURIComponent(date)}/skip`,
      {
        method: "POST",
        body: {},
      },
    );
  }

  async getTaskActivity(id: string, limit = 50): Promise<ActivityEvent[]> {
    const res = await this.request<{ events?: ActivityEvent[] }>(
      `/api/v1/tasks/${encodeURIComponent(id)}/activity`,
      {
        query: { limit },
      },
    );
    return res.events ?? [];
  }

  // ---- Quick Add NLP ----

  async parseQuickAdd(input: {
    line: string;
    url?: string;
    today?: string;
    now?: string;
    day_parts?: boolean;
  }): Promise<QuickAddParseResponse> {
    return this.request<QuickAddParseResponse>("/api/v1/quick-add/parse", {
      method: "POST",
      body: input,
    });
  }

  // ---- Projects ----

  async listProjects(
    params?: {
      include_deleted?: boolean;
    },
    signal?: AbortSignal,
  ): Promise<Project[]> {
    const res = await this.request<{ projects: Project[] }>(
      "/api/v1/projects",
      {
        query: params,
        signal,
      },
    );
    return res.projects ?? [];
  }

  async createProject(input: ProjectCreateInput): Promise<Project> {
    return this.request<Project>("/api/v1/projects", {
      method: "POST",
      body: input,
      idempotent: true,
    });
  }

  async updateProject(
    id: string,
    patch: ProjectPatchInput,
    opts?: { ifMatch?: string },
  ): Promise<Project> {
    return this.request<Project>(`/api/v1/projects/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: patch,
      headers: opts?.ifMatch ? { "If-Match": `"${opts.ifMatch}"` } : undefined,
    });
  }

  async deleteProject(id: string): Promise<void> {
    await this.request<void>(`/api/v1/projects/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  }

  // ---- Sections ----

  async listSections(params?: {
    project_id?: string;
    include_deleted?: boolean;
  }): Promise<Section[]> {
    const res = await this.request<{ sections: Section[] }>(
      "/api/v1/sections",
      {
        query: params,
      },
    );
    return res.sections ?? [];
  }

  async createSection(input: SectionCreateInput): Promise<Section> {
    return this.request<Section>("/api/v1/sections", {
      method: "POST",
      body: input,
      idempotent: true,
    });
  }

  async updateSection(id: string, patch: SectionPatchInput): Promise<Section> {
    return this.request<Section>(`/api/v1/sections/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: patch,
    });
  }

  async deleteSection(id: string): Promise<void> {
    await this.request<void>(`/api/v1/sections/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  }

  // ---- Labels ----

  async listLabels(params?: { include_deleted?: boolean }): Promise<Label[]> {
    const res = await this.request<{ labels: Label[] }>("/api/v1/labels", {
      query: params,
    });
    return res.labels ?? [];
  }

  async createLabel(input: LabelCreateInput): Promise<Label> {
    return this.request<Label>("/api/v1/labels", {
      method: "POST",
      body: input,
      idempotent: true,
    });
  }

  async updateLabel(id: string, patch: LabelPatchInput): Promise<Label> {
    return this.request<Label>(`/api/v1/labels/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: patch,
    });
  }

  async deleteLabel(id: string): Promise<void> {
    await this.request<void>(`/api/v1/labels/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  }

  // ---- Custom Fields ----

  async listFields(params?: {
    project_id?: string;
  }): Promise<CustomFieldDef[]> {
    const res = await this.request<{ fields: CustomFieldDef[] }>(
      "/api/v1/fields",
      {
        query: params,
      },
    );
    return res.fields ?? [];
  }

  // ---- Saved Views ----

  async listViews(params?: {
    include_deleted?: boolean;
  }): Promise<SavedView[]> {
    const res = await this.request<{ views: SavedView[] }>("/api/v1/views", {
      query: params,
    });
    return res.views ?? [];
  }

  async listViewTasks(id: string) {
    return this.taskResults(`/api/v1/views/${encodeURIComponent(id)}/tasks`);
  }

  async queryTasks(query: string, workspaceId: string) {
    if (!workspaceId) throw new Error("Select a workspace first.");
    // Free-form filters can contain private text. Encrypted accounts cannot
    // evaluate these on the server, so don't send the query in the first place.
    if ((await this.getMe()).encryption?.enabled !== false) {
      throw new Error("Live filters are unavailable on encrypted accounts.");
    }
    return this.taskResults("/api/v1/tasks/query", {
      query,
      workspace_id: workspaceId === ALL_WORKSPACES_ID ? undefined : workspaceId,
    });
  }

  private async taskResults(
    path: string,
    body?: { query: string; workspace_id?: string },
  ) {
    const result = await this.request<{
      tasks: Task[];
      warnings?: string[] | null;
    }>(path, body ? { method: "POST", body } : {});
    const warnings = result?.warnings ?? [];
    if (
      !Array.isArray(result?.tasks) ||
      !Array.isArray(warnings) ||
      warnings.some((warning) => typeof warning !== "string")
    ) {
      throw new ServerUpdateRequiredError();
    }
    result.tasks.forEach((task) => requireTimeBlocks(task.time_blocks));
    return { tasks: result.tasks, warnings };
  }

  async createView(input: SavedViewCreateInput): Promise<SavedView> {
    return this.request<SavedView>("/api/v1/views", {
      method: "POST",
      body: input,
      idempotent: true,
    });
  }

  async deleteView(id: string): Promise<void> {
    await this.request<void>(`/api/v1/views/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  }

  // ---- Notes ----

  async listNotes(params?: {
    project_id?: string;
    include_deleted?: boolean;
  }): Promise<Note[]> {
    const res = await this.request<{ notes: Note[] }>("/api/v1/notes", {
      query: params,
    });
    if (!Array.isArray(res?.notes)) throw new ServerUpdateRequiredError();
    res.notes.forEach(requireNote);
    if (
      (await this.capabilities()).pins &&
      res.notes.some((n) => typeof n.pinned !== "boolean")
    )
      throw new ServerUpdateRequiredError();
    return res.notes;
  }

  async getNote(id: string): Promise<Note> {
    const note = await this.request<Note>(
      `/api/v1/notes/${encodeURIComponent(id)}`,
    );
    if (
      note?.id !== id ||
      ((await this.capabilities()).pins && typeof note.pinned !== "boolean")
    )
      throw new ServerUpdateRequiredError();
    return requireNote(note);
  }

  async setNotePinned(id: string, pinned: boolean): Promise<Note> {
    await this.requireFeature("pins");
    const note = await this.request<Note>(
      `/api/v1/notes/${encodeURIComponent(id)}/pin`,
      {
        method: pinned ? "PUT" : "DELETE",
      },
    );
    if (note?.id !== id || note.pinned !== pinned)
      throw new ServerUpdateRequiredError();
    return requireNote(note);
  }

  // Only OpenTodo can create or restore the canonical note for a day.
  // Never send capture text until its workspace has been checked.
  async getOrCreateDailyNote(day: string): Promise<Note> {
    const note = await this.request<Note>(
      `/api/v1/daily-notes/${encodeURIComponent(day)}`,
      {
        method: "PUT",
        idempotent: true,
      },
    );
    if (note?.day !== day || note.deleted_at)
      throw new ServerUpdateRequiredError();
    return requireNote(note);
  }

  async createNote(input: NoteCreateInput): Promise<Note> {
    const note = await this.request<Note>("/api/v1/notes", {
      method: "POST",
      body: input,
      idempotent: true,
    });
    return requireNote(note);
  }

  async updateNote(
    id: string,
    patch: NotePatchInput,
    opts?: { ifMatch?: string },
  ): Promise<Note> {
    return this.request<Note>(`/api/v1/notes/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: patch,
      headers: opts?.ifMatch ? { "If-Match": `"${opts.ifMatch}"` } : undefined,
    });
  }

  async deleteNote(id: string): Promise<void> {
    await this.request<void>(`/api/v1/notes/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  }

  async purgeNote(id: string): Promise<void> {
    await this.request<void>(`/api/v1/notes/${encodeURIComponent(id)}/purge`, {
      method: "DELETE",
    });
  }

  async appendNote(
    id: string,
    text: string,
  ): Promise<{ append_id: string; body_version?: string }> {
    // The append endpoint deduplicates retries by the id in the JSON body.
    const appendId = randomUUID();
    const result = await this.request<{
      append_id: string;
      body_version?: string;
    }>(`/api/v1/notes/${encodeURIComponent(id)}/append`, {
      method: "POST",
      body: { id: appendId, text },
      idempotent: true,
    });
    if (result?.append_id !== appendId) throw new ServerUpdateRequiredError();
    return result;
  }

  async convertNoteToTask(id: string): Promise<Task> {
    return this.request<Task>(
      `/api/v1/notes/${encodeURIComponent(id)}/to-task`,
      {
        method: "POST",
        body: {},
      },
    );
  }

  // ---- Habits ----

  async listHabits(params?: {
    graduated?: boolean;
    timezone?: string;
  }): Promise<HabitListResponse> {
    const res = await this.request<HabitListResponse>("/api/v1/habits", {
      query: params,
    });
    if (!res?.today || !Array.isArray(res.habits)) {
      throw new ServerUpdateRequiredError();
    }
    return res;
  }

  async getHabit(
    id: string,
    params?: { from?: string; to?: string; timezone?: string },
  ): Promise<HabitDetailResponse> {
    return this.request<HabitDetailResponse>(
      `/api/v1/habits/${encodeURIComponent(id)}`,
      {
        query: params,
      },
    );
  }

  async logHabit(
    id: string,
    input: HabitLogInput,
  ): Promise<HabitDetailResponse> {
    return this.request<HabitDetailResponse>(
      `/api/v1/habits/${encodeURIComponent(id)}/log`,
      {
        method: "POST",
        body: input,
      },
    );
  }

  // ---- Time Entries & Focus ----

  async listTimeEntries(params: {
    from: string;
    to: string;
    tz: string;
    limit?: number;
  }): Promise<{ entries: TimeEntry[] }> {
    const entries: TimeEntry[] = [];
    const seen = new Set<string>();
    const signal = AbortSignal.timeout(this.timeoutMs);
    let cursor: string | undefined;
    do {
      // The API documents cursor pagination but does not publish these
      // query parameters in OpenAPI. Check each response before using it.
      const page: { entries: TimeEntry[]; nextCursor?: string } =
        await this.request("/api/v1/time-entries", {
          query: { ...params, cursor },
          signal,
        });
      if (!Array.isArray(page?.entries)) throw new ServerUpdateRequiredError();
      for (const entry of page.entries) entries.push(requireTimeEntry(entry));
      cursor = page.nextCursor;
      if (cursor != null && typeof cursor !== "string")
        throw new ServerUpdateRequiredError();
      if (cursor) {
        if (seen.has(cursor))
          throw new Error(
            "OpenTodo repeated a time entry cursor. Refresh to try again.",
          );
        seen.add(cursor);
      }
    } while (cursor);
    return { entries };
  }

  async getTaskTimeEntries(taskId: string): Promise<TimeEntry[]> {
    const res = await this.request<{ entries: TimeEntry[] }>(
      `/api/v1/tasks/${encodeURIComponent(taskId)}/time-entries`,
    );
    return res.entries ?? [];
  }

  focusForEntry(entry: TimeEntry) {
    return activeBlock(this.readFocusBlock?.(this.scope), entry);
  }

  async getRunningTimeEntry({
    beforeStart = false,
    signal,
  }: { beforeStart?: boolean; signal?: AbortSignal } = {}) {
    const result = await this.request<{
      entry: TimeEntry | null;
      serverTime: number;
    }>("/api/v1/time-entries/running", { signal });
    if (
      !Number.isFinite(result?.serverTime) ||
      (result.entry !== null && requireTimeEntry(result.entry).endedAt !== null)
    ) {
      throw new ServerUpdateRequiredError();
    }
    // Starting another entry implicitly closes the old one at the server's
    // current time. Only an explicit stop can cap a Raycast countdown.
    if (
      beforeStart &&
      result.entry &&
      this.focusForEntry(result.entry)?.durationMs
    )
      throw new Error(
        "Finish Focus or use Stop / Start Timer before switching timers.",
      );
    return result;
  }

  async startTimer(
    taskId: string,
    note?: string,
    signal?: AbortSignal,
  ): Promise<TimeEntry> {
    const entry = await this.request<TimeEntry>("/api/v1/time-entries", {
      method: "POST",
      signal,
      body: { taskId, ...(note ? { note } : {}) },
      idempotent: true,
      // Another timer could start during backoff. A retry must go through
      // the running-entry check and confirmation again.
      retry: false,
    });
    if (requireTimeEntry(entry).taskId !== taskId || entry.endedAt !== null) {
      throw new ServerUpdateRequiredError();
    }
    return entry;
  }

  async logTimeEntry(input: {
    taskId: string;
    startedAt: number;
    endedAt: number;
    note?: string;
  }): Promise<TimeEntry> {
    const entry = await this.request<TimeEntry>("/api/v1/time-entries", {
      method: "POST",
      body: input,
      idempotent: true,
    });
    if (
      requireTimeEntry(entry).taskId !== input.taskId ||
      entry.endedAt === null
    ) {
      throw new ServerUpdateRequiredError();
    }
    return entry;
  }

  async stopTimer(expected: TimeEntry | "current"): Promise<TimeEntry> {
    const { entry, serverTime } = await this.getRunningTimeEntry();
    if (!entry) throw new Error("No OpenTodo timer is running.");
    if (
      expected !== "current" &&
      (entry.id !== expected.id ||
        entry.taskId !== expected.taskId ||
        entry.startedAt !== expected.startedAt)
    ) {
      throw new Error("The running timer changed. Refresh and try again.");
    }
    // Even if another device switches tasks after the check, this PATCH
    // can never stop the replacement timer. Stops outside the Focus views
    // must respect the same countdown, including pauses and extensions.
    const block = this.focusForEntry(entry);
    return this.updateTimeEntry(entry.id, {
      endedAt: block
        ? finishStretch(block, entry, serverTime).endedAt
        : Math.max(entry.startedAt, serverTime),
    });
  }

  async updateTimeEntry(
    id: string,
    patch: { startedAt?: number; endedAt?: number; note?: string },
    signal?: AbortSignal,
  ): Promise<TimeEntry> {
    const entry = await this.request<TimeEntry>(
      `/api/v1/time-entries/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        signal,
        body: patch,
      },
    );
    if (
      requireTimeEntry(entry).id !== id ||
      (patch.endedAt !== undefined && entry.endedAt !== patch.endedAt)
    ) {
      throw new ServerUpdateRequiredError();
    }
    return entry;
  }

  async deleteTimeEntry(id: string): Promise<void> {
    await this.request<void>(`/api/v1/time-entries/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  }

  // ---- Comments & Attachments ----

  async listComments(taskId: string): Promise<Comment[]> {
    const res = await this.request<{ comments: Comment[] }>(
      `/api/v1/tasks/${encodeURIComponent(taskId)}/comments`,
    );
    return res.comments ?? [];
  }

  async createComment(
    taskId: string,
    body: string,
    parentId?: string | null,
  ): Promise<Comment> {
    return this.request<Comment>(
      `/api/v1/tasks/${encodeURIComponent(taskId)}/comments`,
      {
        method: "POST",
        body: { body, ...(parentId ? { parent_id: parentId } : {}) },
        idempotent: true,
      },
    );
  }

  async deleteComment(commentId: string): Promise<void> {
    await this.request<void>(
      `/api/v1/comments/${encodeURIComponent(commentId)}`,
      {
        method: "DELETE",
      },
    );
  }

  async setCommentReactions(
    commentId: string,
    reactions: CommentReaction[],
  ): Promise<Comment> {
    return this.request<Comment>(
      `/api/v1/comments/${encodeURIComponent(commentId)}/reactions`,
      {
        method: "PUT",
        body: { reactions },
      },
    );
  }

  async listTaskAttachments(taskId: string): Promise<Attachment[]> {
    const res = await this.request<{ attachments: Attachment[] }>(
      `/api/v1/tasks/${encodeURIComponent(taskId)}/attachments`,
    );
    return res.attachments ?? [];
  }

  async attachTaskLink(
    taskId: string,
    url: string,
    name?: string,
  ): Promise<Attachment> {
    return this.request<Attachment>(
      `/api/v1/tasks/${encodeURIComponent(taskId)}/attachments`,
      {
        method: "POST",
        body: { url, ...(name ? { name } : {}) },
        idempotent: true,
      },
    );
  }

  // ---- Reminders ----

  async listReminders(): Promise<Reminder[]> {
    const res = await this.request<{ reminders: Reminder[] }>(
      "/api/v1/reminders",
    );
    return res.reminders ?? [];
  }

  async createReminder(input: ReminderCreateInput): Promise<Reminder> {
    return this.request<Reminder>("/api/v1/reminders", {
      method: "POST",
      body: input,
      idempotent: true,
    });
  }

  async deleteReminder(id: string): Promise<void> {
    await this.request<void>(`/api/v1/reminders/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  }

  // ---- Objectives ----

  async listObjectives(params?: {
    period?: string;
    open?: boolean;
  }): Promise<Objective[]> {
    const res = await this.request<{ objectives: Objective[] }>(
      "/api/v1/objectives",
      {
        query: params,
      },
    );
    return res.objectives ?? [];
  }

  async createObjective(input: ObjectiveCreateInput): Promise<Objective> {
    return this.request<Objective>("/api/v1/objectives", {
      method: "POST",
      body: input,
      idempotent: true,
    });
  }

  async updateObjective(
    id: string,
    patch: ObjectivePatchInput,
  ): Promise<Objective> {
    return this.request<Objective>(
      `/api/v1/objectives/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        body: patch,
      },
    );
  }

  async deleteObjective(id: string): Promise<void> {
    await this.request<void>(`/api/v1/objectives/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  }

  // ---- Routines & Automations ----

  async listRules(): Promise<RoutineRule[]> {
    const res = await this.request<{ rules: RoutineRule[] }>("/api/v1/rules");
    return res.rules ?? [];
  }

  async runRule(
    id: string,
    opts?: {
      task_id?: string;
      note_id?: string;
      test?: boolean;
      call_ai?: boolean;
    },
  ): Promise<RoutineRun> {
    return this.request<RoutineRun>(
      `/api/v1/rules/${encodeURIComponent(id)}/run`,
      {
        method: "POST",
        body: {
          run_id: `rc-${randomUUID()}`,
          device: "raycast",
          ...opts,
        },
      },
    );
  }

  async testRule(
    id: string,
    opts?: { task_id?: string; note_id?: string },
  ): Promise<unknown> {
    return this.request(`/api/v1/rules/${encodeURIComponent(id)}/test`, {
      method: "POST",
      body: opts ?? {},
    });
  }

  async listRuleRuns(ruleId: string, limit = 20): Promise<RoutineRun[]> {
    const res = await this.request<{ runs: RoutineRun[] }>(
      `/api/v1/rules/${encodeURIComponent(ruleId)}/runs`,
      {
        query: { limit },
      },
    );
    return res.runs ?? [];
  }

  async listAllRuleRuns(limit = 30): Promise<RoutineRun[]> {
    const res = await this.request<{ runs: RoutineRun[] }>(
      "/api/v1/me/rules/runs",
      {
        query: { limit },
      },
    );
    return res.runs ?? [];
  }

  async undoRuleRun(ruleId: string, runId: string): Promise<unknown> {
    return this.request(
      `/api/v1/rules/${encodeURIComponent(ruleId)}/runs/${encodeURIComponent(runId)}/undo`,
      {
        method: "POST",
        body: {},
      },
    );
  }

  async listProposals(): Promise<RoutineProposal[]> {
    const res = await this.request<{ proposals: RoutineProposal[] }>(
      "/api/v1/me/rules/proposals",
    );
    return res.proposals ?? [];
  }

  async applyProposal(proposalId: string): Promise<unknown> {
    return this.request(
      `/api/v1/me/rules/proposals/${encodeURIComponent(proposalId)}/apply`,
      {
        method: "POST",
        body: {},
      },
    );
  }

  async dismissProposal(proposalId: string): Promise<void> {
    await this.request<void>(
      `/api/v1/me/rules/proposals/${encodeURIComponent(proposalId)}`,
      {
        method: "DELETE",
      },
    );
  }

  // ---- Away, Activity, Trash, Places ----

  async setAway(
    away: AwayPeriod,
  ): Promise<{ away: AwayPeriod; skipped?: number }> {
    return this.request("/api/v1/away", {
      method: "POST",
      body: away,
    });
  }

  async clearAway(): Promise<void> {
    await this.request<void>("/api/v1/away", {
      method: "DELETE",
    });
  }

  async listActivity(params?: {
    cursor?: string;
    limit?: number;
    project?: string;
    kind?: string;
  }): Promise<{
    events: ActivityEvent[];
    cursor?: string;
    more?: boolean;
  }> {
    return this.request("/api/v1/activity", {
      query: params,
    });
  }

  async purgeTrash(): Promise<void> {
    await this.request<void>("/api/v1/trash/purge", {
      method: "POST",
      body: {},
    });
  }

  async listPlaces(): Promise<SavedPlace[]> {
    const res = await this.request<{ places: SavedPlace[] }>("/api/v1/places");
    return res.places ?? [];
  }
}
