import { canKeepCachedData, classifyWidgetError, describeLoadError } from "@src/lib/widgets/errors";
import { describeTargetState, type WidgetTarget, type WidgetTargetState } from "@src/lib/widgets/target";

/**
 * What a single-account widget card shows, from its target and its data hook. No Raycast imports here, so this
 * module is unit tested.
 */

export type CardState<T> =
  | { kind: "loading" }
  | {
      kind: "problem";
      title: string;
      subtitle: string;
      /** The card's primary action: fix the account setup, or just try again. */
      action: "manage-accounts" | "reload";
    }
  | { kind: "data"; target: WidgetTarget; data: T; refreshFailed: boolean };

export const getCardState = <T>(input: {
  targetState: WidgetTargetState | undefined;
  /** Reading the stored profiles failed for another reason than corrupt storage. */
  targetError?: unknown;
  /** Data for the target's scope only (drop anything cached for another scope before calling). */
  data: T | undefined;
  error: unknown;
}): CardState<T> => {
  const { targetState, targetError, data, error } = input;
  if (targetError) {
    return { kind: "problem", title: "Couldn't Read Your Accounts", subtitle: "Try again later", action: "reload" };
  }
  if (!targetState) return { kind: "loading" };
  if (targetState.kind !== "ok")
    return { kind: "problem", ...describeTargetState(targetState), action: "manage-accounts" };

  const { target } = targetState;
  if (error) {
    const kind = classifyWidgetError(error);
    if (data !== undefined && canKeepCachedData(kind)) return { kind: "data", target, data, refreshFailed: true };
    return {
      kind: "problem",
      ...describeLoadError(kind, target.label),
      action: kind === "auth" || kind === "permission" ? "manage-accounts" : "reload",
    };
  }
  if (data !== undefined) return { kind: "data", target, data, refreshFailed: false };
  // Nothing yet: still loading, or about to start (the data hook starts once the target is known).
  return { kind: "loading" };
};
