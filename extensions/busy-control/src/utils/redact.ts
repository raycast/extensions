const REDACTED = "[redacted]";

/** Removes known secret values from text that may reach the UI. */
export function redact(text: string, secrets: (string | undefined)[]): string {
  let result = text;
  for (const secret of secrets) {
    if (!secret) continue;
    for (const variant of new Set([secret, encodeURIComponent(secret)])) {
      result = result.split(variant).join(REDACTED);
    }
  }
  return result;
}
