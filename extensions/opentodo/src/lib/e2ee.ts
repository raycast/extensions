const ENC_PREFIX_RE = /^enc:v\d+:/;

export function isEncryptedValue(value: string | null | undefined): boolean {
  if (!value) return false;
  return ENC_PREFIX_RE.test(value);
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
