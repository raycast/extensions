import type { Backend } from "./backend";

/** Statuses caused by one file, which do not predict the result of the next one. */
const FILE_STATUSES = [400, 413, 422, 500];

/** A failed request, with a message that can be shown to the user as is. */
export class RequestError extends Error {
  override name = "RequestError";

  constructor(
    message: string,
    readonly options: { status?: number; needsPreferences?: boolean; cancelled?: boolean; fileSpecific?: boolean } = {},
  ) {
    super(message);
  }

  /** True when other files of the same run can still succeed. */
  get isFileSpecific(): boolean {
    return this.options.fileSpecific ?? FILE_STATUSES.includes(this.options.status ?? 0);
  }
}

const PASSWORD_PATHS = ["security/add-password", "security/remove-password"];
const MAX_DETAIL_LENGTH = 300;

export function httpError(status: number, body: string, backend: Backend, path: string): RequestError {
  const detail = extractDetail(body);
  const withDetail = (message: string) => (detail ? `${message} ${detail}` : message);

  switch (status) {
    case 400:
      return new RequestError(withDetail("The server rejected the request."), { status });
    case 401:
      return new RequestError(unauthorizedMessage(backend), { status, needsPreferences: true });
    case 402:
      return new RequestError("Your Stirling plan has no credits left or reached its spending limit.", { status });
    case 403:
      // Stirling also answers 403 for one signed or owner-protected file.
      if (PASSWORD_PATHS.includes(path)) {
        return new RequestError(
          withDetail("The server refused to change this file. It may be signed or need its permissions password."),
          { status, fileSpecific: true },
        );
      }
      return new RequestError(
        withDetail("The server refused this tool: it may be disabled, or the API key may not allow it."),
        {
          status,
          needsPreferences: true,
        },
      );
    case 404:
      return new RequestError("The server does not have this tool. Check the server URL and its Stirling version.", {
        status,
        needsPreferences: backend.kind === "selfHosted",
      });
    case 413:
      return new RequestError("The file is too large for this server.", { status });
    case 422:
      return new RequestError(withDetail("The server could not process this file."), { status });
    case 429:
      return new RequestError("Too many requests. Wait a moment and try again.", { status });
    case 504:
      return new RequestError("The server took too long to answer. The file may be too large or complex.", { status });
    default:
      return new RequestError(withDetail(`The server failed (HTTP ${status}).`), { status });
  }
}

function unauthorizedMessage(backend: Backend): string {
  if (backend.kind === "cloud") return "The Stirling Cloud API key was refused.";
  return backend.apiKey
    ? "The API key was refused by your server."
    : "Login is enabled on your server: add its API key in the extension preferences.";
}

function extractDetail(body: string): string | undefined {
  try {
    const json: unknown = JSON.parse(body);
    if (typeof json !== "object" || json === null) return undefined;
    const fields = json as Record<string, unknown>;
    const detail = [fields.detail, fields.message, fields.error].find(
      (value): value is string => typeof value === "string" && value.trim() !== "",
    );
    return detail?.trim().slice(0, MAX_DETAIL_LENGTH);
  } catch {
    return undefined;
  }
}
