import type { ApiError, ClientCode } from "./api";
import type { ErrorCode } from "./wire";

// Pure readers for the batch envelope and the error codes. They live apart from
// the fetch client, so a test that mocks the client still gets the real ones.

export interface BatchResultRow {
  index: number;
  status: "ok" | "error" | "skipped";
  result?: unknown;
  error?: { code: string; message: string };
  reason?: string;
  // Plain lines about a group, on an applied row: a misfit of a time shield, or a block partly in a group.
  notes?: string[];
  // Codes of a write that landed, for example `group_misfit` and `left_group`.
  warnings?: string[];
}

export interface BatchReceipt {
  results: BatchResultRow[];
  undoToken?: string;
  expiresAt?: string; // ISO instant; the undo window ends here
}

/** The first rejected row of a batch, or undefined when every op applied. */
export function batchFailure(receipt: { results?: BatchResultRow[] } | undefined): BatchResultRow | undefined {
  return receipt?.results?.find((row) => row.status === "error");
}

/**
 * The first `notice` of an applied row, or undefined. The server adds one when
 * the calendar event stays in place, for example after a delete of an imported all-day event.
 */
export function receiptNotice(receipt: { results?: BatchResultRow[] } | undefined): string | undefined {
  for (const row of receipt?.results ?? []) {
    if (row.status !== "ok" || !row.result || typeof row.result !== "object") continue;
    const notice = (row.result as { notice?: unknown }).notice;
    if (typeof notice === "string" && notice.trim()) return notice;
  }
  return undefined;
}

/** The toast line for `left_group` when the row has no note. */
export const LEFT_GROUP_NOTE = "The activity is no longer in its group.";

/**
 * The group `notes` of the applied rows as one line, or undefined. A note tells
 * that a block joined a group, or that the time shield of the group does not
 * accept it. Keep every line, because a shield line can follow a join line.
 */
export function receiptGroupNote(receipt: { results?: BatchResultRow[] } | undefined): string | undefined {
  const lines: string[] = [];
  for (const row of receipt?.results ?? []) {
    if (row.status !== "ok") continue;
    const notes = (Array.isArray(row.notes) ? row.notes : []).filter(
      (n): n is string => typeof n === "string" && n.trim().length > 0,
    );
    // The server sends `left_group` with no line of its own.
    if (notes.length === 0 && row.warnings?.includes("left_group")) notes.push(LEFT_GROUP_NOTE);
    for (const note of notes) if (!lines.includes(note.trim())) lines.push(note.trim());
  }
  return lines.length > 0 ? lines.join(" ") : undefined;
}

/** The text of a failed row that has no server message. */
export const ROW_REJECTED_MESSAGE = "The server rejected the change.";

/** The ApiError for a rejected row inside a 2xx batch. */
export function rowError(row: BatchResultRow): ApiError {
  return {
    ok: false,
    code: toClientCode(row.error?.code, 422),
    message: row.error?.message ?? ROW_REJECTED_MESSAGE,
  };
}

// A Record needs every ErrorCode as a key, so a new code in wire.ts does not
// compile until it is added here too.
const KNOWN_CODES: Record<ErrorCode, true> = {
  unauthorized: true,
  permission: true,
  scope: true,
  stale: true,
  read_only: true,
  not_found: true,
  validation: true,
  conflict: true,
  batch_rejected: true,
  rate_limited: true,
  internal: true,
};

// A retry cannot fix these refusals; only a new sign-in or consent can.
const SIGN_IN_CODES: ReadonlySet<ClientCode> = new Set(["signed_out", "unauthenticated", "unauthorized", "scope"]);

/** True when the refusal needs a new sign-in (a `scope` refusal needs a new consent). */
export function needsSignIn(code: ClientCode): boolean {
  return SIGN_IN_CODES.has(code);
}

export function toClientCode(code: string | undefined, status: number): ClientCode {
  // Since reassign#2346 the plan gate sends its own code. A calendar sync refusal still sends `permission`.
  if (code === "plan_required") return "permission";
  if (code && Object.hasOwn(KNOWN_CODES, code)) return code as ErrorCode;
  if (status === 429) return "rate_limited";
  if (status === 503) return "internal";
  if (status === 401) return "unauthorized";
  if (status === 422) return "validation";
  return "internal";
}
