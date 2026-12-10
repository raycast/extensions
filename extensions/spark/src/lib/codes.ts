// Verification codes in recent email subjects.
//
// No Raycast imports here: this file runs under `node --test` as-is.

import { type EmailSummary, toDate } from "./types.ts";

/// How far back a code still counts. Codes usually expire within minutes.
export const CODE_WINDOW_MS = 10 * 60 * 1000;

/// The listing the codes are picked from. The filter can't go finer than a
/// day, so the window is applied to each email's date afterwards.
export const CODE_SEARCH_ARGS = ["search", "--filter", "newer_than:1d"];

const CODE_PATTERN = /\b[0-9]{4,8}\b/;

export interface CodeMatch {
  code: string;
  email: EmailSummary;
}

/// The first 4 to 8 digit number in the subject, if any.
export function codeInSubject(subject: string | undefined): string | undefined {
  return subject?.match(CODE_PATTERN)?.[0];
}

/// Emails received within the window whose subject carries a code, newest
/// first. Team comments are left out: their "subject" is the comment text.
export function recentCodes(emails: EmailSummary[], now = new Date(), windowMs = CODE_WINDOW_MS): CodeMatch[] {
  const since = now.getTime() - windowMs;
  return emails
    .flatMap((email) => {
      if (email.is_comment) return [];
      const date = toDate(email.date);
      if (!date || date.getTime() < since) return [];
      const code = codeInSubject(email.subject);
      return code ? [{ code, email, time: date.getTime() }] : [];
    })
    .sort((a, b) => b.time - a.time)
    .map(({ code, email }) => ({ code, email }));
}
