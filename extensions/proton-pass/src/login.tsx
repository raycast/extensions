import { List, ActionPanel, Action, Alert, Icon, confirmAlert, showToast, Toast } from "@raycast/api";
import { useState, useEffect } from "react";
import { SessionLock, getSessionLock, logout } from "./lib/pass-cli";
import { CliPathErrorType, PassCliError, PROTON_PASS_CLI_DOCS } from "./lib/types";
import { ChangeLockCodeView, ChangeLockDelayView, CreateLockView, RemoveLockView } from "./lib/lock-delay-view";
import { LoginScreen, useBrowserLogin } from "./lib/login-view";
import { platformShortcut } from "./lib/shortcuts";
import { CliPathErrorView } from "./lib/error-views";

type AuthState = "loading" | CliPathErrorType | "not-authenticated" | "authenticated";

export default function Command() {
  const [authState, setAuthState] = useState<AuthState>("loading");
  const [lock, setLock] = useState<SessionLock>({ hasLock: false });

  async function verifyAuth() {
    try {
      setLock(await getSessionLock());
      setAuthState("authenticated");
    } catch (error) {
      if (error instanceof PassCliError) {
        if (PassCliError.isCliPath(error.type)) {
          setAuthState(error.type);
          return;
        }
        if (error.type === "not_authenticated") {
          setAuthState("not-authenticated");
          return;
        }
      }
      await showToast({
        style: Toast.Style.Failure,
        title: "Error checking authentication status",
        message: error instanceof Error ? error.message : String(error),
      });
      setAuthState("not-authenticated");
    }
  }

  /** After a lock change: without `known`, pass-cli is asked, and the menu stays as it is when it can't tell. */
  async function updateLock(known?: SessionLock) {
    try {
      setLock(known ?? (await getSessionLock()));
    } catch (error) {
      if (error instanceof PassCliError && error.type === "not_authenticated") showLogin();
    }
  }

  function showLogin() {
    login.reset();
    setAuthState("not-authenticated");
  }

  function checkAgain() {
    setAuthState("loading");
    void verifyAuth();
  }

  const login = useBrowserLogin(checkAgain);

  /** `whenDone` runs once logged out: a lock screen closes then. */
  async function logOut(force = false, whenDone?: () => void) {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Logging Out" });
    try {
      await logout(force);
      toast.style = Toast.Style.Success;
      toast.title = "Logged Out";
      showLogin();
      whenDone?.();
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't Log Out";
      toast.message = error instanceof Error ? error.message : String(error);
      // Ending the session on Proton's servers can fail, e.g. offline: removing it from this computer still works.
      if (!force) toast.primaryAction = { title: "Force Logout", onAction: () => void logOut(true, whenDone) };
    }
  }

  async function confirmLogOut(whenDone?: () => void) {
    const confirmed = await confirmAlert({
      title: "Log Out of Proton Pass?",
      message: "pass-cli shares the session with the terminal, so it will need a new login there too.",
      primaryAction: { title: "Log Out", style: Alert.ActionStyle.Destructive },
    });
    if (confirmed) await logOut(false, whenDone);
  }

  useEffect(() => {
    verifyAuth();
  }, []);

  // A login in progress comes first.
  if (login.status.state === "waiting") {
    return <LoginScreen login={login} onCheckAgain={checkAgain} />;
  }

  if (authState === "loading") {
    return <List isLoading={true} />;
  }

  if (PassCliError.isCliPath(authState)) {
    return <CliPathErrorView errorType={authState} />;
  }

  if (authState === "not-authenticated") {
    return <LoginScreen login={login} onCheckAgain={checkAgain} />;
  }

  // Logout is the way out of a forgotten lock code, so the screens that ask for it offer it too.
  const lockProps = { onChanged: updateLock, onLoggedOut: showLogin, logOut: confirmLogOut };

  return (
    <List>
      <List.EmptyView
        icon={Icon.CheckCircle}
        title="You're Logged In"
        description="You are successfully authenticated with Proton Pass. You can now use other commands to search and manage your vaults."
        actions={
          <ActionPanel>
            {lock.hasLock ? (
              <>
                <Action.Push
                  title="Change Lock Delay"
                  icon={Icon.Clock}
                  target={<ChangeLockDelayView lockAfterSeconds={lock.lockAfterSeconds} {...lockProps} />}
                />
                <Action.Push
                  title="Change Lock Code"
                  icon={Icon.Key}
                  target={<ChangeLockCodeView lockAfterSeconds={lock.lockAfterSeconds} {...lockProps} />}
                />
                <Action.Push title="Remove Lock" icon={Icon.LockDisabled} target={<RemoveLockView {...lockProps} />} />
              </>
            ) : (
              <Action.Push
                title="Create Lock"
                icon={Icon.Lock}
                target={<CreateLockView onChanged={updateLock} onLoggedOut={showLogin} />}
              />
            )}
            {/* Logging in again is only needed after logging out, to change accounts for instance. */}
            <Action
              title="Logout"
              icon={Icon.Logout}
              style={Action.Style.Destructive}
              onAction={() => confirmLogOut()}
            />
            <Action.OpenInBrowser
              title="View CLI Documentation"
              url={PROTON_PASS_CLI_DOCS}
              icon={Icon.Globe}
              shortcut={platformShortcut(["cmd"], "d")}
            />
          </ActionPanel>
        }
      />
    </List>
  );
}
