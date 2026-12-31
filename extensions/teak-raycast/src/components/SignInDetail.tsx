import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { getUserFacingErrorMessage } from "../lib/api";
import { authorizeTeak } from "../lib/oauth";
import { SignInWithBrowserAction } from "./SignInWithBrowserAction";
import { hasSignedOutThisRun } from "./SignOutAction";

interface SignInDetailProps {
  error?: string | null;
  onSignedIn?: () => void;
}

export function SignInDetail({ onSignedIn, error }: SignInDetailProps) {
  const [signInError, setSignInError] = useState<string | null>(null);
  const [signedOut] = useState(hasSignedOutThisRun);
  const [isSigningIn, setIsSigningIn] = useState(!(error || signedOut));
  const started = useRef(false);

  useEffect(() => {
    if (error || signedOut || started.current) {
      return;
    }
    started.current = true;
    authorizeTeak()
      .then(() => onSignedIn?.())
      .catch((authorizeError) => {
        setSignInError(getUserFacingErrorMessage(authorizeError));
        setIsSigningIn(false);
      });
  }, [error, onSignedIn, signedOut]);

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
