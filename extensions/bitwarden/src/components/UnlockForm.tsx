import { Action, ActionPanel, Clipboard, Form, getPreferenceValues, Icon, showToast, Toast } from "@raycast/api";
import { useState } from "react";
import { DebuggingBugReportingActionSection } from "~/components/actions";
import { LOCAL_STORAGE_KEY } from "~/constants/general";
import { useBitwarden } from "~/context/bitwarden";
import { treatError } from "~/utils/debug";
import { captureException } from "~/utils/development";
import { InvalidSessionTokenError, NotLoggedInError, getDisplayableErrorMessage } from "~/utils/errors";
import useVaultMessages from "~/utils/hooks/useVaultMessages";
import { useLocalStorageItem } from "~/utils/localstorage";
import { platform } from "~/utils/platform";
import { getLabelForTimeoutPreference } from "~/utils/preferences";

type UnlockFormProps = {
  pendingAction?: Promise<void>;
};

/** Form for unlocking or logging in to the Bitwarden vault. */
const UnlockForm = ({ pendingAction = Promise.resolve() }: UnlockFormProps) => {
  const bitwarden = useBitwarden();
  const { userMessage, serverMessage, shouldShowServer } = useVaultMessages();

  const [isLoading, setLoading] = useState(false);
  const [unlockError, setUnlockError] = useState<string>();
  const [showPassword, setShowPassword] = useState(false);
  const [password, setPassword] = useState("");
  const [lockReason, { remove: clearLockReason }] = useLocalStorageItem(LOCAL_STORAGE_KEY.VAULT_LOCK_REASON);

  async function onSubmit(args?: { retryInvalidSessionToken?: boolean }) {
    if (password.length === 0) return;

    try {
      if (!args?.retryInvalidSessionToken) {
        setLoading(true);
        setUnlockError(undefined);
      }

      await pendingAction;

      const toast = await showToast({
        title: args?.retryInvalidSessionToken ? "Clearing session and retrying..." : "Unlocking vault...",
        message: "Please wait",
        style: Toast.Style.Animated,
      });

      let { error: unlockError } = await bitwarden.unlock(password);
      if (unlockError instanceof NotLoggedInError) {
        try {
          toast.title = "Logging in...";
          const { error: loginError } = await bitwarden.login();
          if (loginError) throw loginError;
        } catch (error) {
          return handleUnlockError(error, {
            title: "Failed to log in",
            fallbackMessage: `Please check your ${shouldShowServer ? "Server URL, " : ""}API Key and Secret.`,
          });
        }

        toast.title = "Unlocking vault...";
        ({ error: unlockError } = await bitwarden.unlock(password));
      }

      if (unlockError) {
        if (unlockError instanceof InvalidSessionTokenError && !args?.retryInvalidSessionToken) {
          return await onSubmit({ retryInvalidSessionToken: true });
        }
        return handleUnlockError(unlockError, {
          title: "Failed to unlock vault",
          fallbackMessage: "Please check your credentials",
        });
      }

      toast.title = "Vault unlocked";
      toast.style = Toast.Style.Success;
      toast.message = undefined;

      await clearLockReason();
    } catch (error) {
      await handleUnlockError(error, {
        title: "Failed to unlock vault",
        fallbackMessage: "Please check your credentials",
      });
    } finally {
      setLoading(false);
    }
  }

  async function handleUnlockError(error: unknown, toastOptions: { title: string; fallbackMessage: string }) {
    const { title, fallbackMessage } = toastOptions;

    const { displayableError = fallbackMessage, treatedError } = getUsefulError(error, password);
    setUnlockError(treatedError);

    await showToast({
      title,
      message: displayableError,
      style: Toast.Style.Failure,
      primaryAction: { title: "Copy Error", onAction: copyUnlockError },
    });
    captureException("Failed to unlock vault", error);
  }

  const copyUnlockError = async () => {
    if (!unlockError) return;
    await Clipboard.copy(unlockError, { concealed: true });
    await showToast(Toast.Style.Success, "Error copied to clipboard");
  };

  let PasswordField = Form.PasswordField;
  let passwordFieldId = "password";
  if (showPassword) {
    PasswordField = Form.TextField;
    passwordFieldId = "plainPassword";
  }

  return (
    <Form
      isLoading={isLoading}
      actions={
        // No actions while unlocking, so a stray ↵ can't trigger whichever action happens to be first.
        isLoading ? undefined : (
          <ActionPanel>
            <>
              <Action.SubmitForm
                icon={Icon.LockUnlocked}
                title="Submit"
                onSubmit={onSubmit}
                // Single-line form, so plain ↵ is safe and what people expect for a password prompt.
                // Raycast's form default (⌘↵) keeps working too.
                shortcut={{ key: "return", modifiers: [] }}
              />
              <Action
                icon={showPassword ? Icon.EyeDisabled : Icon.Eye}
                title={showPassword ? "Hide Password" : "Show Password"}
                onAction={() => setShowPassword((prev) => !prev)}
                shortcut={{ macOS: { key: "e", modifiers: ["opt"] }, Windows: { key: "e", modifiers: ["alt"] } }}
              />
            </>
            {unlockError && (
              <Action
                onAction={copyUnlockError}
                title="Copy Last Error"
                icon={Icon.Bug}
                style={Action.Style.Destructive}
              />
            )}
            <DebuggingBugReportingActionSection />
          </ActionPanel>
        )
      }
    >
      {shouldShowServer && <Form.Description title="Server URL" text={serverMessage} />}
      <Form.Description title="Vault Status" text={userMessage} />
      {isLoading ? (
        // Form fields have no `disabled` prop, so swap the input for read-only text to lock the form.
        // The password stays in state and the field comes back (refocused) if unlocking fails.
        <Form.Description title="Master Password" text="⏳ Unlocking your vault, please wait" />
      ) : (
        <>
          <PasswordField
            id={passwordFieldId}
            title="Master Password"
            value={password}
            onChange={setPassword}
            ref={(field) => field?.focus()}
          />
          <Form.Description
            title=""
            text={`Press ${platform === "macos" ? "⌥" : "Alt"}+E to ${showPassword ? "hide" : "show"} password`}
          />
        </>
      )}
      {!!lockReason && (
        <>
          <Form.Description title="ℹ️" text={lockReason} />
          <TimeoutInfoDescription />
        </>
      )}
    </Form>
  );
};

function TimeoutInfoDescription() {
  const vaultTimeoutMs = getPreferenceValues<AllPreferences>().repromptIgnoreDuration;
  const timeoutLabel = getLabelForTimeoutPreference(vaultTimeoutMs);

  if (!timeoutLabel) return null;
  return (
    <Form.Description
      title=""
      text={`Timeout is set to ${timeoutLabel}, this can be configured in the extension settings`}
    />
  );
}

function getUsefulError(error: unknown, password: string) {
  const treatedError = treatError(error, { omitSensitiveValue: password });
  let displayableError: string | undefined;
  if (/Invalid master password/i.test(treatedError)) {
    displayableError = "Invalid master password";
  } else if (/Invalid API Key/i.test(treatedError)) {
    displayableError = "Invalid Client ID or Secret";
  } else {
    displayableError = getDisplayableErrorMessage(error);
  }
  return { displayableError, treatedError };
}

export default UnlockForm;
