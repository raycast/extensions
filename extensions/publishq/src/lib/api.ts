import { openAsBlob } from "node:fs";
import path from "node:path";
import PublishQ from "@publishq/sdk";
import { mimeTypeForFile } from "./media";

export const APP_URL = "https://publishq.com";
export const API_KEYS_URL = `${APP_URL}/app/api-keys`;
export const ACCOUNTS_URL = `${APP_URL}/app/accounts`;
export const POSTS_URL = `${APP_URL}/app/posts`;
export const MEDIA_URL = `${APP_URL}/app/media`;

export const postUrl = (id: string) => `${POSTS_URL}?post=${encodeURIComponent(id)}`;

export type FetchLike = (input: Request) => Promise<Response>;

export function createClient(apiKey: string, fetchImpl?: FetchLike): PublishQ {
  return new PublishQ({ apiKey, ...(fetchImpl ? { fetch: fetchImpl as typeof fetch } : {}) });
}

export class PublishQApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = "PublishQApiError";
  }

  get isAuthError() {
    return this.status === 401 || this.code === "insufficient_scope";
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

function describeAccountErrors(validationErrors: unknown): string | undefined {
  if (!Array.isArray(validationErrors)) return undefined;
  const lines = validationErrors.filter(isRecord).map((entry) => {
    const name = typeof entry.accountName === "string" ? entry.accountName : String(entry.platform ?? "Account");
    const messages = Array.isArray(entry.errors) ? entry.errors.filter((m) => typeof m === "string") : [];
    return messages.length ? `${name}: ${messages.join(", ")}` : name;
  });
  return lines.length ? lines.join("; ") : undefined;
}

export function toApiError(status: number, body: unknown): PublishQApiError {
  if (isRecord(body) && isRecord(body.error)) {
    const { message, code, title, details } = body.error;
    const detailRecord = isRecord(details) ? details : undefined;
    const errorCode = typeof code === "string" ? code : undefined;
    const text =
      (typeof message === "string" && message) ||
      (typeof title === "string" && title) ||
      `Request failed with status ${status}`;

    const accountErrors = describeAccountErrors(detailRecord?.validationErrors);
    if (accountErrors) {
      return new PublishQApiError(accountErrors, status, errorCode);
    }

    const firstIssue = Array.isArray(detailRecord?.errors) ? detailRecord.errors[0] : undefined;
    const issuePath = isRecord(firstIssue) && typeof firstIssue.path === "string" ? firstIssue.path : "";
    return new PublishQApiError(issuePath ? `${text} (${issuePath})` : text, status, errorCode);
  }
  if (typeof body === "string" && body.trim()) {
    return new PublishQApiError(body.trim().slice(0, 200), status);
  }
  return new PublishQApiError(`Request failed with status ${status}`, status);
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
    throw new PublishQApiError(error instanceof Error ? error.message : "Could not reach PublishQ", 0);
  }
  if (!response.ok) {
    throw toApiError(response.status, error);
  }
  return data as T;
}

/** A file-backed File, so large videos are streamed instead of read into memory. */
export async function fileFromPath(filePath: string): Promise<File> {
  const filename = path.basename(filePath);
  const type = mimeTypeForFile(filePath);
  if (!type) {
    throw new PublishQApiError(`${filename} is not a supported image or video`, 415);
  }
  const blob = await openAsBlob(filePath, { type });
  return new File([blob], filename, { type });
}
