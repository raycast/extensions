export const BASE_URL = "https://automatio.ai";
export const KEYS_URL = `${BASE_URL}/integrations?tab=api-keys`;

const REQUEST_TIMEOUT_MS = 60_000;
const START_ATTEMPTS = 4;
const POLL_INTERVAL_MS = 4_000;
const LONGEST_PAUSE_MS = 30_000;

export type TaskStatus = "running" | "awaiting_input" | "completed" | "failed" | "cancelled";

export type Task = {
  jobId: string;
  status: TaskStatus;
  result?: string | null;
  creditsSpent?: number;
  model?: string | null;
  /** Set when the API keeps the result back, for example because the task read private mail. */
  resultWithheld?: string;
};

export type TaskSummary = {
  jobId: string;
  title?: string | null;
  status: TaskStatus;
  creditsSpent?: number;
  createdAt: string;
};

export type SearchResult = { title: string; url: string; description?: string; date?: string };

export type WebPage = { url: string; title?: string; content: string };

/** A call the API refused, or that got no answer (`status` is then undefined). */
export class AutomatioError extends Error {
  readonly status?: number;
  /** Where the user can fix it, when the API names a page. */
  readonly fixUrl?: string;

  constructor(message: string, status?: number, fixUrl?: string) {
    super(message);
    this.name = "AutomatioError";
    this.status = status;
    this.fixUrl = fixUrl;
  }

  /** True when the same call can work a moment later. */
  get isPassing(): boolean {
    return this.status === undefined || this.status === 429 || this.status >= 500;
  }

  /** True when the API key itself has to change: a wrong key, or one without the permission. */
  get isAboutKey(): boolean {
    return this.status === 401 || this.status === 403;
  }
}

/** True once a task no longer changes by itself. */
export function hasEnded(status: TaskStatus): boolean {
  return status !== "running";
}

/** A full web address from what the user typed, or undefined when it is not one. */
export function toWebAddress(text: string | undefined): string | undefined {
  const typed = text?.trim();
  if (!typed || /\s/.test(typed)) return undefined;
  const address = /^[a-z][a-z\d+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`;
  if (!URL.canParse(address)) return undefined;
  const url = new URL(address);
  const isWeb = url.protocol === "https:" || url.protocol === "http:";
  // An email address, or an address that carries a login, must never leave this computer.
  const hasLogin = url.username !== "" || url.password !== "";
  return isWeb && !hasLogin && url.hostname.includes(".") ? url.href : undefined;
}

type ClientOptions = {
  apiKey: string;
  fetch?: typeof fetch;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
};

type ErrorBody = { error?: unknown; remedy?: { action?: unknown; url?: unknown } };

function toError(status: number, body: ErrorBody | undefined): AutomatioError {
  const unsaid =
    status >= 500
      ? `Automatio could not do this right now (status ${status}). Try again in a minute.`
      : `Automatio answered with status ${status}.`;
  const said = typeof body?.error === "string" ? body.error : unsaid;
  const action = body?.remedy?.action;
  const message = typeof action === "string" ? `${said.replace(/[.!]?$/, ".")} ${action}` : said;
  const url = body?.remedy?.url;
  const isOurs = typeof url === "string" && URL.canParse(url) && new URL(url).origin === BASE_URL;
  return new AutomatioError(message, status, isOurs ? url : undefined);
}

function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener("abort", done);
  });
}

export function createClient({ apiKey, fetch: send = fetch, sleep = pause }: ClientOptions) {
  async function call<T>(path: string, body?: object, signal?: AbortSignal): Promise<T> {
    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    let response: Response;
    let text: string;
    try {
      response = await send(`${BASE_URL}${path}`, {
        method: body ? "POST" : "GET",
        headers: { Authorization: `Bearer ${apiKey.trim()}`, "Content-Type": "application/json" },
        body: body && JSON.stringify(body),
        // The key goes to automatio.ai and to no address it could redirect to.
        redirect: "error",
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      text = await response.text();
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new AutomatioError(
        timeout.aborted
          ? "Automatio took too long to answer. Try again."
          : "Could not reach Automatio. Check your internet connection.",
      );
    }
    let answer: unknown;
    try {
      answer = JSON.parse(text);
    } catch {
      answer = undefined;
    }
    if (!response.ok) throw toError(response.status, answer as ErrorBody | undefined);
    if (!answer || typeof answer !== "object") {
      throw new AutomatioError("Automatio sent an answer that could not be read. Try again.", 502);
    }
    return answer as T;
  }

  async function tool<T>(name: string, params: object, signal?: AbortSignal): Promise<T> {
    const answer = await call<{ success?: boolean; data?: T; error?: string }>(`/api/v1/tools/${name}`, params, signal);
    if (answer.success === false || !answer.data) {
      throw new AutomatioError(answer.error ?? "Automatio returned no data.", 502);
    }
    return answer.data;
  }

  const getTask = (jobId: string, signal?: AbortSignal) =>
    call<Task>(`/api/v1/agent/${encodeURIComponent(jobId)}`, undefined, signal);

  return {
    /**
     * Start a task. Repeating it with the same `requestId` returns the task that was started
     * the first time, so a start that got no answer is tried again without paying twice.
     */
    async startTask(options: { goal: string; requestId: string; continues?: string }): Promise<Task> {
      const body = {
        goal: options.goal,
        idempotencyKey: options.requestId,
        ...(options.continues ? { conversationId: options.continues } : {}),
      };
      for (let attempt = 1; ; attempt++) {
        try {
          return await call<Task>("/api/v1/agent", body);
        } catch (error) {
          const canRepeat = error instanceof AutomatioError && error.isPassing;
          if (!canRepeat || attempt === START_ATTEMPTS) throw error;
          await sleep(2_000 * attempt);
        }
      }
    },

    getTask,

    /**
     * Look at a task every few seconds until it ends or `signal` stops it. A lost connection
     * or a busy server is reported and tried again; a refusal ends the wait with an error.
     */
    async followTask(
      jobId: string,
      options: {
        signal: AbortSignal;
        onTask: (task: Task) => void;
        onProblem?: (problem: AutomatioError) => void;
      },
    ): Promise<void> {
      const { signal, onTask, onProblem } = options;
      let failures = 0;
      while (!signal.aborted) {
        try {
          const task = await getTask(jobId, signal);
          if (signal.aborted) return;
          failures = 0;
          onTask(task);
          if (hasEnded(task.status)) return;
        } catch (error) {
          if (signal.aborted) return;
          if (!(error instanceof AutomatioError) || !error.isPassing) throw error;
          failures++;
          onProblem?.(error);
        }
        await sleep(Math.min(POLL_INTERVAL_MS * 2 ** failures, LONGEST_PAUSE_MS), signal);
      }
    },

    listTasks: (options: { limit: number; cursor?: string }) => {
      const query = new URLSearchParams({ limit: String(options.limit) });
      if (options.cursor) query.set("cursor", options.cursor);
      return call<{ jobs: TaskSummary[]; nextCursor: string | null }>(`/api/v1/agent/jobs?${query}`);
    },

    searchWeb: async (options: { query: string; country?: string; language?: string }, signal?: AbortSignal) => {
      const data = await tool<{ results?: SearchResult[] }>("web_search", options, signal);
      return (data.results ?? []).flatMap(({ title, url: found, description, date }) => {
        const url = toWebAddress(found);
        return url ? [{ title, url, description, date }] : [];
      });
    },

    readPage: (url: string, signal?: AbortSignal) => tool<WebPage>("web_read_url", { url }, signal),
  };
}

export type Client = ReturnType<typeof createClient>;
