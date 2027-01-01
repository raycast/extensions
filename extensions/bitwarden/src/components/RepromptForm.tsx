import { Action, ActionPanel, Form, Icon } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { captureException } from "~/utils/development";
import { platform } from "~/utils/platform";
import { isBiometricUnlockAvailable } from "~/utils/preferences";

export type RepromptFormProps = {
  description: string;
  onConfirm: (password: string, isActive?: () => boolean) => void | Promise<void>;
};

const RepromptForm = (props: RepromptFormProps) => {
  const { description, onConfirm } = props;
  const biometricsAvailable = isBiometricUnlockAvailable();
  const isMountedRef = useRef(true);

  const [isLoading, setIsLoading] = useState(false);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Same pattern as the unlock form: no actions while verifying, so a stray ↵ can't
  // trigger a second verification while the CLI is still running.
  async function handleConfirm(password: string) {
    const isActive = () => isMountedRef.current;
    setIsLoading(true);
    try {
      await onConfirm(password, isActive);
    } catch (error) {
      captureException("Failed to confirm master password", error);
      if (isActive()) await showFailureToast(error, { title: "Confirmation failed" });
    } finally {
      if (isActive()) setIsLoading(false);
    }
  }

  // Same pattern as the unlock form: an empty password means "verify with Touch ID",
  // a typed password submits directly, ⌘↵ always offers Touch ID.
  const biometricPrimary = biometricsAvailable && password.length === 0;

  let PasswordField = Form.PasswordField;
  let passwordFieldId = "password";
  if (showPassword) {
    PasswordField = Form.TextField;
    passwordFieldId = "plainPassword";
  }

  return (
    <Form
      navigationTitle="Confirmation Required"
      actions={
        // No actions while verifying, so a stray ↵ can't trigger a second verification
        // while the CLI is still running. The field itself stays mounted: unmounting it
        // (like the unlock form does) drops input focus and makes Raycast hide as soon
        // as the system Touch ID dialog takes focus.
        isLoading ? undefined : (
          <ActionPanel>
            {biometricPrimary ? (
              <Action
                icon={Icon.Fingerprint}
                title="Confirm with Touch ID"
                onAction={() => handleConfirm("")}
                shortcut={{ key: "return", modifiers: [] }}
              />
            ) : (
              <Action.SubmitForm
                icon={Icon.LockUnlocked}
                title="Confirm"
                // Submit the controlled state, not the form values: the field id swaps to
                // `plainPassword` when the password is visible, so `values.password`
                // would be undefined.
                onSubmit={() => handleConfirm(password)}
                shortcut={{ key: "return", modifiers: [] }}
              />
            )}
            {biometricsAvailable && !biometricPrimary && (
              <Action
                icon={Icon.Fingerprint}
                title="Confirm with Touch ID"
                onAction={() => handleConfirm("")}
                shortcut={{
                  macOS: { key: "return", modifiers: ["cmd"] },
                  Windows: { key: "return", modifiers: ["ctrl"] },
                }}
              />
            )}
            <Action
              icon={showPassword ? Icon.EyeDisabled : Icon.Eye}
              title={showPassword ? "Hide Password" : "Show Password"}
              onAction={() => setShowPassword((prev) => !prev)}
              shortcut={{ macOS: { key: "e", modifiers: ["opt"] }, Windows: { key: "e", modifiers: ["alt"] } }}
            />
          </ActionPanel>
        )
      }
    >
      <Form.Description title="Confirmation Required for" text={description} />
      <PasswordField
        autoFocus
        id={passwordFieldId}
        title="Master Password"
        value={password}
        onChange={setPassword}
        ref={(field) => field?.focus()}
      />
      <Form.Description
        title=""
        text={
          isLoading
            ? "⏳ Verifying, please wait"
            : biometricsAvailable
            ? password.length === 0
              ? `Press ↵ to confirm with Touch ID, or type the master password${
                  platform === "macos" ? " (⌘↵ for Touch ID, ⌥E toggles visibility)" : ""
                }`
              : `Press ↵ to confirm${platform === "macos" ? ", or ⌘↵ for Touch ID, ⌥E toggles visibility" : ""}`
            : `Press ${platform === "macos" ? "⌥" : "Alt"}+E to ${showPassword ? "hide" : "show"} password`
        }
      />
    </Form>
  );
};

export default RepromptForm;
