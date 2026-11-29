import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  Form,
  Icon,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  showHUD,
  showToast,
} from "@raycast/api";
import { useForm } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { logout, unlockCommand, unlockSession } from "./pass-cli";
import { PassCliError } from "./types";

const TOO_MANY_CODES = "Too many wrong codes log you out of pass-cli.";

/** How a view loads again from the Session Locked screen. */
export interface ReloadOptions {
  /** The session was just unlocked: what the view already has can show at once, without asking pass-cli first. */
  isUnlocked?: boolean;
  /** The session was just logged out or ended: a view shown over another, such as an item's own view, closes too. */
  isLoggedOut?: boolean;
}

interface SessionLockedViewProps {
  /** Runs once unlocked, logged out, or for Check Again, while the screen is still shown. */
  reload: (options?: ReloadOptions) => void | Promise<void>;
  /** Only when shown over another view: as a command's first screen, it keeps the command's title. */
  navigationTitle?: string;
}

/**
 * The session has a lock code and is locked: Proton refuses every command until it's unlocked. On macOS the code is
 * typed here, and goes to pass-cli's own prompt; elsewhere, pass-cli can only get it in a terminal.
 */
export function SessionLockedView({ reload: reloadView, navigationTitle }: SessionLockedViewProps) {
  const [isBusy, setIsBusy] = useState(false);
  // An unlock or logout can end after the screen was closed, e.g. with Esc: it then changes no screen.
  const isOpen = useRef(true);
  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);
  const reload = async (options?: ReloadOptions) => {
    if (isOpen.current) await reloadView(options);
  };
  const { handleSubmit, itemProps, setValue } = useForm<{ code: string }>({
    initialValues: { code: "" },
    validation: { code: (value) => (value ? undefined : "Enter your lock code") },
    onSubmit: ({ code }) => unlock(code),
  });

  async function run(task: () => Promise<void>) {
    if (isBusy) return;
    setIsBusy(true);
    try {
      await task();
    } finally {
      setIsBusy(false);
    }
  }

  const unlock = (typed: string) =>
    run(async () => {
      // Whatever happens, the code doesn't stay on screen.
      setValue("code", "");
      const toast = await showToast({ style: Toast.Style.Animated, title: "Unlocking Session" });
      try {
        await unlockSession(typed);
        toast.style = Toast.Style.Success;
        toast.title = "Session Unlocked";
        await reload({ isUnlocked: true });
      } catch (error) {
        toast.style = Toast.Style.Failure;
        if (error instanceof PassCliError && error.type === "not_authenticated") {
          // E.g. after too many wrong codes: the login screen follows.
          toast.title = "Logged Out";
          toast.message = "pass-cli ended the session. Log in again.";
          await reload({ isLoggedOut: true });
          return;
        }
        toast.title = "Couldn't Unlock";
        toast.message = error instanceof Error ? error.message : String(error);
      }
    });

  const checkAgain = () => run(async () => reload());

  const logOut = () =>
    run(async () => {
      const confirmed = await confirmAlert({
        title: "Log Out of pass-cli?",
        message:
          "This removes the session from this computer, lock code included. pass-cli shares it with the terminal, so it will need a new login there too.",
        primaryAction: { title: "Log Out", style: Alert.ActionStyle.Destructive },
      });
      if (!confirmed) return;
      const toast = await showToast({ style: Toast.Style.Animated, title: "Logging Out" });
      try {
        // Ending a locked session on Proton's servers is refused: it's removed from this computer only.
        await logout(true);
        toast.style = Toast.Style.Success;
        toast.title = "Logged Out";
        await reload({ isLoggedOut: true });
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = "Couldn't Log Out";
        toast.message = error instanceof Error ? error.message : String(error);
      }
    });

  const checkAgainAction = (
    <Action
      title="Check Again"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={checkAgain}
    />
  );
  const logOutAction = <Action title="Logout" icon={Icon.Logout} style={Action.Style.Destructive} onAction={logOut} />;

  if (process.platform !== "darwin") {
    const copyCommand = async () => {
      await Clipboard.copy(await unlockCommand());
      await showHUD("Unlock Command Copied");
    };
    return (
      <List isLoading={isBusy}>
        <List.EmptyView
          icon={Icon.Lock}
          title="Session Locked"
          description={`Your pass-cli session is locked. Copy the unlock command, run it in PowerShell and enter your lock code there, then choose Check Again. ${TOO_MANY_CODES}`}
          actions={
            <ActionPanel>
              <Action title="Copy Unlock Command" icon={Icon.Clipboard} onAction={copyCommand} />
              {checkAgainAction}
              {logOutAction}
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <Form
      navigationTitle={navigationTitle}
      isLoading={isBusy}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Unlock Session" icon={Icon.LockUnlocked} onSubmit={handleSubmit} />
          {checkAgainAction}
          {logOutAction}
        </ActionPanel>
      }
    >
      <Form.Description
        title="Session Locked"
        text="Your pass-cli session is locked. Enter your lock code to unlock it."
      />
      <Form.PasswordField {...itemProps.code} title="Lock Code" placeholder="Enter your lock code" autoFocus />
      <Form.Description text={`${TOO_MANY_CODES} Forgot your code? Choose Logout in the Actions, then log in again.`} />
    </Form>
  );
}
