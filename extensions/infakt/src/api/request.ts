import { setTimeout as sleep } from "node:timers/promises";

import { ApiBaseUrl, ApiHeaders } from "@/api/helpers";
import type { ApiPaginatedResponse } from "@/types/utils";

type Body = Record<string, unknown>;

type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: object;
};

// The most inFakt returns at once.
const PAGE_SIZE = 100;

/** inFakt puts the reason under a different key depending on the endpoint, field errors included. */
function describeError(body: Body) {
  for (const detail of [body.errors, body.invoice_errors, body.error, body.message]) {
    if (typeof detail === "string" && detail) return detail;
    if (Array.isArray(detail) && detail.length > 0) return detail.join(", ");
    if (detail && typeof detail === "object" && Object.keys(detail).length > 0) {
      return Object.entries(detail)
        .map(([field, messages]) => `${field}: ${[messages].flat().join(", ")}`)
        .join("; ");
    }
  }
}

function parseBody(text: string): Body {
  try {
    return JSON.parse(text) ?? {};
  } catch {
    // Most actions answer with an empty body, and a gateway error may come as HTML.
    return {};
  }
}

/** inFakt answered, but refused the request. */
export class ResponseError extends Error {
  readonly status: number;

  constructor(status: number, body: Body) {
    super(
      describeError(body) ??
        (status < 400 ? "inFakt refused this operation" : `inFakt answered with an error (${status})`),
    );
    this.name = "ResponseError";
    this.status = status;
  }
}

/** Calls the API and rejects when inFakt refuses. `fetch` alone resolves for a 404 or a 422 as well. */
export async function apiRequest<T>(path: string, { method = "GET", body }: RequestOptions = {}): Promise<T> {
  const response = await fetch(`${ApiBaseUrl}${path}`, {
    method,
    headers: ApiHeaders,
    body: body && JSON.stringify(body),
  });
  const data = parseBody(await response.text());

  if (!response.ok) throw new ResponseError(response.status, data);
  // Some actions report a refusal in the body of a 200.
  if (data.status === "failure" || data.success === false) {
    throw new ResponseError(response.status, data);
  }

  return data as T;
}

/** Downloads a PDF. inFakt answers with JSON when it cannot make one. */
export async function fetchPdf(path: string) {
  const response = await fetch(`${ApiBaseUrl}${path}`, { headers: ApiHeaders });
  const bytes = Buffer.from(await response.arrayBuffer());

  const isPdf = bytes.subarray(0, 4).toString() === "%PDF";
  if (!response.ok || !isPdf) throw new ResponseError(response.status, parseBody(bytes.toString()));

  return bytes;
}

/** Loads one page of a collection, in the shape Raycast's paginated hooks expect. */
export function fetchPage<T>(path: string, filters: Record<string, string> = {}) {
  return async ({ page }: { page: number }) => {
    const offset = page * PAGE_SIZE;
    const query = new URLSearchParams({ ...filters, limit: String(PAGE_SIZE), offset: String(offset) });
    const { entities, metainfo } = await apiRequest<ApiPaginatedResponse<T[]>>(`${path}?${query}`);

    return { data: entities, hasMore: entities.length > 0 && offset + entities.length < metainfo.total_count };
  };
}

/** inFakt may have carried the request out, but did not confirm it. Repeating it could create a second document. */
export class PendingTaskError extends Error {
  constructor(message = "Check the result in inFakt before trying again") {
    super(message);
    this.name = "PendingTaskError";
  }
}

/**
 * Sends a request that must not be repeated blindly. Without a clear answer inFakt may have carried it out,
 * so only a refusal counts as a failure.
 */
export async function postOnce<T>(path: string, body?: object, unknownOutcome?: string): Promise<T> {
  try {
    return await apiRequest<T>(path, { method: "POST", body });
  } catch (error) {
    if (error instanceof ResponseError && error.status < 500) throw error;
    throw new PendingTaskError(unknownOutcome);
  }
}

export type TaskOptions = {
  pollInterval?: number;
  timeout?: number;
};

/** Queues an invoice task and waits until inFakt finishes it. */
export async function runInvoiceTask(
  path: string,
  body: object,
  { pollInterval = 1000, timeout = 60_000 }: TaskOptions = {},
) {
  const deadline = Date.now() + timeout;
  const task = await postOnce<Body>(path, body);
  const reference = task.invoice_task_reference_number;
  if (!reference) throw new PendingTaskError();

  do {
    await sleep(pollInterval);

    // A failed check says nothing about the task itself, so keep asking.
    const status = await apiRequest<Body>(`/async/invoices/status/${reference}.json`).catch(() => null);
    // Neither does an empty answer or an HTML page.
    if (!status || Object.keys(status).length === 0) continue;

    const code = Number(status.processing_code);
    const hasErrors = Object.keys(status.invoice_errors ?? {}).length > 0;
    if (hasErrors || code >= 400) throw new Error(describeError(status) ?? `inFakt rejected the task (${code})`);
    const isInProgress = code < 200 || code === 202;
    if (!isInProgress) return;
  } while (Date.now() < deadline);

  throw new PendingTaskError();
}
