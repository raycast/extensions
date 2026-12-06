import {
  Action,
  ActionPanel,
  Alert,
  Icon,
  List,
  confirmAlert,
  getPreferenceValues,
  openExtensionPreferences,
  popToRoot,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { ReactNode, useEffect, useState } from "react";
import { Session, clearSession, getSession, normalizeMobile, onSessionChange } from "../lib/session";
import { OtpForm } from "./OtpForm";

type Auth = { session: Session; logOut: () => Promise<void> };

// Views opened with Action.Push render in Raycast's own navigation stack, outside this component's
// React tree, so a React context doesn't reach them. The session is kept here instead.
// <Authenticated> only renders its children once a session exists, so any view reached from it has one.
let current: Session | undefined;

async function logOut() {
  await popToRoot({ clearSearchBar: true });
  await clearSession();
}

/** The logged-in session, for any view opened from inside <Authenticated>. */
export function useAuth(): Auth {
  const [session, setSession] = useState(current);
  // A cleared login (Log out, or an expired token) closes every pushed view: they sit outside <Authenticated>,
  // so they'd keep the old token. Back at the root, <Authenticated> shows the OTP form.
  useEffect(
    () =>
      onSessionChange((s) => {
        if (s) setSession(s);
        else void popToRoot({ clearSearchBar: true });
      }),
    [],
  );
  if (!session) throw new Error("Not logged in");
  return { session, logOut };
}

/** The stored login, unless the number in preferences changed: then the old login belongs to someone else. */
async function loadSession(mobile: string | undefined): Promise<Session | undefined> {
  let s = await getSession();
  if (s && mobile && normalizeMobile(s.mobile) !== mobile) {
    await clearSession();
    s = undefined;
  }
  current = s;
  return s;
}

/**
 * Wraps every command. The mobile number comes from Raycast's first-run preferences screen;
 * if there's no login for it yet, the command opens on the OTP form instead of a separate Log In command.
 */
export function Authenticated({ children }: { children: ReactNode }) {
  const mobile = normalizeMobile(getPreferenceValues<Preferences>().mobile);
  const { data: session, isLoading: loading, mutate } = usePromise(loadSession, [mobile]);

  // Logging in or out elsewhere (the OTP form, Log out, an expired token) updates the command at once.
  useEffect(
    () =>
      onSessionChange((s) => {
        current = s;
        void mutate(Promise.resolve(s), { optimisticUpdate: () => s, shouldRevalidateAfter: false });
      }),
    [],
  );

  if (!mobile) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Mobile}
          title="Check Your Mobile Number"
          description="Isthara needs the 10-digit Indian mobile number you use in the Isthara app."
          actions={
            <ActionPanel>
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      </List>
    );
  }
  if (loading) return <List isLoading />;
  if (!session)
    return (
      <OtpForm
        mobile={mobile}
        onLoggedIn={(s) => void mutate(Promise.resolve(s), { optimisticUpdate: () => s, shouldRevalidateAfter: false })}
      />
    );
  current = session;
  return <>{children}</>;
}

/** A Log Out action for any ActionPanel. Logging out returns the command to the OTP form. */
export function LogOutAction() {
  const { logOut } = useAuth();
  return (
    <Action
      title="Log out"
      icon={Icon.Logout}
      style={Action.Style.Destructive}
      onAction={async () => {
        const ok = await confirmAlert({
          title: "Log out of Isthara?",
          message: "Your cart stays on Isthara. You'll need a new OTP to log back in.",
          icon: Icon.Logout,
          primaryAction: { title: "Log out", style: Alert.ActionStyle.Destructive },
        });
        if (ok) await logOut();
      }}
    />
  );
}
