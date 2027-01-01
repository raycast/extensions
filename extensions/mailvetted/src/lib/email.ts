/** Loose on purpose: Mailvetted does the real syntax check and rejects bad input with a 422. */
const EMAIL = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;
const EMAIL_IN_TEXT = /[A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

export function normalizeEmail(input: string): string {
  return input
    .trim()
    .replace(/^mailto:/i, "")
    .replace(/^<|>$/g, "")
    .trim();
}

export function isValidEmail(input: string): boolean {
  return input.length <= 254 && EMAIL.test(input);
}

/** Every distinct address in a block of text ("Bob <bob@x.com>", a signature, a CSV column), in order. */
export function extractEmails(text: string, limit = Infinity): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const match of text.matchAll(EMAIL_IN_TEXT)) {
    const email = match[0].replace(/\.+$/, "");
    const key = email.toLowerCase();
    if (seen.has(key) || !isValidEmail(email)) continue;
    seen.add(key);
    out.push(email);
    if (out.length >= limit) break;
  }
  return out;
}

/** A single address from free text, or undefined. */
export function extractEmail(text: string): string | undefined {
  const direct = normalizeEmail(text);
  if (isValidEmail(direct)) return direct;
  return extractEmails(text, 1)[0];
}
