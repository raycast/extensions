import {
  Action,
  ActionPanel,
  Detail,
  Icon,
  showToast,
  Toast,
  Keyboard,
} from "@raycast/api";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { api, signIn, signOut } from "./auth";
import { ApiError, cormakLink, message, type Account } from "./wire";

export const billing = cormakLink("/billing");
export const aiSettings = cormakLink("/settings");
export const help =
  "https://cormak.app/integrations/raycast?utm_source=raycast&utm_medium=extension&utm_campaign=cormak_ai_3d_studio";

export function useRemote<T>(load: () => Promise<T>, polling = false) {
  const [value, setValue] = useState<T>();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const refresh = useCallback(() => setAttempt((previous) => previous + 1), []);
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    setBusy(true);
    async function run() {
      try {
        const next = await load();
        if (alive) {
          setValue(next);
          setError(undefined);
        }
      } catch (error) {
        if (alive) setError(error);
      } finally {
        if (alive) {
          setBusy(false);
          if (polling) timer = setTimeout(() => void run(), 12_000);
        }
      }
    }
    void run();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [attempt, load, polling]);
  return { value, error, busy, refresh };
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
  await showToast({
    style: Toast.Style.Failure,
    title: "Cormak",
    message: message(error),
  });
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
  const load = useCallback(() => api<Account>("account"), []);
  const state = useRemote(load);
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
