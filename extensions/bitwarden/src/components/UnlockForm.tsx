import { Action, ActionPanel, Clipboard, Form, getPreferenceValues, Icon, showToast, Toast } from "@raycast/api";
import { useState } from "react";
import { DebuggingBugReportingActionSection } from "~/components/actions";
import { LOCAL_STORAGE_KEY } from "~/constants/general";
import { useBitwarden } from "~/context/bitwarden";
import { treatError } from "~/utils/debug";
import { captureException } from "~/utils/development";
import {
  BiometricTimeoutError,
  BiometricUnlockError,
  InvalidSessionTokenError,
  NotLoggedInError,
  getDisplayableErrorMessage,
} from "~/utils/errors";
import useVaultMessages from "~/utils/hooks/useVaultMessages";
import { useLocalStorageItem } from "~/utils/localstorage";
import { platform } from "~/utils/platform";
import { getLabelForTimeoutPreference, isBiometricUnlockAvailable } from "~/utils/preferences";

type UnlockFormProps = {
  pendingAction?: Promise<void>;
};

/** Form for unlocking or logging in to the Bitwarden vault. */
const UnlockForm = ({ pendingAction = Promise.resolve() }: UnlockFormProps) => {
  const bitwarden = useBitwarden();
  const { userMessage, serverMessage, shouldShowServer } = useVaultMessages();
  const biometricsAvailable = isBiometricUnlockAvailable();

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

  async function onSubmitBiometric() {
    // Animated toasts persist until explicitly hidden and survive the window hiding —
    // always close the spinner when the flow ends, no matter how.
    let unlockingToast: Toast | undefined;
    try {
      setLoading(true);
      setUnlockError(undefined);

      await pendingAction;

      const toast = (unlockingToast = await showToast({
        title: "Unlocking vault...",
        message: "Please wait",
        style: Toast.Style.Animated,
      }));

      // Detectable problems (CLI too old, desktop app closed) are reported in the form
      // while the window is still open.
      const { error: availabilityError } = await bitwarden.ensureBiometricsAvailable();
      if (availabilityError) throw availabilityError;

      // The password field stays mounted while the dialog is up, so the window remains
      // visible during the fingerprint prompt.
      let { error: biometricError } = await bitwarden.unlockWithBiometrics();
      if (biometricError instanceof NotLoggedInError) {
        try {
          toast.title = "Logging in...";
          const { error: loginError } = await bitwarden.login();
          if (loginError) throw loginError;
        } catch (error) {
          await unlockingToast?.hide();
          return handleUnlockError(error, {
            title: "Failed to log in",
            fallbackMessage: `Please check your ${shouldShowServer ? "Server URL, " : ""}API Key and Secret.`,
          });
        }

        toast.title = "Unlocking vault...";
        ({ error: biometricError } = await bitwarden.unlockWithBiometrics());
      }
      if (biometricError) throw biometricError;

      await clearLockReason();
      await unlockingToast?.hide();
      // The window never hid, so there is nothing to bring back — the session state
      // update swaps this form for the vault list directly.
    } catch (error) {
      // Hide the spinner before showing any outcome: Raycast keeps a single toast, and
      // hiding the spinner handle afterwards would take the outcome toast down with it.
      await unlockingToast?.hide();
      const guidance = error instanceof BiometricUnlockError ? error.message : "Unlock with your master password below";
      await handleUnlockError(error, {
        title: error instanceof BiometricTimeoutError ? "Touch ID timed out" : "Touch ID unlock failed",
        fallbackMessage: guidance,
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
    await Clipboard.copy(unlockError);
    await showToast(Toast.Style.Success, "Error copied to clipboard");
  };

  let PasswordField = Form.PasswordField;
  let passwordFieldId = "password";
  if (showPassword) {
    PasswordField = Form.TextField;
    passwordFieldId = "plainPassword";
  }

  // Plain ↵ adapts to intent: with an empty password it goes to Touch ID (nothing to
  // submit), once the user types it goes to the password unlock. ⌘↵ always offers Touch ID.
  const biometricPrimary = biometricsAvailable && password.length === 0;

  return (
    <Form
      isLoading={isLoading}
      actions={
        // No actions while unlocking, so a stray ↵ can't trigger whichever action happens to be first.
        isLoading ? undefined : (
          <ActionPanel>
            <>
              {biometricPrimary ? (
                <Action
                  icon={Icon.Fingerprint}
                  title="Unlock with Touch ID"
                  onAction={onSubmitBiometric}
                  shortcut={{ key: "return", modifiers: [] }}
                />
              ) : (
                <Action.SubmitForm
                  icon={Icon.LockUnlocked}
                  title="Submit"
                  onSubmit={onSubmit}
                  // Single-line form, so plain ↵ is safe and what people expect for a password prompt.
                  // Raycast's form default (⌘↵) keeps working too.
                  shortcut={{ key: "return", modifiers: [] }}
                />
              )}
              {biometricsAvailable && !biometricPrimary && (
                <Action
                  icon={Icon.Fingerprint}
                  title="Unlock with Touch ID"
                  onAction={onSubmitBiometric}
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
      {/* The field stays mounted even while unlocking: unmounting the focused input
      makes Raycast hide as soon as the system Touch ID dialog takes focus. The password
      stays in state and the hint text doubles as the loading indicator. */}
      <PasswordField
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
            ? "⏳ Unlocking your vault, please wait"
            : biometricsAvailable
            ? password.length === 0
              ? `Press ↵ to unlock with Touch ID — the window stays visible while you confirm. ${
                  platform === "macos" ? "⌥" : "Alt"
                }+E toggles the password`
              : "Press ↵ to submit the password, or ⌘↵ to unlock with Touch ID"
            : `Press ${platform === "macos" ? "⌥" : "Alt"}+E to ${showPassword ? "hide" : "show"} password`
        }
      />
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
