import { Action, Icon, showToast, Toast } from "@raycast/api";
import { Effect, Result } from "effect";
import { getUserFacingErrorMessage } from "../lib/api";
import { signInTeak } from "../lib/oauth";

interface SignInWithBrowserActionProps {
  onSignedIn?: () => void;
}

export function SignInWithBrowserAction({
  onSignedIn,
}: SignInWithBrowserActionProps) {
  return (
    <Action
      icon={Icon.Globe}
      onAction={() =>
        Effect.runPromise(
          Effect.gen(function* () {
            const outcome = yield* Effect.result(signInTeak);
            if (Result.isSuccess(outcome)) {
              onSignedIn?.();
            } else {
              const error = outcome.failure;
              yield* Effect.promise(() =>
                showToast({
                  style: Toast.Style.Failure,
                  title: "Sign-in failed",
                  message: getUserFacingErrorMessage(error),
                }),
              );
            }
          }),
        )
      }
      title="Sign in with Browser"
    />
  );
}
