import {
  Action,
  ActionPanel,
  Icon,
  launchCommand,
  LaunchType,
} from "@raycast/api";
import { useEffect, useState } from "react";
import { APP_URL, FupiError, setToken } from "./api";
import { authorize, storedToken, usesSignIn } from "./auth";

export type SessionState = "loading" | "signed-out" | "ready";

/**
 * Sign-in for widgets. A widget runs without the person asking, so it may only
 * use a saved sign-in (or the API key) on its own; signing in for the first
 * time has to come from an action, which signIn() is for.
 */
export function useFupiSession() {
  const [state, setState] = useState<SessionState>("loading");

  useEffect(() => {
    storedToken()
      .then((token) => {
        if (!token) return setState("signed-out");
        setToken(token, usesSignIn() ? "oauth" : "personal");
        setState("ready");
      })
      .catch(() => setState("signed-out"));
  }, []);

  async function signIn() {
    setToken(await authorize(), "oauth");
    setState("ready");
  }

  return { state, signIn, signedOut: () => setState("signed-out") };
}

/** What to say under an error: Fupi's own message, or a likely cause when Fupi
 * never answered. */
export const errorHint = (e: unknown) =>
  e instanceof FupiError ? e.message : "Check your connection and reload";

/** True when an error means the sign-in or API key no longer works. */
export const isSignedOutError = (e: unknown) =>
  e instanceof FupiError && e.code === "unauthorized";

export function SignInAction(props: { onSignIn: () => Promise<void> }) {
  return (
    <Action
      title="Sign in to Fupi"
      icon={Icon.Person}
      onAction={props.onSignIn}
    />
  );
}

/** Card actions every Fupi widget offers, after its own. */
export function CommonActions() {
  return (
    <ActionPanel.Section>
      <Action
        title="Shorten Link"
        icon={Icon.Link}
        onAction={() =>
          launchCommand({
            name: "shorten-link",
            type: LaunchType.UserInitiated,
          })
        }
      />
      <Action
        title="Search Links"
        icon={Icon.MagnifyingGlass}
        onAction={() =>
          launchCommand({
            name: "search-links",
            type: LaunchType.UserInitiated,
          })
        }
      />
      <Action.OpenInBrowser title="Open Fupi" url={APP_URL} />
    </ActionPanel.Section>
  );
}
