export type NameCheck = { ok: true; name: string } | { ok: false; reason: string };

const MAX_NAME_BYTES = 255;

/**
 * Validates a single path component for APFS/HFS+ as Finder would accept it.
 * Leading/trailing whitespace is trimmed and the name is normalised to NFC.
 */
export function validateFileName(raw: string): NameCheck {
  const name = raw.trim().normalize("NFC");
  if (name.length === 0) {
    return { ok: false, reason: "The name is empty." };
  }
  if (name === "." || name === "..") {
    return { ok: false, reason: `"${name}" isn't a valid name.` };
  }
  if (name.includes("/")) {
    return { ok: false, reason: "Names can't contain “/”." };
  }
  if (name.includes(":")) {
    return { ok: false, reason: "Names can't contain “:”." };
  }
  if (name.includes("\0")) {
    return { ok: false, reason: "Names can't contain a null character." };
  }
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(name)) {
    return { ok: false, reason: "Names can't contain control characters." };
  }
  if (Buffer.byteLength(name, "utf8") > MAX_NAME_BYTES) {
    return { ok: false, reason: `The name is longer than ${MAX_NAME_BYTES} bytes.` };
  }
  return { ok: true, name };
}

/** Turns arbitrary text (a heading, a hostname) into a safe filename base, or undefined if nothing usable is left. */
export function sanitizeForFileName(text: string, maxLength = 60): string | undefined {
  const cleaned = text
    .normalize("NFC")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f/:\\]+/g, " ")
    .replace(/[*?"<>|]+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .slice(0, maxLength)
    .trim();
  return cleaned.length > 0 ? cleaned : undefined;
}
