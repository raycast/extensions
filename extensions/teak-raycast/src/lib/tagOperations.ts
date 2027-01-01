import { showToast, Toast } from "@raycast/api";
import { Effect, Result } from "effect";
import {
  getRecoveryHint,
  getTagOperation,
  getUserFacingErrorMessage,
  startTagOperation,
} from "./api";

const POLL_INTERVAL_MS = 1000;
const MAX_POLLS = 150;

export type TagChange =
  | { kind: "delete"; tag: string }
  | { kind: "merge"; into: string; tag: string }
  | { kind: "rename"; tag: string; to: string };

export const runTagOperation = (
  change: TagChange,
  options: { onStarted?: () => void; pollIntervalMs?: number } = {},
) =>
  Effect.gen(function* () {
    let operation = yield* startTagOperation(change);
    options.onStarted?.();
    for (
      let poll = 0;
      operation.status === "running" && poll < MAX_POLLS;
      poll += 1
    ) {
      yield* Effect.sleep(options.pollIntervalMs ?? POLL_INTERVAL_MS);
      operation = yield* getTagOperation(operation.id);
    }
    return operation;
  });

const titles = {
  delete: { done: "Tag deleted", running: "Deleting tag…" },
  merge: { done: "Tags merged", running: "Merging tags…" },
  rename: { done: "Tag renamed", running: "Renaming tag…" },
} as const;

export const changeTagWithFeedback = (
  change: TagChange,
  onFinished: () => void,
  onStarted?: () => void,
) =>
  Effect.gen(function* () {
    const toast = yield* Effect.promise(() =>
      showToast({
        style: Toast.Style.Animated,
        title: titles[change.kind].running,
      }),
    );
    const outcome = yield* Effect.result(
      runTagOperation(change, { onStarted }),
    );
    if (Result.isSuccess(outcome)) {
      const operation = outcome.success;
      if (operation.status === "completed") {
        toast.style = Toast.Style.Success;
        toast.title = titles[change.kind].done;
        toast.message = `${operation.changed} card${operation.changed === 1 ? "" : "s"} updated`;
        onFinished();
        return true;
      }
      toast.style = Toast.Style.Failure;
      toast.title =
        operation.status === "failed"
          ? "Tag change failed"
          : "Still working on it";
      toast.message =
        operation.status === "failed"
          ? (operation.error ?? "Teak couldn't finish the change.")
          : "Teak is still updating your cards. Check back in a moment.";
      onFinished();
      return false;
    }
    const error = outcome.failure;
    const hint = getRecoveryHint(error);
    toast.style = Toast.Style.Failure;
    toast.title = "Couldn't change the tag";
    toast.message = hint
      ? `${getUserFacingErrorMessage(error)} ${hint}`
      : getUserFacingErrorMessage(error);
    return false;
  });
