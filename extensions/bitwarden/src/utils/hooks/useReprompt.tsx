import { showToast, Toast, useNavigation } from "@raycast/api";
import RepromptForm from "~/components/RepromptForm";
import { useBitwarden } from "~/context/bitwarden";
import { useSession } from "~/context/session";
import { captureException } from "~/utils/development";
import {
  forgetPinentryMasterPassword,
  getMasterPasswordFromPinentry,
  isPinentryTouchIdEnabled,
  PinentryCancelledError,
  PinentryError,
} from "~/utils/pinentry";

export type UserRepromptActionProp = { closeForm: () => void };
export type UseRepromptAction = (props: UserRepromptActionProp) => boolean | Promise<boolean>;

export type UseRepromptOptions = {
  description?: string;
};

/**
 * Returns a function for an Action that will navigate to the {@link RepromptForm}.
 * The password is not confirm in this hook, only passed down to the action.
 */
function useReprompt(action: () => void | Promise<void>, options?: UseRepromptOptions) {
  const { description = "Performing an action that requires the master password" } = options ?? {};
  const session = useSession();
  const bitwarden = useBitwarden();
  const { push, pop } = useNavigation();

  /** Confirms the master password with Touch ID (pinentry-touchid) when enabled, returns false to fall back to the form */
  async function confirmWithTouchId(): Promise<boolean> {
    if (!isPinentryTouchIdEnabled()) return false;
    try {
      const { result: vaultState } = await bitwarden.status();
      if (!vaultState?.userEmail) return false;
      const identity = { email: vaultState.userEmail, serverUrl: vaultState.serverUrl };

      const password = await getMasterPasswordFromPinentry(identity);
      if (await session.confirmMasterPassword(password)) return true;

      try {
        await forgetPinentryMasterPassword(identity);
        await showToast(Toast.Style.Failure, "Stored master password is invalid", "It was removed from the Keychain");
      } catch (forgetError) {
        captureException("Failed to remove the stored master password", forgetError);
        const message =
          forgetError instanceof PinentryError ? forgetError.message : "Couldn't remove it from the Keychain";
        await showToast(Toast.Style.Failure, "Stored master password is invalid", message);
      }
    } catch (error) {
      if (!(error instanceof PinentryCancelledError)) captureException("Failed to confirm with Touch ID", error);
    }
    return false;
  }

  async function handleConfirm(password: string) {
    const isPasswordCorrect = await session.confirmMasterPassword(password);
    if (!isPasswordCorrect) {
      await showToast(Toast.Style.Failure, "Failed to unlock vault", "Check your credentials");
      return;
    }
    pop();

    /* using a setTimeout here fixes a bug where the RepromptForm flashes when you pop back to the previous screen. 
    This comes with the trade-off of a tiny visible delay between the RepromptForm pop and the action pushing a new screen */
    setTimeout(action, 1);
  }

  return async () => {
    if (await confirmWithTouchId()) {
      await action();
      return;
    }
    push(<RepromptForm description={description} onConfirm={handleConfirm} />);
  };
}

export default useReprompt;
