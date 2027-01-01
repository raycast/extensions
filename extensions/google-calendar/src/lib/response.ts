import type { NotificationLevel } from "./events";

export type ResponseStatus = "accepted" | "tentative" | "declined";

export const RESPONSE_STATUSES: ResponseStatus[] = ["accepted", "tentative", "declined"];

const RESPONSE_TITLES: Record<ResponseStatus, string> = {
  accepted: "Yes",
  tentative: "Maybe",
  declined: "No",
};

const RESPONSE_WORDS: Record<ResponseStatus, string> = {
  accepted: "yes",
  tentative: "maybe",
  declined: "no",
};

const RESPONSE_MESSAGES: Record<ResponseStatus, string> = {
  accepted: "attending",
  tentative: "maybe",
  declined: "not attending",
};

export function isResponseStatus(value: string | null | undefined): value is ResponseStatus {
  return value === "accepted" || value === "tentative" || value === "declined";
}

export function responseTitle(status: ResponseStatus): string {
  return RESPONSE_TITLES[status];
}

export function responseWord(status: ResponseStatus): string {
  return RESPONSE_WORDS[status];
}

export function responseMessage(status: ResponseStatus): string {
  return RESPONSE_MESSAGES[status];
}

export function normalizeResponseNote(note: string | null | undefined): string {
  return note?.trim() ?? "";
}

export function hasResponseNote(attendee?: { comment?: string | null } | null): boolean {
  return normalizeResponseNote(attendee?.comment).length > 0;
}

export function noteActionTitle(hasNote: boolean): string {
  return hasNote ? "Edit Response Note" : "Respond with a Note";
}

export function formatOneTapToast(status: ResponseStatus): string {
  return `Changed response status to ${responseMessage(status)}`;
}

export function formatNoteResponseToast(status: ResponseStatus, note: string | null | undefined): string {
  const word = responseWord(status);
  return normalizeResponseNote(note) ? `Responded ${word}, with a note` : `Responded ${word}`;
}

export function formatStatusTooltip(status: string | null | undefined, comment?: string | null): string {
  const base = `Status: ${status ?? "-"}`;
  const note = normalizeResponseNote(comment);
  return note ? `${base}\nNote: ${note}` : base;
}

export function formatAttendeeTooltipLine(attendee: {
  email?: string | null;
  responseStatus?: string | null;
  comment?: string | null;
}): string {
  const email = attendee.email ?? "";
  const status = attendee.responseStatus ?? "-";
  const note = normalizeResponseNote(attendee.comment);
  return note ? `${email} (${status}): ${note}` : `${email} (${status})`;
}

export function formatAttendeesTooltip(
  attendees: Array<{ email?: string | null; responseStatus?: string | null; comment?: string | null }>,
): string {
  return attendees.map(formatAttendeeTooltipLine).join("\n");
}

export function resolveFormResponseStatus(currentStatus: string | null | undefined): ResponseStatus {
  return isResponseStatus(currentStatus) ? currentStatus : "accepted";
}

/** One-tap Yes/Maybe/No: update status only, keep any existing note, and do not notify guests. */
export function buildOneTapResponsePatch(email: string, status: ResponseStatus) {
  return {
    sendUpdates: "none" as const,
    requestBody: {
      attendeesOmitted: true,
      attendees: [
        {
          email,
          responseStatus: status,
        },
      ],
    },
  };
}

/** Respond/edit with a note: set status + comment and honor Send Invitations. Empty note clears the comment. */
export function buildNoteResponsePatch(
  email: string,
  status: ResponseStatus,
  note: string | null | undefined,
  sendUpdates: NotificationLevel,
) {
  return {
    sendUpdates,
    requestBody: {
      attendeesOmitted: true,
      attendees: [
        {
          email,
          responseStatus: status,
          comment: normalizeResponseNote(note),
        },
      ],
    },
  };
}
