import { LaunchProps, launchCommand, LaunchType, showToast, Toast } from "@raycast/api";
import { captureException } from "~/utils/development";

type OpenVaultLaunchContext = {
  /** Command to summon after the biometric unlock hid its window. Defaults to `search`. */
  target?: string;
};

/**
 * No-view trampoline: Raycast forbids a command from launching itself, so the biometric
 * unlock flow (which hid the window for the Touch ID dialog) bounces through this command
 * to re-summon the original command's window.
 */
export default async function openVaultCommand(props: LaunchProps<{ launchContext?: OpenVaultLaunchContext }>) {
  const target = props.launchContext?.target ?? "search";
  try {
    await launchCommand({ name: target, type: LaunchType.UserInitiated });
  } catch (error) {
    captureException(`Failed to relaunch ${target} from open-vault`, error);
    await showToast(Toast.Style.Failure, "Failed to reopen the vault window", "Please reopen Raycast");
  }
}
