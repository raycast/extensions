// What Kern's two widgets share: loading for the signed-in account without ever asking to sign in, the words for an empty
// card, and the card's own actions. Raycast draws the cards; its rules are at developers.raycast.com/widgets/lifecycle.
import { Action, ActionPanel, Color, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { useCachedPromise, usePromise } from "@raycast/utils";
import { useEffect } from "react";

import { onChange } from "../changes";
import { AccountChanged, SignedOut, asAccount, storedAccount } from "../kern";

export interface Loaded<T> {
  data: T | undefined;
  isLoading: boolean;
  signedOut: boolean;
  error: Error | undefined;
  reload: () => Promise<unknown>;
}

/** Loads one widget's data, its saved copy first. `name` keeps the widgets' saved copies apart, as the account does. Loads
 *  again when another widget or command changed something in Kern, or signed in or out. */
export function useKern<T>(name: string, load: () => Promise<T>): Loaded<T> {
  const account = usePromise(storedAccount, [], { onError: () => undefined });
  const uid = account.data ?? "";
  const { data, error, isLoading, revalidate } = useCachedPromise(
    (key: { uid: string; widget: string }) => asAccount(key.uid, load),
    [{ uid, widget: name }],
    {
      execute: uid !== "",
      // the sign-in on this Mac is gone or another one: read it again, so the first account's tasks leave the card
      onError: (e) => {
        if (e instanceof AccountChanged || e instanceof SignedOut) void account.revalidate();
      },
    },
  );
  const reload = () => Promise.all([account.revalidate(), uid ? revalidate() : undefined]);

  useEffect(() => onChange(() => void reload()), [uid]);

  const failed = account.error ?? (uid ? error : undefined);
  return {
    data: uid ? data : undefined,
    // Raycast saves the first card that isn't loading, so "nothing yet" must never look finished
    isLoading: account.isLoading || (uid !== "" && (isLoading || (data === undefined && !failed))),
    signedOut: !account.isLoading && !account.error && uid === "",
    error: failed,
    reload,
  };
}

/** The words on a card with nothing to show: why, or `nothing` when that's simply how the day is. */
export function emptyState(kern: Loaded<unknown>, nothing: string): Widget.EmptyState.Props {
  if (kern.signedOut) return { title: "Signed out", subtitle: "Sign in to see your tasks" };
  if (kern.error && kern.data === undefined)
    // nothing answered: a TypeError is no internet, or a VPN's ad blocker that hides Kern's address; a timeout, a stalled line
    return kern.error instanceof TypeError || kern.error.name === "TimeoutError"
      ? { title: "Can't reach Kern", subtitle: "Check your internet or VPN" }
      : { title: "Couldn't load your tasks", subtitle: "Try again in a moment" };
  return { title: nothing };
}

/** The card's actions; Enter runs the first. */
export function CardActions(props: { kern: Loaded<unknown> }) {
  const { kern } = props;
  if (kern.signedOut)
    return (
      <ActionPanel>
        <Action
          title="Sign in to Kern"
          icon={Icon.Person}
          onAction={() => launchCommand({ name: "sign-in", type: LaunchType.UserInitiated })}
        />
      </ActionPanel>
    );
  const failed = kern.error !== undefined && kern.data === undefined;
  const refresh = (
    <Action
      title={failed ? "Try Again" : "Refresh"}
      icon={Icon.ArrowClockwise}
      onAction={async () => {
        await kern.reload();
      }}
    />
  );
  return (
    <ActionPanel>
      {failed && refresh}
      <Action
        title="Open Today"
        icon={{ source: "kern-today.svg", tintColor: Color.Yellow }}
        onAction={() => launchCommand({ name: "today", type: LaunchType.UserInitiated })}
      />
      {!failed && refresh}
    </ActionPanel>
  );
}
