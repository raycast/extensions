import { useAtomSubscribe, useAtomValue } from "@effect/atom-react";
import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { Cause } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import { useRef, useState } from "react";
import { getUserFacingErrorMessage } from "../lib/api";
import { signInTeak } from "../lib/oauth";
import { SignInWithBrowserAction } from "./SignInWithBrowserAction";
import { hasSignedOutThisRun } from "./SignOutAction";

// Opening the view starts sign-in once; it stays settled while the view is
// up, so a failed sign-in waits for the person instead of opening again.
const signInAtom = Atom.make(signInTeak);
const notStarted = Atom.make(AsyncResult.initial<void, Error>());

interface SignInDetailProps {
  error?: string | null;
  onSignedIn?: () => void;
}

export function SignInDetail({ onSignedIn, error }: SignInDetailProps) {
  const [signedOut] = useState(hasSignedOutThisRun);
  const attempt = error || signedOut ? notStarted : signInAtom;
  const result = useAtomValue(attempt);
  const reported = useRef<unknown>(null);
  useAtomSubscribe(
    attempt,
    (settled) => {
      if (AsyncResult.isSuccess(settled) && reported.current !== settled) {
        reported.current = settled;
        onSignedIn?.();
      }
    },
    { immediate: true },
  );
  const signInError = AsyncResult.isFailure(result)
    ? getUserFacingErrorMessage(Cause.squash(result.cause))
    : null;
  const isSigningIn = attempt === signInAtom && !signInError;

  if (error) {
    return (
      <Detail
        actions={
          <ActionPanel>
            <Action
              icon={Icon.ArrowClockwise}
              onAction={onSignedIn}
              title="Retry Connection"
            />
          </ActionPanel>
        }
        markdown={`## Connection unavailable\n\n${error}`}
      />
    );
  }

  if (isSigningIn) {
    return <Detail isLoading markdown="" />;
  }

  let status = "Sign-in didn't finish.";
  if (signInError) {
    status = `Sign-in didn't finish: ${signInError}`;
  } else if (signedOut) {
    status = "You're signed out.";
  }

  return (
    <Detail
      actions={
        <ActionPanel>
          <SignInWithBrowserAction onSignedIn={onSignedIn} />
        </ActionPanel>
      }
      markdown={[
        "## Sign in to Teak",
        "",
        status,
        "",
        "Press **Enter** to sign in with your browser.",
      ].join("\n")}
    />
  );
}
