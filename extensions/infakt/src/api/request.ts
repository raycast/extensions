import { setTimeout as sleep } from "node:timers/promises";

import { ApiBaseUrl, ApiHeaders, ApiKeyHeader } from "@/api/helpers";
import type { ApiPaginatedResponse } from "@/types/utils";

type Body = Record<string, unknown>;

/** Query parameters of a list. A key with many values is repeated. */
export type Filters = Record<string, string | string[]>;

type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  /** Sent as JSON, unless it is a `FormData` with files. */
  body?: object;
  /** Whether an answer without JSON is an error. Reading always needs it, most changes answer with an empty body. */
  needsData?: boolean;
  /** Gives the request up. */
  signal?: AbortSignal;
};

// The most inFakt returns at once.
const PAGE_SIZE = 100;

/** Endpoints that take many documents at once explain a refusal next to each of them. */
function entityErrors({ entities }: Body) {
  return Array.isArray(entities) ? entities.flatMap((entity) => entity?.errors ?? []) : [];
}

/** inFakt puts the reason under a different key depending on the endpoint, field errors included. */
function describeError(body: Body) {
  for (const detail of [body.errors, body.invoice_errors, body.error, body.message, entityErrors(body)]) {
    if (typeof detail === "string" && detail) return detail;
    if (Array.isArray(detail) && detail.length > 0) return detail.join(", ");
    if (detail && typeof detail === "object" && Object.keys(detail).length > 0) {
      return Object.entries(detail)
        .map(([field, messages]) => `${field}: ${[messages].flat().join(", ")}`)
        .join("; ");
    }
  }
}

/** Returns undefined for anything but a JSON object, such as an empty body or the HTML page of a gateway. */
function parseBody(text: string): Body | undefined {
  try {
    const body = JSON.parse(text);
    return body && typeof body === "object" && !Array.isArray(body) ? body : undefined;
  } catch {
    return undefined;
  }
}

/** inFakt reported a success, but without the data it should have sent. */
export class UnreadableAnswerError extends Error {
  constructor() {
    super("inFakt sent an empty or unreadable answer. Try again in a moment.");
    this.name = "UnreadableAnswerError";
  }
}

/** inFakt answered, but refused the request. */
export class ResponseError extends Error {
  readonly status: number;
  /** What inFakt said about it, if anything. */
  readonly reason?: string;
  /** The permission the API key lacks, such as `api:costs:read`. */
  readonly missingPermission?: string;

  constructor(status: number, body: Body = {}) {
    const reason = describeError(body);
    const missingPermission = status === 401 ? /api(?::\w+)+/.exec(reason ?? "")?.[0] : undefined;

    super(
      missingPermission
        ? `Your API key needs the permission ${missingPermission}. Create a new key with it in inFakt.`
        : (reason ?? (status < 400 ? "inFakt refused this operation" : `inFakt answered with an error (${status})`)),
    );
    this.name = "ResponseError";
    this.status = status;
    this.reason = reason;
    this.missingPermission = missingPermission;
  }
}

/** Calls the API and rejects when inFakt refuses. `fetch` alone resolves for a 404 or a 422 as well. */
export async function apiRequest<T>(
  path: string,
  { method = "GET", body, needsData = method === "GET", signal }: RequestOptions = {},
): Promise<T> {
  const isForm = body instanceof FormData;
  const response = await fetch(`${ApiBaseUrl}${path}`, {
    method,
    // `fetch` describes a form by itself, together with the boundary between its parts.
    headers: isForm ? ApiKeyHeader : ApiHeaders,
    body: isForm ? body : body && JSON.stringify(body),
    signal,
  });
  const data = parseBody(await response.text());

  if (!response.ok) throw new ResponseError(response.status, data);
  // Some actions report a refusal in the body of a 200.
  if (data?.status === "failure" || data?.success === false) {
    throw new ResponseError(response.status, data);
  }
  if (!data && needsData) throw new UnreadableAnswerError();

  return (data ?? {}) as T;
}

/** Downloads a PDF. inFakt answers with JSON when it cannot make one. */
export async function fetchPdf(path: string) {
  const response = await fetch(`${ApiBaseUrl}${path}`, { headers: ApiHeaders });
  const bytes = Buffer.from(await response.arrayBuffer());

  const isPdf = bytes.subarray(0, 4).toString() === "%PDF";
  if (!response.ok || !isPdf) throw new ResponseError(response.status, parseBody(bytes.toString()));

  return bytes;
}

/**
 * Loads one page of a collection, in the shape Raycast's paginated hooks expect.
 * `timeLimit` in milliseconds is for all the pages together, so its end goes from one page to the next as the cursor.
 */
export function fetchPage<T>(path: string, filters: Filters = {}, timeLimit?: number) {
  return async ({ page, cursor }: { page: number; cursor?: number }) => {
    const deadline = timeLimit && ((page > 0 && cursor) || Date.now() + timeLimit);
    const signal = deadline ? AbortSignal.timeout(Math.max(0, deadline - Date.now())) : undefined;
    const offset = page * PAGE_SIZE;
    const query = new URLSearchParams(
      Object.entries(filters).flatMap(([key, values]) => [values].flat().map((value) => [key, value])),
    );
    query.set("limit", String(PAGE_SIZE));
    query.set("offset", String(offset));
    const { entities, metainfo } = await apiRequest<ApiPaginatedResponse<T[]>>(`${path}?${query}`, {
      signal,
    }).catch((error) => {
      throw signal?.aborted ? new Error("inFakt did not answer in time") : error;
    });
    if (!Array.isArray(entities) || !metainfo) throw new UnreadableAnswerError();

    const hasMore = entities.length > 0 && offset + entities.length < metainfo.total_count;
    return { data: entities, hasMore, ...(deadline ? { cursor: deadline } : {}) };
  };
}

/** inFakt may have carried the request out, but did not confirm it. Repeating it could create a second document. */
export class PendingTaskError extends Error {
  constructor(message = "Check the result in inFakt before trying again") {
    super(message);
    this.name = "PendingTaskError";
  }
}

/** Whether the request never left this computer, so inFakt cannot have carried it out. */
function isOffline(error: unknown) {
  const code = (error as { cause?: NodeJS.ErrnoException } | undefined)?.cause?.code;
  return code === "ENOTFOUND" || code === "ECONNREFUSED";
}

/**
 * Sends a request that must not be repeated blindly. Without a clear answer inFakt may have carried it out,
 * so only a refusal counts as a failure.
 */
export async function changeOnce<T>(
  path: string,
  options: Pick<RequestOptions, "method" | "body">,
  unknownOutcome?: string,
): Promise<T> {
  try {
    return await apiRequest<T>(path, { ...options, needsData: true });
  } catch (error) {
    if (error instanceof ResponseError && error.status < 500) throw error;
    if (isOffline(error)) throw new Error("Could not connect to inFakt");
    throw new PendingTaskError(unknownOutcome);
  }
}

export function postOnce<T>(path: string, body?: object, unknownOutcome?: string) {
  return changeOnce<T>(path, { method: "POST", body }, unknownOutcome);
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
    // Neither does an empty object.
    if (!status || Object.keys(status).length === 0) continue;

    const code = Number(status.processing_code);
    const hasErrors = Object.keys(status.invoice_errors ?? {}).length > 0;
    if (hasErrors || code >= 400) throw new Error(describeError(status) ?? `inFakt rejected the task (${code})`);
    const isInProgress = code < 200 || code === 202;
    if (!isInProgress) return;
  } while (Date.now() < deadline);

  throw new PendingTaskError();
}
