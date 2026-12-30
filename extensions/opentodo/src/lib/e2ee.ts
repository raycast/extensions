import type { MeResponse } from "../api/types";

const ENC_PREFIX_RE = /^enc:v\d+:/;

export function isEncryptedValue(value: string | null | undefined): boolean {
  if (!value) return false;
  return ENC_PREFIX_RE.test(value);
}

// Only send user text after a fresh account check, including before NLP parsing.
export function requireWritableText(
  me: MeResponse | null,
  ...originals: (string | null | undefined)[]
) {
  if (me?.encryption?.enabled !== false || originals.some(isEncryptedValue)) {
    throw new Error(
      "Raycast cannot edit encrypted text. Use OpenTodo to make this change.",
    );
  }
}

// Display placeholders never participate in a PATCH, even on a mixed record.
export function changedText(
  original: { title?: string | null; description?: string | null },
  title: string,
  description: string,
) {
  return {
    ...(!isEncryptedValue(original.title) && title !== (original.title ?? "")
      ? { title: title.trim() }
      : {}),
    ...(!isEncryptedValue(original.description) &&
    description !== (original.description ?? "")
      ? { description }
      : {}),
  };
}

export function safeText(
  value: string | null | undefined,
  fallback = "",
): string {
  if (!value) return fallback;
  if (isEncryptedValue(value)) return "[Encrypted]";
  return value;
}

export function safeOptionalText(
  value: string | null | undefined,
): string | undefined {
  if (!value) return undefined;
  if (isEncryptedValue(value)) return "[Encrypted]";
  return value;
}
