/**
 * A dotted domain whose last label is alphabetic (or punycode), so "react@18.2.0" is not an address.
 * Letters are Unicode letters: an accented character must not cut an address in half.
 */
const DOMAIN = String.raw`(?:[\p{L}\p{M}\p{N}-]+\.)+(?:xn--[a-z0-9-]+|[\p{L}\p{M}]{2,})`;

/**
 * Loose on purpose before the "@": Mailvetted does the real syntax check and rejects bad input with a
 * 422. "?" and "#" are refused because in practice they start a link's query or fragment, which can
 * carry private text (a mailto subject or body) that must never reach the API.
 */
const EMAIL = new RegExp(String.raw`^[^\s@<>()[\]\\,;:"?#]+@${DOMAIN}$`, "iu");

/**
 * Runs of characters that can belong to an address; everything else separates tokens. The characters
 * RFC 5322 allows before the "@" are all here except { | } and the backtick, which in running text
 * are table, JSON and Markdown syntax. "?" and "#" stay in the run so addressesInToken can see them.
 */
const TOKEN = /[\p{L}\p{M}\p{N}.!#$%&'*+/=?^_~@-]+/gu;

/**
 * One address at the current position of a token, after any wrapping punctuation ('a@b.com', *a@b.com*).
 * The lookahead refuses a domain that is only the beginning of a longer word.
 */
const ADDRESS = new RegExp(
  String.raw`['*./&=]*([\p{L}\p{M}\p{N}!$%+^_~-](?:[\p{L}\p{M}\p{N}.!$%&'*+/=^_~-]*[\p{L}\p{M}\p{N}!$%'*+^_~-])?)` +
    String.raw`@(${DOMAIN})(?![\p{L}\p{M}\p{N}@]|[._][\p{L}\p{N}])`,
  "iuy",
);

/** "email=jane@example.com" in a query string or a config file: the label is not part of the address. */
const LABEL = /^(?:.*&)?(?:e-?mail|mail|to|cc|bcc|from|address|user|username|login)=|^.*='/i;

/**
 * A mailto link inside text. Brackets and quotes may be part of a subject or body, so they end the link
 * only when the same pair was opened right before it: "[Email](mailto:a@b.com?subject=Hi),c@d.com" has two
 * addresses, "<mailto:a@b.com?body=:-),c@d.com>" has one. A bare link runs to the next space, so an address
 * glued to its query is left out rather than taken from what may be private text.
 */
const MAILTO_LINK = new RegExp(
  [
    String.raw`(?<=<)mailto:[^<>\n]*(?=>)`,
    String.raw`(?<=")mailto:[^"\n]*(?=")`,
    "(?<=`)mailto:[^`\\n]*(?=`)",
    String.raw`(?<=')mailto:(?:[^'\n]|'(?=[\p{L}\p{N}])(?!'mailto:))*(?=')`,
    String.raw`(?<=\()mailto:(?:[^\s<>"()]|\([^\s<>"()]*\))*(?=\))`,
    String.raw`(?<=\[)mailto:[^\s<>"\]]*(?=\])`,
    String.raw`(?<=\|)mailto:[^\s<>"|]*(?=\|)`,
    String.raw`mailto:[^\s<>"]*`,
  ].join("|"),
  "giu",
);

function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** The recipient part of a mailto link, without the subject, body, cc or fragment that may follow it. */
function mailtoRecipient(link: string): string {
  return decode(link.replace(/^mailto:/i, "").replace(/[?#][\s\S]*$/, ""));
}

export function normalizeEmail(input: string): string {
  const text = input.trim().replace(/^<|>$/g, "").trim();
  return (/^mailto:/i.test(text) ? mailtoRecipient(text) : text).trim();
}

export function isValidEmail(input: string): boolean {
  return input.length <= 254 && EMAIL.test(input);
}

/** Addresses in one whitespace-free token. A token that does not parse is skipped, never shortened. */
function addressesInToken(token: string): string[] {
  const out: string[] = [];
  let first = true;
  for (const part of token.split(/[?#]/)) {
    if (!part) continue;
    ADDRESS.lastIndex = 0;
    for (let m = ADDRESS.exec(part); m; m = ADDRESS.exec(part)) {
      let local = m[1].replace(LABEL, "");
      // After "?" or "#" only a labelled value is certain to be a whole address ("a?b@x.com" is not "b@x.com").
      if (!first && local === m[1]) break;
      // "https://ann@example.com" and "https://example.com/u/ann@example.com": keep the last path segment.
      if (m[0].startsWith("//")) local = local.slice(local.lastIndexOf("/") + 1);
      if (local) out.push(`${local}@${m[2]}`);
    }
    first = false;
  }
  return out;
}

/** Every distinct address in a block of text ("Bob <bob@x.com>", a signature, a CSV column), in order. */
export function extractEmails(text: string, limit = Infinity): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  // Reduce mailto links to their recipient first, so nothing is picked out of a subject or body.
  const cleaned = text.replace(MAILTO_LINK, (link) => ` ${mailtoRecipient(link)} `);
  for (const [token] of cleaned.matchAll(TOKEN)) {
    if (!token.includes("@")) continue;
    for (const email of addressesInToken(token)) {
      const key = email.toLowerCase();
      if (seen.has(key) || !isValidEmail(email)) continue;
      seen.add(key);
      out.push(email);
      if (out.length >= limit) return out;
    }
  }
  return out;
}

/** A single address from free text, or undefined. */
export function extractEmail(text: string): string | undefined {
  const direct = normalizeEmail(text);
  if (isValidEmail(direct)) return direct;
  return extractEmails(direct, 1)[0];
}
