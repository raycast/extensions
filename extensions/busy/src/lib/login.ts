export interface BusyLogin {
  refreshToken: string;
  apiKey: string;
}

export class LoginError extends Error {}

const HELP = "Paste the text copied from app.busy.no (see the extension README for the one-line snippet).";

/**
 * Reads the login pasted into the `busyLogin` preference:
 * `{"refreshToken": "...", "apiKey": "..."}`. Some consoles copy the JSON as a
 * quoted string literal, so one level of quoting is unwrapped.
 */
export function parseLogin(raw: string): BusyLogin {
  let value: unknown;
  try {
    value = JSON.parse(raw.trim());
    if (typeof value === "string") value = JSON.parse(value.trim());
  } catch {
    throw new LoginError(`Busy login is not valid JSON. ${HELP}`);
  }
  if (typeof value !== "object" || value === null) {
    throw new LoginError(`Busy login is not a JSON object. ${HELP}`);
  }
  const fields = value as Record<string, unknown>;
  for (const key of ["refreshToken", "apiKey"]) {
    const field = fields[key];
    if (typeof field !== "string" || !field.trim()) {
      throw new LoginError(`Busy login is missing "${key}". ${HELP}`);
    }
  }
  return { refreshToken: (fields.refreshToken as string).trim(), apiKey: (fields.apiKey as string).trim() };
}
