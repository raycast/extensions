import { showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { execa } from "execa";
import RepromptForm from "~/components/RepromptForm";
import { useSession } from "~/context/session";
import { captureException } from "~/utils/development";
import { platform } from "~/utils/platform";
import { isBiometricUnlockAvailable } from "~/utils/preferences";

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
  const { push, pop } = useNavigation();

  /** Best-effort: the Touch ID prompt steals focus and hides the Raycast window, bring it back. */
  async function reopenWindow() {
    if (platform !== "macos") return;
    try {
      await execa("open", ["-b", "com.raycast.macos"]);
    } catch (error) {
      captureException("Failed to reopen the window after biometric re-verification", error);
    }
  }

  async function handleConfirm(password: string, isActive: () => boolean = () => true) {
    const attemptedBiometrics = password.length === 0 && isBiometricUnlockAvailable();
    let isPasswordCorrect = false;
    try {
      isPasswordCorrect = await session.confirmMasterPassword(password);
    } catch (error) {
      captureException("Failed to confirm master password", error);
      if (!isActive()) return;
      await showFailureToast(error, { title: "Confirmation failed" });
      if (attemptedBiometrics && isActive()) await reopenWindow();
      return;
    }

    if (!isActive()) return;

    if (!isPasswordCorrect) {
      if (attemptedBiometrics) {
        await showToast(Toast.Style.Failure, "Confirmation failed", "Enter your master password to confirm");
        if (isActive()) await reopenWindow();
      } else {
        await showToast(Toast.Style.Failure, "Failed to unlock vault", "Check your credentials");
      }
      return;
    }

    if (attemptedBiometrics) {
      await reopenWindow();
      if (!isActive()) return;
    }

    pop();

    /* using a setTimeout here fixes a bug where the RepromptForm flashes when you pop back to the previous screen.
    This comes with the trade-off of a tiny visible delay between the RepromptForm pop and the action pushing a new screen */
    setTimeout(action, 1);
  }

  return () => push(<RepromptForm description={description} onConfirm={handleConfirm} />);
}

export default useReprompt;
