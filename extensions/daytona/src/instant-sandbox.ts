import { Clipboard, Toast, showToast } from "@raycast/api";
import { setSandboxCreatedToast, setToastFailure } from "./daytona-toast";
import { createSandbox } from "./sandbox-lifecycle";

export default async function InstantSandboxCommand() {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Creating instant sandbox" });

  try {
    const sandbox = await createSandbox();

    await Clipboard.copy(sandbox.id);

    setSandboxCreatedToast(toast, sandbox, `ID copied: ${sandbox.id}`);
  } catch (error) {
    setToastFailure(toast, "Instant sandbox failed", error);
  }
}
