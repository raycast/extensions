import { Action, Icon, showToast, Toast } from "@raycast/api";
import { Effect, Result } from "effect";
import { signOutTeak } from "../lib/oauth";

// Raycast runs each command fresh, so this lasts until the command closes.
let signedOutThisRun = false;

export const hasSignedOutThisRun = () => signedOutThisRun;

interface SignOutActionProps {
  beforeSignOut?: () => Effect.Effect<unknown>;
  onSignedOut?: () => void;
}

export function SignOutAction({
  beforeSignOut,
  onSignedOut,
}: SignOutActionProps) {
  return (
    <Action
      icon={Icon.Logout}
      onAction={() =>
        Effect.runPromise(
          Effect.gen(function* () {
            const outcome = yield* Effect.result(
              beforeSignOut
                ? Effect.andThen(beforeSignOut(), signOutTeak)
                : signOutTeak,
            );
            if (Result.isFailure(outcome)) {
              const error = outcome.failure;
              yield* Effect.promise(() =>
                showToast({
                  style: Toast.Style.Failure,
                  title: "Could not sign out of Teak",
                  message:
                    error instanceof Error ? error.message : "Try again.",
                }),
              );
              return;
            }
            const result = outcome.success;
            signedOutThisRun = true;
            yield* Effect.promise(() =>
              showToast({
                style: Toast.Style.Success,
                title:
                  result === "signed-out-here"
                    ? "Signed out on this Mac"
                    : "Signed out of Teak",
                ...(result === "signed-out-here"
                  ? { message: "Other installations may still be connected." }
                  : {}),
              }),
            );
            onSignedOut?.();
          }),
        )
      }
      shortcut={{ key: "x", modifiers: ["cmd", "shift"] }}
      style={Action.Style.Destructive}
      title="Sign Out"
    />
  );
}
