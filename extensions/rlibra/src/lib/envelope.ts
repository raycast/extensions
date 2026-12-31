import type { HttpResponse } from "./http";
import { UI } from "./strings";

export interface ApiEnvelope<T> {
  c: number;
  m?: string;
  d?: T;
  t?: number;
  code?: string;
  field?: string;
  required_scope?: string[];
  retry_after?: number;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly field?: string;
  readonly retryViaProxy: boolean;
  readonly requiredScope?: string[];
  readonly retryAfter?: number;

  constructor(
    message: string,
    status: number,
    code?: string,
    field?: string,
    retryViaProxy = false,
    requiredScope?: string[],
    retryAfter?: number,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.field = field;
    this.retryViaProxy = retryViaProxy;
    this.requiredScope = requiredScope;
    this.retryAfter = retryAfter;
  }
}

function isEnvelope<T>(value: unknown): value is ApiEnvelope<T> {
  return (
    typeof value === "object" &&
    value !== null &&
    "c" in value &&
    typeof (value as { c?: unknown }).c === "number"
  );
}

export function parseEnvelope<T>(response: HttpResponse): T {
  let payload: unknown;

  try {
    payload = JSON.parse(response.body);
  } catch {
    if (response.contentType.includes("text/html")) {
      throw new ApiError(
        UI.envelope.htmlPage(response.status),
        response.status,
        undefined,
        undefined,
        true,
      );
    }
    if (!response.body.trim()) {
      throw new ApiError(
        UI.envelope.emptyResponse(response.status),
        response.status,
        undefined,
        undefined,
        true,
      );
    }
    throw new ApiError(
      UI.envelope.unreadableResponse(response.status),
      response.status,
      undefined,
      undefined,
      true,
    );
  }

  if (!isEnvelope<T>(payload)) {
    throw new ApiError(
      UI.envelope.invalidEnvelope,
      response.status,
      undefined,
      undefined,
      true,
    );
  }

  if (response.status < 200 || response.status >= 300 || payload.c !== 0) {
    throw new ApiError(
      payload.m || UI.envelope.requestFailed(response.status),
      payload.c || response.status,
      payload.code,
      payload.field,
      false,
      payload.required_scope,
      payload.retry_after,
    );
  }

  return payload.d as T;
}
