export const MAX_SECRET_LENGTH = 2048;

export type SecretCheck = { ok: true; secret: string } | { ok: false; reason: "empty" | "too-long"; message: string };

export function validateSecret(text: string | undefined): SecretCheck {
  if (text === undefined || text.trim() === "") {
    return { ok: false, reason: "empty", message: "Clipboard is empty, so copy a secret first" };
  }
  if (text.length > MAX_SECRET_LENGTH) {
    return {
      ok: false,
      reason: "too-long",
      message: `Secret too long · ${text.length.toLocaleString("en-US")} / ${MAX_SECRET_LENGTH.toLocaleString("en-US")} characters`,
    };
  }
  return { ok: true, secret: text };
}
