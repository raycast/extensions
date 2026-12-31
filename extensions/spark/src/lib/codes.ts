// Verification codes in recent emails.
//
// An email counts when its subject reads like a verification email. The code
// is taken from the subject when it carries one, otherwise from the body.
//
// No Raycast imports here: this file runs under `node --test` as-is.

import { type EmailSummary, toDate } from "./types.ts";

/// How far back a code still counts. Codes usually expire within minutes.
export const CODE_WINDOW_MS = 10 * 60 * 1000;

/// The listing the codes are picked from. The filter can't go finer than a
/// day, so the window is applied to each email's date afterwards.
export const CODE_SEARCH_ARGS = ["search", "--filter", "newer_than:1d"];

const CODE_PATTERN = /\b[0-9]{5,8}\b/;

/// Words that mark a verification email. "code" is left unbounded so that
/// passcode, Bestätigungscode or Sicherheitscode match too.
const KEYWORD_PATTERN = /code|verif|one[- ]time|\b(?:otp|pin|2fa|mfa|totp)\b|authenticat|验证码|驗證碼|認証|인증/i;

/// Links and addresses carry long numbers that are never the code.
const NOISE_PATTERN = /\bhttps?:\/\/\S+|\bwww\.\S+|\S+@\S+\.\S+/gi;

/// How much of the body either side of a code is kept to show where it was.
const CONTEXT_CHARS = 40;

export interface CodeMatch {
  code: string;
  email: EmailSummary;
  /// For a code from the body, the text around it on one line, so that a
  /// code can be told from a ZIP code or an order number.
  context?: string;
}

export interface BodyCode {
  code: string;
  context: string;
}

/// Whether the subject reads like a verification email.
export function isCodeSubject(subject: string | undefined): boolean {
  return subject !== undefined && KEYWORD_PATTERN.test(subject);
}

/// The first 5 to 8 digit number in the subject, if any.
export function codeInSubject(subject: string | undefined): string | undefined {
  return subject?.match(CODE_PATTERN)?.[0];
}

/// Every 5 to 8 digit number in a message body, the likeliest code first: the
/// closest to a keyword, before or after it, comes first, and on a tie the one
/// after the keyword. With no keyword in the body they keep their order.
/// Links and addresses are skipped, and a number seen twice is listed once,
/// with the context of its likeliest place. Several are all offered, so that
/// a footer number never stands in for the code unseen; each carries the text
/// around it to tell them apart.
export function codesInBody(body: string | undefined): BodyCode[] {
  if (!body) return [];
  // Collapsed first, so that the context reads as one line.
  const text = body.replace(NOISE_PATTERN, " ").replace(/\s+/g, " ").trim();
  const keywords = [...text.matchAll(new RegExp(KEYWORD_PATTERN, "gi"))];
  const ranked = [...text.matchAll(new RegExp(CODE_PATTERN, "g"))].map((number, order) => {
    const start = number.index;
    const end = start + number[0].length;
    // Before the keyword counts one more, so that after wins a tie.
    const distances = keywords.map((keyword) => {
      const keywordEnd = keyword.index + keyword[0].length;
      return start >= keywordEnd ? start - keywordEnd : keyword.index - end + 1;
    });
    return {
      code: number[0],
      context: contextAround(text, start, end),
      distance: Math.min(Infinity, ...distances),
      order,
    };
  });
  ranked.sort((a, b) => a.distance - b.distance || a.order - b.order);
  const seen = new Set<string>();
  return ranked.flatMap(({ code, context }) => (seen.has(code) ? [] : (seen.add(code), [{ code, context }])));
}

/// Up to `CONTEXT_CHARS` either side of `text[start..<end]` in whole words,
/// with an ellipsis where the text goes on.
function contextAround(text: string, start: number, end: number): string {
  let before = text.slice(Math.max(0, start - CONTEXT_CHARS), start);
  let after = text.slice(end, end + CONTEXT_CHARS);
  const cutBefore = start - before.length > 0;
  const cutAfter = end + after.length < text.length;
  // A word cut in half at the edge is dropped.
  if (cutBefore && !/\s/.test(text[start - before.length - 1])) before = before.replace(/^\S*/, "");
  if (cutAfter && !/\s/.test(text[end + after.length])) after = after.replace(/\S*$/, "");
  return `${cutBefore ? "…" : ""}${before.trimStart()}${text.slice(start, end)}${after.trimEnd()}${cutAfter ? "…" : ""}`;
}

/// Emails received within the window whose subject reads like a verification
/// email, one match per code they carry, newest email first. A code in the
/// subject is the only one taken from that email; otherwise every number in
/// the body is, likeliest first. `bodyOf` is asked only for emails whose
/// subject has no code. A body that can't be read fails the whole search,
/// so that a search with an email left unread never looks complete. Team
/// comments are left out: their "subject" is the comment text.
export async function recentCodes(
  emails: EmailSummary[],
  bodyOf: (email: EmailSummary) => Promise<string | undefined>,
  now = new Date(),
  windowMs = CODE_WINDOW_MS,
): Promise<CodeMatch[]> {
  const since = now.getTime() - windowMs;
  const candidates = emails.flatMap((email) => {
    if (email.is_comment || !isCodeSubject(email.subject)) return [];
    const date = toDate(email.date);
    return date && date.getTime() >= since ? [{ email, time: date.getTime() }] : [];
  });
  const found = await Promise.all(
    candidates.map(async ({ email, time }) => {
      const inSubject = codeInSubject(email.subject);
      const codes: { code: string; context?: string }[] = inSubject
        ? [{ code: inSubject }]
        : codesInBody(await bodyOf(email));
      return { email, time, codes };
    }),
  );
  // A stable sort keeps each email's codes in their ranked order.
  return found
    .sort((a, b) => b.time - a.time)
    .flatMap(({ email, codes }) =>
      codes.map(({ code, context }) => (context ? { code, email, context } : { code, email })),
    );
}
