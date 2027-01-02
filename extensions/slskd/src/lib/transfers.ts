import type { Transfer, UserTransfers } from "../api/types";

export type TransferCategory = "active" | "queued" | "failed" | "succeeded";

export const CATEGORY_ORDER: { id: TransferCategory; title: string }[] = [
  { id: "active", title: "In Progress" },
  { id: "queued", title: "Queued" },
  { id: "failed", title: "Failed" },
  { id: "succeeded", title: "Succeeded" },
];

const FAILED_STATES = ["Errored", "TimedOut", "Rejected", "Aborted", "Cancelled"];

/** Flattens slskd's user → directory → file tree into one list, newest first. */
export function flattenTransfers(users: unknown): Transfer[] {
  // useCachedPromise may hand back data cached by an older version; ignore anything that isn't the expected tree.
  if (!Array.isArray(users)) return [];
  const transfers = (users as UserTransfers[]).flatMap((user) =>
    (user?.directories ?? []).flatMap((directory) => (Array.isArray(directory?.files) ? directory.files : [])),
  );
  return transfers.filter((transfer) => !transfer.removed).sort((a, b) => timestamp(b) - timestamp(a));
}

function timestamp(transfer: Transfer): number {
  const value = transfer.endedAt ?? transfer.startedAt ?? transfer.enqueuedAt ?? transfer.requestedAt;
  return value ? new Date(value).getTime() : 0;
}

/** Splits a state such as "Completed, Succeeded" into its flags. */
function flags(state: string): string[] {
  return state.split(",").map((flag) => flag.trim());
}

export function isCompleted(transfer: Transfer): boolean {
  return flags(transfer.state).includes("Completed");
}

export function categorize(transfer: Transfer): TransferCategory {
  const stateFlags = flags(transfer.state);
  if (stateFlags.includes("Completed")) {
    return stateFlags.some((flag) => FAILED_STATES.includes(flag)) ? "failed" : "succeeded";
  }
  if (stateFlags.includes("InProgress")) return "active";
  return "queued";
}

/** Human label for a transfer state, in US English ("Canceled", "Timed Out", "Queued Remotely"). */
export function stateLabel(state: string): string {
  const stateFlags = flags(state).filter((flag) => flag !== "Completed");
  return stateFlags
    .map((flag) => {
      switch (flag) {
        case "Cancelled":
          return "Canceled";
        case "TimedOut":
          return "Timed Out";
        case "InProgress":
          return "In Progress";
        default:
          return flag;
      }
    })
    .join(" ");
}

/** Combined speed of transfers in progress, in bytes per second. */
export function totalSpeed(transfers: Transfer[]): number {
  return transfers
    .filter((transfer) => categorize(transfer) === "active")
    .reduce((sum, transfer) => sum + (transfer.averageSpeed ?? 0), 0);
}
