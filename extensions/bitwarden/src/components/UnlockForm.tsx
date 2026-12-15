import { Action, ActionPanel, Clipboard, Form, getPreferenceValues, Icon, showToast, Toast } from "@raycast/api";
import { useState } from "react";
import { DebuggingBugReportingActionSection } from "~/components/actions";
import { LOCAL_STORAGE_KEY } from "~/constants/general";
import { useBitwarden } from "~/context/bitwarden";
import { VaultState } from "~/types/general";
import { treatError } from "~/utils/debug";
import { captureException } from "~/utils/development";
import { InvalidSessionTokenError } from "~/utils/errors";
import useOnceEffect from "~/utils/hooks/useOnceEffect";
import useVaultMessages from "~/utils/hooks/useVaultMessages";
import { useLocalStorageItem } from "~/utils/localstorage";
import {
  forgetPinentryMasterPassword,
  getMasterPasswordFromPinentry,
  isPinentryTouchIdEnabled,
  PinentryCancelledError,
  PinentryError,
  PinentryIdentity,
} from "~/utils/pinentry";
import { platform } from "~/utils/platform";
import { getLabelForTimeoutPreference } from "~/utils/preferences";

type UnlockArgs = {
  /** Get the master password from pinentry-touchid (Keychain + Touch ID) instead of the form */
  useTouchId?: boolean;
  /** Password to use instead of the form value (set when retrying) */
  password?: string;
  retryInvalidSessionToken?: boolean;
};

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
  const canUseTouchId = isPinentryTouchIdEnabled();

  // Ask for Touch ID right away so unlocking takes a fingerprint instead of typing the master password
  useOnceEffect(() => onSubmit({ useTouchId: true }), canUseTouchId);

  async function onSubmit(args: UnlockArgs = {}) {
    const { useTouchId = false } = args;
    let passwordToUse = args.password ?? (useTouchId ? undefined : password);
    if (!useTouchId && !passwordToUse) return;

    try {
      if (!args?.retryInvalidSessionToken) {
        setLoading(true);
        setUnlockError(undefined);
      }

      await pendingAction;

      const toast = await showToast({
        title: args?.retryInvalidSessionToken ? "Clearing session and retrying..." : "Validating...",
        message: "Please wait",
        style: Toast.Style.Animated,
      });

      const { error, result: vaultState } = await bitwarden.status();
      if (error) throw error;
      let pinentryIdentity = getPinentryIdentity(vaultState);

      if (vaultState.status === "unauthenticated") {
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
        if (useTouchId) {
          // The account email is only known after logging in, and Touch ID unlock needs it
          const { error: statusError, result: loggedInState } = await bitwarden.status();
          if (statusError) throw statusError;
          pinentryIdentity = getPinentryIdentity(loggedInState);
        }
      }

      if (!passwordToUse) {
        if (!pinentryIdentity) throw new Error("Could not determine the account email for Touch ID unlock");
        toast.title = "Waiting for Touch ID...";
        toast.message = "Approve the pinentry-touchid prompt";
        try {
          passwordToUse = await getMasterPasswordFromPinentry(pinentryIdentity);
        } catch (error) {
          if (error instanceof PinentryCancelledError) {
            toast.style = Toast.Style.Failure;
            toast.title = "Touch ID unlock cancelled";
            toast.message = "Enter your master password instead";
            return;
          }
          throw error;
        }
        toast.message = "Please wait";
      }

      toast.title = "Unlocking vault...";
      const { error: unlockError } = await bitwarden.unlock(passwordToUse);
      if (unlockError) {
        if (unlockError instanceof InvalidSessionTokenError && !args?.retryInvalidSessionToken) {
          return await onSubmit({ ...args, password: passwordToUse, retryInvalidSessionToken: true });
        }
        const isInvalidPassword =
          getUsefulError(unlockError, passwordToUse).displayableError === "Invalid master password";
        if (useTouchId && isInvalidPassword && pinentryIdentity) {
          // The stored password is outdated (e.g. it was changed), so forget it and ask again next time
          let message = "It was removed from the Keychain, unlock again to enter the new one";
          try {
            await forgetPinentryMasterPassword(pinentryIdentity);
          } catch (forgetError) {
            captureException("Failed to remove the stored master password", forgetError);
            message =
              forgetError instanceof PinentryError ? forgetError.message : "Couldn't remove it from the Keychain";
          }
          return handleUnlockError(unlockError, {
            title: "Stored master password is invalid",
            fallbackMessage: "",
            message,
            sensitiveValue: passwordToUse,
          });
        }
        return handleUnlockError(unlockError, {
          title: "Failed to unlock vault",
          fallbackMessage: "Please check your credentials",
          sensitiveValue: passwordToUse,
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
        sensitiveValue: passwordToUse,
      });
    } finally {
      setLoading(false);
    }
  }

  async function handleUnlockError(
    error: unknown,
    toastOptions: { title: string; fallbackMessage: string; message?: string; sensitiveValue?: string }
  ) {
    const { title, fallbackMessage, message, sensitiveValue = password } = toastOptions;

    const { displayableError = fallbackMessage, treatedError } = getUsefulError(error, sensitiveValue);
    setUnlockError(treatedError);

    await showToast({
      title,
      message: message ?? displayableError,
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
                onSubmit={() => onSubmit()}
                // Single-line form, so plain ↵ is safe and what people expect for a password prompt.
                // Raycast's form default (⌘↵) keeps working too.
                shortcut={{ key: "return", modifiers: [] }}
              />
              {canUseTouchId && (
                <Action
                  icon={Icon.Fingerprint}
                  title="Unlock with Touch ID"
                  onAction={() => onSubmit({ useTouchId: true })}
                  shortcut={{ macOS: { key: "t", modifiers: ["cmd"] }, Windows: { key: "t", modifiers: ["ctrl"] } }}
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
          {canUseTouchId && <Form.Description title="" text="Press ⌘+T to unlock with Touch ID (pinentry-touchid)" />}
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

function getPinentryIdentity(vaultState: VaultState): PinentryIdentity | undefined {
  return vaultState.userEmail ? { email: vaultState.userEmail, serverUrl: vaultState.serverUrl } : undefined;
}

function getUsefulError(error: unknown, password: string) {
  const treatedError = treatError(error, { omitSensitiveValue: password });
  let displayableError: string | undefined;
  if (/Invalid master password/i.test(treatedError)) {
    displayableError = "Invalid master password";
  } else if (/Invalid API Key/i.test(treatedError)) {
    displayableError = "Invalid Client ID or Secret";
  }
  return { displayableError, treatedError };
}

export default UnlockForm;
