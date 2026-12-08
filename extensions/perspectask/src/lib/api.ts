import PerspecTask from "@perspectask/sdk";

export const APP_URL = "https://app.perspectask.com";
export const API_KEYS_URL = `${APP_URL}/account`;

export const taskUrl = (id: string) => `${APP_URL}/kanban?tasks=${encodeURIComponent(id)}`;

export type FetchLike = (input: Request) => Promise<Response>;

export function createClient(apiKey: string, fetchImpl?: FetchLike): PerspecTask {
  return new PerspecTask({ apiKey, ...(fetchImpl ? { fetch: fetchImpl as typeof fetch } : {}) });
}

export class PerspecTaskApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "PerspecTaskApiError";
  }

  get isAuthError() {
    return this.status === 401 || (this.status === 403 && /scope/i.test(this.message));
  }

  get isMissingScope() {
    return this.status === 403 && /scope/i.test(this.message);
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

/** The API answers `{ error: "message" }`; validation failures may add the field names. */
export function toApiError(status: number, body: unknown): PerspecTaskApiError {
  if (isRecord(body)) {
    const { error, message, issues } = body;
    const text =
      (typeof error === "string" && error) ||
      (isRecord(error) && typeof error.message === "string" && error.message) ||
      (typeof message === "string" && message) ||
      "";
    const firstIssue = Array.isArray(issues) ? issues[0] : undefined;
    const field =
      isRecord(firstIssue) && Array.isArray(firstIssue.path) && firstIssue.path.length ? firstIssue.path.join(".") : "";
    if (text) return new PerspecTaskApiError(field ? `${text} (${field})` : text, status);
  }
  if (typeof body === "string" && body.trim()) {
    return new PerspecTaskApiError(body.trim().slice(0, 200), status);
  }
  return new PerspecTaskApiError(`Request failed with status ${status}`, status);
}

interface SdkResult<T> {
  data?: T;
  error?: unknown;
  response?: Response;
}

/** The SDK returns errors instead of throwing; Raycast's data hooks want a rejected promise. */
export async function unwrap<T>(call: Promise<SdkResult<T>>): Promise<T> {
  const { data, error, response } = await call;
  if (!response) {
    throw new PerspecTaskApiError(error instanceof Error ? error.message : "Could not reach PerspecTask", 0);
  }
  if (!response.ok) {
    throw toApiError(response.status, error);
  }
  return data as T;
}
