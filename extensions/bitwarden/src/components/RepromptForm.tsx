import { Action, ActionPanel, Form, getPreferenceValues, Icon } from "@raycast/api";
import { useState } from "react";
import { platform } from "~/utils/platform";

export type RepromptFormProps = {
  description: string;
  onConfirm: (password: string) => void;
};

const RepromptForm = (props: RepromptFormProps) => {
  const { description, onConfirm } = props;
  const { biometricUnlock: biometricUnlockPreference } = getPreferenceValues<AllPreferences>();
  const biometricsAvailable = !!biometricUnlockPreference && platform === "macos";

  const [password, setPassword] = useState("");

  function onSubmit(values: { password: string }) {
    onConfirm(values.password);
  }

  // Same pattern as the unlock form: an empty password means "verify with Touch ID",
  // a typed password submits directly, ⌘↵ always offers Touch ID.
  const biometricPrimary = biometricsAvailable && password.length === 0;

  return (
    <Form
      navigationTitle="Confirmation Required"
      actions={
        <ActionPanel>
          {biometricPrimary ? (
            <Action
              icon={Icon.Fingerprint}
              title="Confirm with Touch ID"
              onAction={() => onConfirm("")}
              shortcut={{ key: "return", modifiers: [] }}
            />
          ) : (
            <Action.SubmitForm title="Confirm" onSubmit={onSubmit} shortcut={{ key: "return", modifiers: [] }} />
          )}
          {biometricsAvailable && !biometricPrimary && (
            <Action
              icon={Icon.Fingerprint}
              title="Confirm with Touch ID"
              onAction={() => onConfirm("")}
              shortcut={{ key: "return", modifiers: ["cmd"] }}
            />
          )}
        </ActionPanel>
      }
    >
      <Form.Description title="Confirmation Required for" text={description} />
      <Form.PasswordField autoFocus id="password" title="Master Password" value={password} onChange={setPassword} />
      {biometricsAvailable && (
        <Form.Description
          title=""
          text={
            password.length === 0
              ? `Press ↵ to confirm with Touch ID, or type the master password${
                  platform === "macos" ? " (⌘↵ for Touch ID)" : ""
                }`
              : `Press ↵ to confirm${platform === "macos" ? ", or ⌘↵ for Touch ID" : ""}`
          }
        />
      )}
    </Form>
  );
};

export default RepromptForm;
