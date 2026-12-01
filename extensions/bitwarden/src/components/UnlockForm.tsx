import {
  Action,
  ActionPanel,
  Clipboard,
  environment,
  Form,
  getPreferenceValues,
  Icon,
  LaunchType,
  launchCommand,
  LocalStorage,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { execa } from "execa";
import { useState } from "react";
import { DebuggingBugReportingActionSection } from "~/components/actions";
import { LOCAL_STORAGE_KEY } from "~/constants/general";
import { useBitwarden } from "~/context/bitwarden";
import { treatError } from "~/utils/debug";
import { captureException } from "~/utils/development";
import { BiometricTimeoutError, BiometricUnlockError, InvalidSessionTokenError } from "~/utils/errors";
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
  const { biometricUnlock: biometricUnlockPreference } = getPreferenceValues<AllPreferences>();
  const biometricsAvailable = !!biometricUnlockPreference && platform === "macos";

  const [isLoading, setLoading] = useState(false);
  const [unlockError, setUnlockError] = useState<string>();
  const [showPassword, setShowPassword] = useState(false);
  const [password, setPassword] = useState("");
  const [lockReason, { remove: clearLockReason }] = useLocalStorageItem(LOCAL_STORAGE_KEY.VAULT_LOCK_REASON);

  /** Logs in with the stored API key when needed. Returns `false` (after surfacing the error) when login failed. */
  async function ensureAuthenticated(toast: Toast): Promise<boolean> {
    const { error, result: vaultState } = await bitwarden.status();
    if (error) throw error;

    if (vaultState.status === "unauthenticated") {
      toast.title = "Logging in...";
      const { error: loginError } = await bitwarden.login();
      if (loginError) {
        await handleUnlockError(loginError, {
          title: "Failed to log in",
          fallbackMessage: `Please check your ${shouldShowServer ? "Server URL, " : ""}API Key and Secret.`,
        });
        return false;
      }
    }
    return true;
  }

  async function onSubmit(args?: { retryInvalidSessionToken?: boolean }) {
    if (password.length === 0) return;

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

      if (!(await ensureAuthenticated(toast))) return;

      toast.title = "Unlocking vault...";
      const { error: unlockError } = await bitwarden.unlock(password);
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

  /** Best-effort: bring the Raycast window back after the Touch ID handoff hid it. */
  async function relaunchCommand() {
    try {
      // Raycast forbids a command from launching itself, so bounce through the no-view
      // "open-vault" command, which re-launches this command and summons the window.
      // Commands with manifest arguments (e.g. receive-send) snapshot them on launch so
      // an in-progress Send isn't lost across the unlock.
      const snapshotRaw = await LocalStorage.getItem<string>(LOCAL_STORAGE_KEY.LAST_LAUNCH_ARGS);
      const snapshot = snapshotRaw ? JSON.parse<{ commandName: string; url?: string }>(snapshotRaw) : undefined;
      const sendUrl = snapshot?.commandName === environment.commandName ? snapshot.url : undefined;

      await launchCommand({
        name: "open-vault",
        type: LaunchType.UserInitiated,
        context: sendUrl
          ? { target: environment.commandName, arguments: { url: sendUrl } }
          : { target: environment.commandName },
      });
    } catch (error) {
      captureException("Failed to reopen the window via open-vault", error);
      // Last resort: activate the Raycast app so at least the panel comes back.
      try {
        await execa("open", ["-b", "com.raycast.macos"]);
      } catch (openError) {
        captureException("Failed to activate Raycast after biometric unlock", openError);
      }
    }
  }

  async function onSubmitBiometric() {
    let showedHud = false;
    try {
      setLoading(true);
      setUnlockError(undefined);

      await pendingAction;

      const toast = await showToast({
        title: "Validating...",
        message: "Please wait",
        style: Toast.Style.Animated,
      });

      if (!(await ensureAuthenticated(toast))) return;

      // Detectable problems (CLI too old, desktop app closed) are reported in the form
      // while the window is still open.
      const { error: availabilityError } = await bitwarden.ensureBiometricsAvailable();
      if (availabilityError) throw availabilityError;

      // The system Touch ID dialog takes key focus, which makes Raycast hide — so show a
      // HUD first: it hides the main window deliberately and stays on screen across the
      // handoff, then reports the outcome.
      await showHUD("Touch ID…");
      showedHud = true;

      const { error: biometricError } = await bitwarden.unlockWithBiometrics();
      if (biometricError) throw biometricError;

      await clearLockReason();
      // One-use continuation so the relaunched command doesn't immediately re-lock the
      // fresh session (see bootstrapSession).
      await LocalStorage.setItem(LOCAL_STORAGE_KEY.BIOMETRIC_FRESH_UNLOCK, String(Date.now()));
      await showHUD("Vault unlocked");
      await relaunchCommand();
    } catch (error) {
      const guidance = error instanceof BiometricUnlockError ? error.message : "Unlock with your master password below";
      if (error instanceof BiometricTimeoutError) {
        // Timed out: the user has likely moved on, don't summon the window back.
        await showHUD("Touch ID timed out — reopen Raycast to try again");
      } else if (showedHud) {
        // Recoverable failure (dismissed, unavailable): reopen the form with the reason.
        await LocalStorage.setItem(LOCAL_STORAGE_KEY.VAULT_LOCK_REASON, `Touch ID unlock failed — ${guidance}`);
        await showHUD("Touch ID unlock failed — reopening…");
        await relaunchCommand();
      } else {
        await handleUnlockError(error, {
          title: "Touch ID unlock failed",
          fallbackMessage: guidance,
        });
      }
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
                  shortcut={{ key: "return", modifiers: ["cmd"] }}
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
            text={
              biometricsAvailable
                ? password.length === 0
                  ? `Press ↵ to unlock with Touch ID — Raycast hides while you confirm. ${
                      platform === "macos" ? "⌥" : "Alt"
                    }+E toggles the password`
                  : "Press ↵ to submit the password, or ⌘↵ to unlock with Touch ID"
                : `Press ${platform === "macos" ? "⌥" : "Alt"}+E to ${showPassword ? "hide" : "show"} password`
            }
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
  }
  return { displayableError, treatedError };
}

export default UnlockForm;
