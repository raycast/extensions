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

export interface CodeMatch {
  code: string;
  email: EmailSummary;
}

/// Whether the subject reads like a verification email.
export function isCodeSubject(subject: string | undefined): boolean {
  return subject !== undefined && KEYWORD_PATTERN.test(subject);
}

/// The first 5 to 8 digit number in the subject, if any.
export function codeInSubject(subject: string | undefined): string | undefined {
  return subject?.match(CODE_PATTERN)?.[0];
}

/// The code in a message body: the first 5 to 8 digit number after the first
/// keyword, or failing that the first one anywhere. Links and addresses are
/// skipped.
export function codeInBody(body: string | undefined): string | undefined {
  if (!body) return undefined;
  const text = body.replace(NOISE_PATTERN, " ");
  const keyword = text.search(KEYWORD_PATTERN);
  const afterKeyword = keyword >= 0 ? text.slice(keyword).match(CODE_PATTERN)?.[0] : undefined;
  return afterKeyword ?? text.match(CODE_PATTERN)?.[0];
}

/// Emails received within the window whose subject reads like a verification
/// email and that carry a code, newest first. `bodyOf` is asked only for
/// emails whose subject has no code; a body it can't give is skipped. Team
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
      const code = codeInSubject(email.subject) ?? codeInBody(await bodyOf(email).catch(() => undefined));
      return code ? [{ code, email, time }] : [];
    }),
  );
  return found
    .flat()
    .sort((a, b) => b.time - a.time)
    .map(({ code, email }) => ({ code, email }));
}
