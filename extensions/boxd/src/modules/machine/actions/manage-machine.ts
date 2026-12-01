import type { Machine } from "@boxd-sh/sdk";
import {
  machineManageActionLabel,
  machineManageFailureTitle,
  machineManageProgressTitle,
  type MachineManageAction,
} from "@/modules/machine/lib/manage/actions";
import { manageMachine } from "@/modules/machine/lib/manage/machine";
import { machineDisplayName } from "@/modules/machine/lib/shared";
import type { MutateMachineList } from "@/modules/machine/types/hooks";
import { runWithToastFeedback } from "@/modules/shared/lib";

type ManageMachineWithFeedbackOptions = Readonly<{
  mutateMachineList?: MutateMachineList;
}>;

export async function manageMachineWithFeedback(
  machine: Machine,
  action: MachineManageAction,
  { mutateMachineList }: ManageMachineWithFeedbackOptions = {},
): Promise<void> {
  const label = machineManageActionLabel(action);
  await runWithToastFeedback({
    failureTitle: machineManageFailureTitle(action),
    getSuccessMessage: () => machineDisplayName(machine),
    progressMessage: machineDisplayName(machine),
    progressTitle: machineManageProgressTitle(label),
    successTitle: label,
    task: async () => {
      if (mutateMachineList) {
        await mutateMachineList(manageMachine(machine, action));
      } else {
        await manageMachine(machine, action);
      }
    },
  });
}
