import { LaunchProps, launchCommand, LaunchType } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { captureException } from "~/utils/development";

type OpenVaultLaunchContext = {
  /** Command to summon after the biometric unlock hid its window. Defaults to `search`. */
  target?: string;
  /** Manifest arguments forwarded to the relaunched command (e.g. receive-send's url) */
  arguments?: Record<string, string>;
};

/**
 * No-view trampoline: Raycast forbids a command from launching itself, so the biometric
 * unlock flow (which hid the window for the Touch ID dialog) bounces through this command
 * to re-summon the original command's window.
 */
export default async function openVaultCommand(props: LaunchProps<{ launchContext?: OpenVaultLaunchContext }>) {
  const { target = "search", arguments: launchArguments } = props.launchContext ?? {};
  try {
    await launchCommand({
      name: target,
      type: LaunchType.UserInitiated,
      arguments: launchArguments ?? null,
    });
  } catch (error) {
    captureException(`Failed to relaunch ${target} from open-vault`, error);
    await showFailureToast(error, { title: "Failed to reopen the vault window" });
  }
}
