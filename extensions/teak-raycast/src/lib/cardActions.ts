import { showToast, Toast } from "@raycast/api";
import { Effect, Result } from "effect";
import {
  getRecoveryHint,
  getUserFacingErrorMessage,
  type RaycastCard,
  refreshCard,
  runTeak,
  setCardArchived,
  setCardDone,
} from "./api";
import { doneToastTitle } from "./doneStates";
import { currentAccount } from "./oauth";

export const failureMessage = (error: unknown): string => {
  const hint = getRecoveryHint(error);
  return hint
    ? `${getUserFacingErrorMessage(error)} ${hint}`
    : getUserFacingErrorMessage(error);
};

const changeArchive = (
  card: RaycastCard,
  archived: boolean,
  onUpdated: (card: RaycastCard) => void,
) => {
  const startedIn = currentAccount();
  return runTeak(
    Effect.gen(function* () {
      const toast = yield* Effect.promise(() =>
        showToast({
          style: Toast.Style.Animated,
          title: archived ? "Archiving…" : "Unarchiving…",
        }),
      );
      const outcome = yield* Effect.result(setCardArchived(card.id, archived));
      if (Result.isFailure(outcome)) {
        toast.style = Toast.Style.Failure;
        toast.title = archived ? "Couldn't archive" : "Couldn't unarchive";
        toast.message = failureMessage(outcome.failure);
        return false;
      }
      onUpdated(outcome.success);
      toast.style = Toast.Style.Success;
      toast.title = archived ? "Archived" : "Unarchived";
      if (archived) {
        toast.primaryAction = {
          title: "Undo",
          shortcut: { modifiers: ["cmd"], key: "z" },
          onAction: (current) =>
            runTeak(
              Effect.gen(function* () {
                void current.hide();
                const restored = yield* Effect.result(
                  setCardArchived(card.id, false),
                );
                if (Result.isFailure(restored)) {
                  yield* Effect.promise(() =>
                    showToast({
                      style: Toast.Style.Failure,
                      title: "Couldn't unarchive",
                      message: failureMessage(restored.failure),
                    }),
                  );
                  return;
                }
                onUpdated(restored.success);
                yield* Effect.promise(() =>
                  showToast({
                    style: Toast.Style.Success,
                    title: "Unarchived",
                  }),
                );
              }),
              "interactive",
              startedIn,
            ),
        };
      }
      return true;
    }),
    "interactive",
  );
};
export const archiveCard = (
  card: RaycastCard,
  onUpdated: (card: RaycastCard) => void,
) => changeArchive(card, true, onUpdated);
export const unarchiveCard = (
  card: RaycastCard,
  onUpdated: (card: RaycastCard) => void,
) => changeArchive(card, false, onUpdated);
export const toggleCardDone = (
  card: RaycastCard,
  done: boolean,
  onUpdated: (card: RaycastCard) => void,
) =>
  runTeak(
    Effect.gen(function* () {
      const toast = yield* Effect.promise(() =>
        showToast({
          style: Toast.Style.Animated,
          title: "Updating…",
        }),
      );
      const outcome = yield* Effect.result(setCardDone(card.id, done));
      if (Result.isSuccess(outcome)) {
        const updated = outcome.success;
        onUpdated(updated);
        toast.style = Toast.Style.Success;
        toast.title = doneToastTitle(updated);
        return true;
      }
      const error = outcome.failure;
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't update";
      toast.message = failureMessage(error);
      return false;
    }),
    "interactive",
  );

export const refreshCardDetails = (card: RaycastCard) =>
  runTeak(
    Effect.gen(function* () {
      const toast = yield* Effect.promise(() =>
        showToast({
          style: Toast.Style.Animated,
          title: "Refreshing…",
        }),
      );
      const outcome = yield* Effect.result(refreshCard(card.id));
      if (Result.isSuccess(outcome)) {
        toast.style = Toast.Style.Success;
        toast.title = "Refreshing details";
        toast.message = "The summary, tags and preview update in a moment.";
      } else {
        const error = outcome.failure;
        toast.style = Toast.Style.Failure;
        toast.title = "Couldn't refresh";
        toast.message = failureMessage(error);
      }
    }),
    "interactive",
  );
