import { showToast, Toast } from "@raycast/api";
import { ApiError, ApiResult, undo } from "./api";
import {
  batchFailure,
  BatchResultRow,
  receiptGroupNote,
  receiptNotice,
  ROW_REJECTED_MESSAGE,
  rowError,
} from "./envelope";
import { crossShortcut } from "./shortcuts";

// Toast and error helpers shared by the mutating commands.

export const SUBSCRIPTION_REQUIRED_TITLE = "Active subscription required";
export const SUBSCRIPTION_REQUIRED_MESSAGE =
  "Your Reassign account needs an active subscription to use this extension. Open Reassign to manage your plan.";

/** "45 seconds", "3 minutes" or "1 hour": a `Retry-After` wait, rounded up. */
export function waitText(seconds: number): string {
  const unit = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  if (seconds < 60) return unit(seconds, "second");
  if (seconds < 3600) return unit(Math.ceil(seconds / 60), "minute");
  return unit(Math.ceil(seconds / 3600), "hour");
}

/** A short, human title for a refusal code. */
export function describeError(error: ApiError): { title: string; message?: string } {
  switch (error.code) {
    case "permission":
      return { title: SUBSCRIPTION_REQUIRED_TITLE, message: SUBSCRIPTION_REQUIRED_MESSAGE };
    case "signed_out":
    case "unauthenticated":
    case "unauthorized":
      return { title: "Sign in to Reassign", message: error.message };
    case "scope":
      return {
        title: "Connect Reassign again",
        message: "The connection does not have a permission it needs. Sign in again.",
      };
    case "read_only":
      // The server reason names the cause: a calendar you do not own, a task app link, or a project move.
      // The title stays general, because the item can be an Inbox idea.
      return hasReason(error)
        ? { title: "Reassign refused the change", message: error.message }
        : {
            title: "This activity is read-only",
            message: "It comes from a calendar you do not own. Change it in that calendar.",
          };
    case "not_found":
      return { title: "Could not find that activity", message: error.message };
    case "validation":
      return { title: "Check the details", message: error.message };
    case "conflict":
      return { title: "That time is already taken", message: error.message };
    case "stale":
      // Only an undo refuses with `stale`: a newer change touched the same block.
      return { title: "The activity changed since then", message: error.message };
    case "batch_rejected":
      return { title: "The changes were not applied", message: error.message };
    case "rate_limited":
      // The server reason names the window (the feedback cap is one hour).
      // A bare 429 has only the generic "Request failed (429)." text.
      return {
        title: "Too many requests",
        // A server reason names the wait in the account language, so keep it alone. Only the
        // token limit has no wait: it says "Too many requests.", the same as this title.
        message:
          hasReason(error) && error.message !== "Too many requests."
            ? error.message
            : error.retryAfterSeconds !== undefined
              ? `Try again in ${waitText(error.retryAfterSeconds)}.`
              : "Wait a moment, then try again.",
      };
    case "network":
      return { title: "Could not reach Reassign", message: error.message };
    default:
      return { title: "Something went wrong", message: error.message };
  }
}

/** True when the error carries a server reason, not only a generic "Request failed (403)." or row text. */
function hasReason(error: ApiError): boolean {
  return !!error.message && error.message !== ROW_REJECTED_MESSAGE && !/^Request failed \(\d+\)\.$/.test(error.message);
}

/** Show a failure toast for an API error. */
export async function showApiError(error: ApiError): Promise<void> {
  const { title, message } = describeError(error);
  await showToast({ style: Toast.Style.Failure, title, message });
}

/** Turn an existing toast into a failure toast for an API error. */
export function failToast(toast: Toast, error: ApiError): void {
  const { title, message } = describeError(error);
  toast.style = Toast.Style.Failure;
  toast.title = title;
  toast.message = message;
}

// A spent or unknown token cannot be retried. A stale token can recover when the newer edit is undone.
const FINAL_UNDO_CODES: ReadonlySet<string> = new Set(["validation", "not_found"]);

/**
 * Add the standard cmd+Z Undo button to a finished toast. `opts.onUndone` (if
 * set) runs after a successful revert, so a List-backed caller can revalidate
 * its cache — otherwise the toast Undo reverts the server but leaves the
 * on-screen list showing the post-mutation state. `opts.onSpent` runs when a final
 * refusal means the token is unusable, so a caller can remove its own Undo action.
 */
export function applyUndoToast(
  toast: Toast,
  token: string,
  opts?: { onUndone?: () => void | Promise<unknown>; onSpent?: () => void },
): () => Promise<void> {
  let inFlight = false;
  let completed = false;
  let final = false;
  const action: Toast.ActionOptions = {
    title: "Undo",
    shortcut: crossShortcut({ modifiers: ["cmd"], key: "z" }),
    onAction: async (t) => {
      if (inFlight || completed || final) return;
      inFlight = true;
      t.primaryAction = undefined;
      t.style = Toast.Style.Animated;
      t.title = "Undoing…";
      t.message = undefined;
      try {
        const result = await undo([token]);
        // A 2xx receipt can still reject the token. Keep the row's error code
        // so stale/conflict refusals stay retryable and spent tokens are retired.
        const failed = result.ok ? batchFailure(result.data) : undefined;
        const undone = failed ? rowError(failed) : result;
        completed = undone.ok;
        t.style = undone.ok ? Toast.Style.Success : Toast.Style.Failure;
        t.title = undone.ok ? "Undid the change" : "Could not undo the change";
        // A sync in flight refuses with `conflict`; its message says to try again.
        if (!undone.ok) {
          t.message = undone.message;
          if (undone.code === "stale") t.title = describeError(undone).title;
        }
        // A final refusal gets no retry: the same token fails the same way.
        if (!undone.ok && FINAL_UNDO_CODES.has(undone.code)) {
          final = true;
          opts?.onSpent?.();
        }
        if (completed) {
          try {
            await opts?.onUndone?.();
          } catch {
            // The server change was reverted. A cache failure must not offer
            // another request with the now-spent undo token.
            t.message = "Refresh the list to see the change.";
          }
        }
      } catch {
        t.style = Toast.Style.Failure;
        t.title = "Could not undo the change";
      } finally {
        inFlight = false;
        if (!completed && !final) t.primaryAction = action;
      }
    },
  };
  toast.primaryAction = action;
  // The panel and toast share one in-flight/completed guard for this token.
  return async () => {
    await action.onAction(toast);
  };
}

/**
 * Run a mutating call, show progress, then a success toast with an Undo button
 * when the result carries an undo token. Returns success and the optional undo token.
 * `getUndoToken` defaults to the `undoToken` field on a batch receipt. A function
 * `successTitle` reads the title (and an optional message) from the receipt.
 */
export async function runMutation<T>(
  loadingTitle: string,
  successTitle: string | ((data: T) => { title: string; message?: string }),
  call: () => Promise<ApiResult<T>>,
  getUndoToken: (data: T) => string | null = defaultUndoToken,
  opts?: { onUndone?: () => void | Promise<unknown> },
): Promise<{ ok: boolean; undoToken: string | null }> {
  const toast = await showToast({ style: Toast.Style.Animated, title: loadingTitle });
  const result = await call();
  if (!result.ok) {
    failToast(toast, result);
    return { ok: false, undoToken: null };
  }
  // A 2xx can still carry a rejected row. It is a failure only when no write
  // landed. The contract marks a failed read-back of a landed row as `internal`,
  // and that row can come without an undo receipt (the ledger write failed).
  const receipt = result.data as { results?: BatchResultRow[]; undoToken?: string };
  const failed = batchFailure(receipt);
  const landed =
    !!receipt?.undoToken || !!receipt?.results?.some((row) => row.status === "ok" || row.error?.code === "internal");
  if (failed && !landed) {
    failToast(toast, rowError(failed));
    return { ok: false, undoToken: null };
  }
  const token = getUndoToken(result.data);
  const success = typeof successTitle === "function" ? successTitle(result.data) : { title: successTitle };
  toast.style = Toast.Style.Success;
  toast.title = success.title;
  // The server notice says what happened to the calendar event, so it wins over the caller text.
  // A group note adds to the caller text, so the toast keeps both.
  const message =
    receiptNotice(receipt) ?? ([success.message, receiptGroupNote(receipt)].filter(Boolean).join(" ") || undefined);
  if (message) toast.message = message;
  if (failed) toast.message = "Refresh to see the change.";
  if (token) applyUndoToast(toast, token, opts);
  return { ok: true, undoToken: token };
}

function defaultUndoToken(data: unknown): string | null {
  return (data as { undoToken?: string }).undoToken ?? null;
}
