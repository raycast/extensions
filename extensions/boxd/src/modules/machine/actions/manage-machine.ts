import { showToast, Toast } from "@raycast/api";
import type { Machine } from "@boxd-sh/sdk";
import {
  machineManageActionLabel,
  machineManageFailureTitle,
  machineManageProgressTitle,
  type MachineManageAction,
} from "@/modules/machine/lib/manage/actions";
import { manageMachine } from "@/modules/machine/lib/manage/machine";
import type { MutateMachineList } from "@/modules/machine/types/hooks";
import { getErrorMessage } from "@/modules/shared/errors";

type ManageMachineWithFeedbackOptions = Readonly<{
  mutateMachineList?: MutateMachineList;
}>;

export async function manageMachineWithFeedback(
  machine: Machine,
  action: MachineManageAction,
  { mutateMachineList }: ManageMachineWithFeedbackOptions = {},
): Promise<void> {
  const label = machineManageActionLabel(action);
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: machineManageProgressTitle(label),
    message: machine.name,
  });

  try {
    if (mutateMachineList) {
      await mutateMachineList(manageMachine(machine, action));
    } else {
      await manageMachine(machine, action);
    }
    await toast.hide();
    await showToast({
      style: Toast.Style.Success,
      title: label,
      message: machine.name,
    });
  } catch (error) {
    await toast.hide();
    const message = getErrorMessage(error);
    await showToast({
      style: Toast.Style.Failure,
      title: machineManageFailureTitle(action),
      message,
    });
  }
}
