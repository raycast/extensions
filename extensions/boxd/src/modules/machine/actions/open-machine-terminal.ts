import type { Machine } from "@boxd-sh/sdk";
import {
  openMacosTerminal,
  openWindowsTerminal,
  TERMINAL_OPEN_FAILED_TOAST_TITLE,
  TERMINAL_OPENED_TOAST_TITLE,
  TERMINAL_OPENING_TOAST_TITLE,
} from "@/modules/machine/lib/terminal";
import { machineDisplayName } from "@/modules/machine/lib/shared";
import { runWithToastFeedback } from "@/modules/shared/lib";

export async function openMachineInTerminal(machine: Machine): Promise<void> {
  await runWithToastFeedback({
    failureTitle: TERMINAL_OPEN_FAILED_TOAST_TITLE,
    getSuccessMessage: () => machineDisplayName(machine),
    progressMessage: machineDisplayName(machine),
    progressTitle: TERMINAL_OPENING_TOAST_TITLE,
    successTitle: TERMINAL_OPENED_TOAST_TITLE,
    task: async () => {
      switch (process.platform) {
        case "win32":
          await openWindowsTerminal(machine);
          break;
        default:
          await openMacosTerminal(machine);
          break;
      }
    },
  });
}
