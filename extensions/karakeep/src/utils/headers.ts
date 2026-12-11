const HEADER_NAME_PATTERN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

export class CustomHeadersError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CustomHeadersError";
  }
}

export function isCustomHeadersError(error: unknown): error is CustomHeadersError {
  return (
    error instanceof CustomHeadersError ||
    (typeof error === "object" &&
      error !== null &&
      (error as { name?: unknown }).name === "CustomHeadersError" &&
      typeof (error as { message?: unknown }).message === "string")
  );
}

function assertValidHeader(name: string, value: string): [string, string] {
  const trimmedName = name.trim();
  if (!trimmedName || !HEADER_NAME_PATTERN.test(trimmedName)) {
    throw new CustomHeadersError(`Invalid custom header name "${trimmedName || name}"`);
  }
  if (/[\r\n]/.test(value)) {
    throw new CustomHeadersError(`Custom header "${trimmedName}" must not contain line breaks`);
  }
  return [trimmedName, value.trim()];
}

/**
 * Merge header maps left-to-right with case-insensitive key deduplication so a
 * later header replaces an earlier one regardless of casing (e.g. "user-agent"
 * replaces "User-Agent" instead of sending both).
 */
export function mergeHeaders(...sources: Array<Record<string, string> | undefined>): Record<string, string> {
  const merged: Record<string, string> = {};
  const keyByLower = new Map<string, string>();

  for (const source of sources) {
    if (!source) continue;
    for (const [key, value] of Object.entries(source)) {
      const lower = key.toLowerCase();
      const existingKey = keyByLower.get(lower);
      if (existingKey && existingKey !== key) {
        delete merged[existingKey];
      }
      keyByLower.set(lower, key);
      merged[key] = value;
    }
  }

  return merged;
}

export function hasHeader(headers: Record<string, string>, name: string): boolean {
  const target = name.toLowerCase();
  return Object.keys(headers).some((key) => key.toLowerCase() === target);
}

/**
 * Parse the optional `customHeaders` preference.
 *
 * Supports:
 * - JSON objects: `{"P-Access-Token-Id": "...", "P-Access-Token": "..."}`
 * - `Name: Value` lines (single header or multi-line paste)
 */
export function parseCustomHeaders(raw?: string): Record<string, string> {
  if (!raw) return {};
  const trimmed = raw.trim();
  if (!trimmed) return {};

  const entries: Array<[string, string]> = [];

  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new CustomHeadersError("Custom headers JSON is invalid");
    }

    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new CustomHeadersError('Custom headers must be a JSON object or "Name: Value" lines');
    }

    for (const [key, val] of Object.entries(parsed)) {
      if (typeof val !== "string" && typeof val !== "number" && typeof val !== "boolean") {
        throw new CustomHeadersError(`Custom header "${key.trim()}" must have a string, number, or boolean value`);
      }
      entries.push(assertValidHeader(key, String(val)));
    }
  } else {
    for (const rawLine of trimmed.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;

      const colonIndex = line.indexOf(":");
      if (colonIndex <= 0) {
        throw new CustomHeadersError('Each custom header line must be in "Name: Value" format');
      }

      const name = line.slice(0, colonIndex);
      const value = line.slice(colonIndex + 1);
      entries.push(assertValidHeader(name, value));
    }
  }

  return mergeHeaders(...entries.map(([key, value]) => ({ [key]: value })));
}
