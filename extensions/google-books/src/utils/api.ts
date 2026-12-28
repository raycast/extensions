type GoogleErrorBody = {
  error?: { message?: string; details?: { reason?: string }[] };
};

type SearchErrorKind = "key-missing" | "key-rejected" | "rate-limited" | "unknown";

export class GoogleBooksError extends Error {
  constructor(
    readonly kind: SearchErrorKind,
    readonly title: string,
    message: string,
    readonly detail: string,
  ) {
    super(message);
    this.name = "GoogleBooksError";
  }
}

export const MISSING_KEY_ERROR = new GoogleBooksError(
  "key-missing",
  "API Key Needed",
  "Add your Google Books API key to search.",
  "No API key is set in the extension settings.",
);

export function toSearchError(status: number, body: string): GoogleBooksError {
  let error: GoogleErrorBody["error"];
  try {
    error = (JSON.parse(body) as GoogleErrorBody | null)?.error;
  } catch {
    // Not JSON, for example an HTML error page from a proxy.
  }
  const detail = `HTTP ${status}: ${error?.message ?? "No details from Google Books"}`;
  const keyInvalid = error?.details?.some(({ reason }) => reason === "API_KEY_INVALID");

  if (status === 429) {
    return new GoogleBooksError(
      "rate-limited",
      "Rate Limited",
      "Your API key has reached its Google Books quota.",
      detail,
    );
  }
  if (keyInvalid || status === 401 || status === 403) {
    return new GoogleBooksError(
      "key-rejected",
      "API Key Rejected",
      "Check your key and that the Books API is enabled for it.",
      detail,
    );
  }
  return new GoogleBooksError("unknown", "Search Failed", `Google Books returned an error (HTTP ${status}).`, detail);
}

export function describeSearchError(error: Error): { title: string; message: string } {
  return {
    title: error instanceof GoogleBooksError ? error.title : "Search Failed",
    message: error.message || "Couldn't reach Google Books.",
  };
}

export function getErrorDetail(error: Error): string {
  return error instanceof GoogleBooksError ? `${error.title}: ${error.message}\n${error.detail}` : error.message;
}
