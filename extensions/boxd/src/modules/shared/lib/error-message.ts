/** Trimmed `message` from a thrown value, when present. */
export function getErrorMessage(error: unknown): string | undefined {
  const message = String((error as Error | undefined)?.message ?? "").trim();
  return message.length > 0 ? message : undefined;
}
