import { Alert, confirmAlert } from "@raycast/api";
import type { Machine } from "@boxd-sh/sdk";
import {
  DELETE_MACHINE_CONFIRMATION_ACTION_TITLE,
  DELETE_MACHINE_CONFIRMATION_MESSAGE,
  DELETE_MACHINE_FAILURE_TITLE,
  DELETE_MACHINE_PROGRESS_TITLE,
  DELETE_MACHINE_SUCCESS_TITLE,
  deleteMachineConfirmationTitle,
} from "@/modules/machine/lib/manage/constants";
import { manageMachine } from "@/modules/machine/lib/manage/machine";
import { machineDisplayName } from "@/modules/machine/lib/shared";
import type { MutateMachineList } from "@/modules/machine/types/hooks";
import { runWithToastFeedback } from "@/modules/shared/lib";

type ConfirmDeleteMachineOptions = Readonly<{
  mutateMachineList?: MutateMachineList;
}>;

export async function confirmDeleteMachine(
  machine: Machine,
  { mutateMachineList }: ConfirmDeleteMachineOptions = {},
): Promise<void> {
  const confirmed = await confirmAlert({
    title: deleteMachineConfirmationTitle(machineDisplayName(machine)),
    message: DELETE_MACHINE_CONFIRMATION_MESSAGE,
    primaryAction: {
      title: DELETE_MACHINE_CONFIRMATION_ACTION_TITLE,
      style: Alert.ActionStyle.Destructive,
    },
  });

  if (!confirmed) {
    return;
  }

  await runWithToastFeedback({
    failureTitle: DELETE_MACHINE_FAILURE_TITLE,
    getSuccessMessage: () => machineDisplayName(machine),
    progressTitle: DELETE_MACHINE_PROGRESS_TITLE,
    successTitle: DELETE_MACHINE_SUCCESS_TITLE,
    task: async () => {
      if (mutateMachineList) {
        await mutateMachineList(manageMachine(machine, "delete"));
      } else {
        await manageMachine(machine, "delete");
      }
    },
  });
}
