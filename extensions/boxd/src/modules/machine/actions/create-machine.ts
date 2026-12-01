import { boxdClient } from "@/modules/boxd";
import {
  MACHINE_CREATE_FAILURE_TITLE,
  MACHINE_CREATE_PROGRESS_TITLE,
  MACHINE_CREATE_SUCCESS_TITLE,
  toMachineCreateParams,
  type CreateMachineFormInput,
  type RegionPlacementContext,
} from "@/modules/machine/lib/create";
import { machineDisplayName } from "@/modules/machine/lib/shared";
import { runWithToastFeedback } from "@/modules/shared/lib";

type CreateMachineWithFeedbackArgs = Readonly<{
  values: CreateMachineFormInput;
  placementContext: RegionPlacementContext;
  onSuccess?: () => void | Promise<void>;
}>;

export async function createMachineWithFeedback({
  values,
  placementContext,
  onSuccess,
}: CreateMachineWithFeedbackArgs): Promise<void> {
  const machine = await runWithToastFeedback({
    failureTitle: MACHINE_CREATE_FAILURE_TITLE,
    getSuccessMessage: (machine) => machineDisplayName(machine),
    progressTitle: MACHINE_CREATE_PROGRESS_TITLE,
    successTitle: MACHINE_CREATE_SUCCESS_TITLE,
    task: () =>
      boxdClient.createMachine(
        toMachineCreateParams(
          {
            name: values.name,
            region: values.region,
            size: values.size,
            os: values.os,
            isolated: values.isolated,
          },
          placementContext,
        ),
      ),
  });

  if (machine) {
    await onSuccess?.();
  }
}
