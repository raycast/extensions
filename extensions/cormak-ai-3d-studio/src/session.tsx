import { Action, ActionPanel, Detail, Icon, Keyboard } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useEffect, useState, type ReactNode } from "react";
import { api, signIn, signOut } from "./auth";
import { ApiError, cormakLink, message, type Account } from "./wire";

export const billing = cormakLink("/billing");
export const aiSettings = cormakLink("/settings");
export const help =
  "https://cormak.app/integrations/raycast?utm_source=raycast&utm_medium=extension&utm_campaign=cormak_ai_3d_studio";

export function useRemote<T, Args extends unknown[]>(
  load: (...args: Args) => Promise<T>,
  args: Args,
) {
  const { data, error, isLoading, revalidate } = usePromise(load, args, {
    // The command renders account, network, and stale-data errors in context.
    onError: () => undefined,
  });
  return { value: data, error, busy: isLoading, refresh: revalidate };
}

export function usePolling(
  refresh: () => unknown,
  enabled: boolean,
  busy: boolean,
) {
  useEffect(() => {
    if (!enabled || busy) return;
    const timer = setTimeout(() => void refresh(), 12_000);
    return () => clearTimeout(timer);
  }, [refresh, enabled, busy]);
}

export function Refresh({ onAction }: { onAction: () => void }) {
  return (
    <Action
      title="Refresh"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={onAction}
    />
  );
}

export function AccountActions() {
  return (
    <>
      <Action.OpenInBrowser title="Buy Credits" url={billing} />
      <Action.OpenInBrowser title="Open Cormak Settings" url={aiSettings} />
      <Action.OpenInBrowser title="Open Integration Guide" url={help} />
    </>
  );
}

export async function report(error: unknown) {
  await showFailureToast(new Error(message(error)), { title: "Cormak" });
}

export function Session({
  children,
}: {
  children: (
    account: Account,
    refresh: () => void,
    logout: () => Promise<void>,
  ) => ReactNode;
}) {
  const state = useRemote(() => api<Account>("account"), []);
  const [changing, setChanging] = useState(false);
  const [loginError, setLoginError] = useState("");
  const connect = async (signup: boolean) => {
    if (changing) return;
    setChanging(true);
    setLoginError("");
    try {
      await signIn(signup);
      state.refresh();
    } catch (error) {
      setLoginError(message(error));
    } finally {
      setChanging(false);
    }
  };
  const logout = async () => {
    try {
      await signOut();
      state.refresh();
    } catch (error) {
      await report(error);
    }
  };
  if (state.error instanceof ApiError && state.error.status === 401) {
    return (
      <Detail
        isLoading={changing}
        markdown={[
          "# Connect to Cormak",
          "Sign in in your browser to generate models, check your credits, and access your downloads in Raycast.",
          "Installation is free. Cloud generation requires purchased Cormak AI credits. You see the price before starting a job.",
          loginError,
        ]
          .filter(Boolean)
          .join("\n\n")}
        actions={
          <ActionPanel>
            <Action
              title="Sign in to Cormak"
              icon={Icon.Person}
              onAction={() => connect(false)}
            />
            <Action
              title="Create Cormak Account"
              icon={Icon.Person}
              onAction={() => connect(true)}
            />
            <Action.OpenInBrowser title="Open Integration Guide" url={help} />
          </ActionPanel>
        }
      />
    );
  }
  if (state.error || !state.value) {
    return (
      <Detail
        isLoading={state.busy}
        markdown={state.error ? message(state.error) : "# Connecting to Cormak"}
        actions={
          <ActionPanel>
            <Refresh onAction={state.refresh} />
            <AccountActions />
          </ActionPanel>
        }
      />
    );
  }
  return children(state.value, state.refresh, logout);
}
