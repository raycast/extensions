import { Action, ActionPanel, Form, Icon, openExtensionPreferences, showToast, Toast, Keyboard } from "@raycast/api";
import { useState } from "react";
import type { NordPassClient } from "../lib/nordpass-client";
import { openTerminalCommand } from "../lib/terminal";
import { NordPassCliError } from "../lib/types";

interface UnlockVaultFormProps {
  client: NordPassClient;
  cliPath: string;
  email: string | null;
  onUnlocked: () => void;
  onRefreshStatus: () => void;
}

export function UnlockVaultForm({ client, cliPath, email, onUnlocked, onRefreshStatus }: UnlockVaultFormProps) {
  const [password, setPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | undefined>();
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit() {
    if (isSubmitting) {
      return;
    }
    if (!password) {
      setPasswordError("Enter your Master Password");
      return;
    }

    setPasswordError(undefined);
    setIsSubmitting(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Unlocking NordPass vault..." });

    try {
      await client.unlock(password);
      setPassword("");
      toast.style = Toast.Style.Success;
      toast.title = "Vault unlocked";
      onUnlocked();
    } catch (error) {
      setPassword("");
      if (error instanceof NordPassCliError && error.code === "INVALID_PASSWORD") {
        setPasswordError("Incorrect Master Password");
        toast.style = Toast.Style.Failure;
        toast.title = "Incorrect Master Password";
        toast.message = "Please try again.";
      } else {
        toast.style = Toast.Style.Failure;
        toast.title = "Failed to unlock vault";
        toast.message = error instanceof Error ? error.message : String(error);
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Form
      isLoading={isSubmitting}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Unlock Vault" icon={Icon.LockUnlocked} onSubmit={handleSubmit} />
          <Action
            title="Refresh Status"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={onRefreshStatus}
          />
          <Action
            title="Sign in with Different Account"
            icon={Icon.Terminal}
            onAction={async () => {
              try {
                await openTerminalCommand([cliPath, "signin", "--force"], { closeOnExit: true });
                await showToast({
                  style: Toast.Style.Success,
                  title: "Opened Terminal for sign-in",
                  message: "Clear or update Account Email in Preferences if switching accounts.",
                });
              } catch (error) {
                await showToast({
                  style: Toast.Style.Failure,
                  title: "Could not open Terminal",
                  message: error instanceof Error ? error.message : String(error),
                });
              }
            }}
          />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    >
      <Form.Description
        title="NordPass Vault Locked"
        text={
          email
            ? `Enter the Master Password for ${email}. It is piped directly to np unlock --password-stdin and never stored.`
            : "Enter your NordPass Master Password. It is piped directly to np unlock --password-stdin and never stored."
        }
      />
      <Form.PasswordField
        id="masterPassword"
        title="Master Password"
        placeholder="Enter Master Password"
        value={password}
        error={passwordError}
        onChange={(value) => {
          setPassword(value);
          if (passwordError) {
            setPasswordError(undefined);
          }
        }}
        autoFocus
      />
    </Form>
  );
}
