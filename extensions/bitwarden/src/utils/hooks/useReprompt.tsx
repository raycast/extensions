import { showToast, Toast, useNavigation } from "@raycast/api";
import { execa } from "execa";
import RepromptForm from "~/components/RepromptForm";
import { useSession } from "~/context/session";
import { captureException } from "~/utils/development";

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
    try {
      await execa("open", ["-b", "com.raycast.macos"]);
    } catch (error) {
      captureException("Failed to reopen the window after biometric re-verification", error);
    }
  }

  async function handleConfirm(password: string) {
    const isPasswordCorrect = await session.confirmMasterPassword(password);
    if (!isPasswordCorrect) {
      if (password.length === 0) {
        // Biometric re-verification failed (dismissed, timed out, unavailable, or the
        // feature is off and the empty submit was never a Touch ID attempt).
        await showToast(Toast.Style.Failure, "Confirmation failed", "Enter your master password to confirm");
        await reopenWindow();
      } else {
        await showToast(Toast.Style.Failure, "Failed to unlock vault", "Check your credentials");
      }
      return;
    }
    if (password.length === 0) await reopenWindow();
    pop();

    /* using a setTimeout here fixes a bug where the RepromptForm flashes when you pop back to the previous screen.
    This comes with the trade-off of a tiny visible delay between the RepromptForm pop and the action pushing a new screen */
    setTimeout(action, 1);
  }

  return () => push(<RepromptForm description={description} onConfirm={handleConfirm} />);
}

export default useReprompt;
