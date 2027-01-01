import { Alert, confirmAlert, Icon, showToast, Toast } from "@raycast/api";
import { Effect, Result } from "effect";
import {
  permanentlyDeleteCard,
  RaycastApiError,
  type RaycastCard,
  restoreCard,
  runTeak,
  softDeleteCard,
} from "./api";

import { failureMessage } from "./cardActions";
import { currentAccount } from "./oauth";

const isGone = (error: unknown) =>
  error instanceof RaycastApiError && error.code === "NOT_FOUND";

export const moveCardToTrash = (
  card: RaycastCard,
  handlers: {
    onRemoved: (cardId: string) => void;
    onRestored: (card: RaycastCard) => void;
  },
) =>
  Effect.gen(function* () {
    const startedIn = currentAccount();
    handlers.onRemoved(card.id);
    const toast = yield* Effect.promise(() =>
      showToast({
        style: Toast.Style.Animated,
        title: "Moving to Trash…",
      }),
    );
    const outcome = yield* Effect.result(softDeleteCard(card.id));
    if (Result.isFailure(outcome)) {
      const error = outcome.failure;
      if (isGone(error)) {
        toast.style = Toast.Style.Success;
        toast.title = "Card already removed";
        return true;
      }
      handlers.onRestored(card);
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't move to Trash";
      toast.message = failureMessage(error);
      return false;
    }
    toast.style = Toast.Style.Success;
    toast.title = "Moved to Trash";
    toast.primaryAction = {
      title: "Undo",
      shortcut: { modifiers: ["cmd"], key: "z" },
      onAction: (current) =>
        runTeak(
          Effect.gen(function* () {
            void current.hide();
            const outcome = yield* Effect.result(restoreCard(card.id));
            if (Result.isFailure(outcome)) {
              const error = outcome.failure;
              yield* Effect.promise(() =>
                showToast({
                  style: Toast.Style.Failure,
                  title: "Couldn't restore",
                  message: failureMessage(error),
                }),
              );
              return;
            }
            handlers.onRestored(card);
            yield* Effect.promise(() =>
              showToast({ style: Toast.Style.Success, title: "Restored" }),
            );
          }),
          "interactive",
          startedIn,
        ),
    };
    return true;
  });

export const restoreFromTrash = (
  card: RaycastCard,
  onRestored: (cardId: string) => void,
) =>
  Effect.gen(function* () {
    const toast = yield* Effect.promise(() =>
      showToast({
        style: Toast.Style.Animated,
        title: "Restoring…",
      }),
    );
    const outcome = yield* Effect.result(restoreCard(card.id));
    if (Result.isSuccess(outcome)) {
      onRestored(card.id);
      toast.style = Toast.Style.Success;
      toast.title = "Restored";
      return true;
    }
    const error = outcome.failure;
    toast.style = Toast.Style.Failure;
    toast.title = "Couldn't restore";
    toast.message = failureMessage(error);
    return false;
  });

export const deleteCardForever = (
  card: RaycastCard,
  onDeleted: (cardId: string) => void,
) =>
  Effect.gen(function* () {
    const confirmed = yield* Effect.promise(() =>
      confirmAlert({
        icon: Icon.Trash,
        message: "This removes the card and its files. You can't undo it.",
        primaryAction: {
          style: Alert.ActionStyle.Destructive,
          title: "Delete",
        },
        title: "Delete Forever?",
      }),
    );
    if (!confirmed) {
      return false;
    }
    const toast = yield* Effect.promise(() =>
      showToast({
        style: Toast.Style.Animated,
        title: "Deleting…",
      }),
    );
    const outcome = yield* Effect.result(permanentlyDeleteCard(card.id));
    if (Result.isFailure(outcome)) {
      const error = outcome.failure;
      if (!isGone(error)) {
        toast.style = Toast.Style.Failure;
        toast.title = "Couldn't delete";
        toast.message = failureMessage(error);
        return false;
      }
    }
    onDeleted(card.id);
    toast.style = Toast.Style.Success;
    toast.title = "Deleted forever";
    return true;
  });
