import { Action, ActionPanel, Form } from "@raycast/api";
import type { ReactElement } from "react";
import { useForm } from "@raycast/utils";
import { CredentialGuard } from "@/modules/boxd/components/credential-guard";
import { credentialFailureFrom } from "@/modules/boxd/lib/auth";
import { createMachineWithFeedback } from "@/modules/machine/actions";
import { useMachineCreateCompletion } from "@/modules/machine/hooks/use-machine-create-completion";
import { useMachineCreateRegionPlacement } from "@/modules/machine/hooks/use-machine-create-region-placement";
import {
  IsolatedFormField,
  MachineNameFormField,
  MachineOsFormField,
  MachineRegionFormField,
  SpecSizeFormField,
} from "@/modules/machine/components/form";
import {
  CREATE_MACHINE_SUBMIT_ACTION_TITLE,
  DEFAULT_MACHINE_OS,
  DEFAULT_REGION_FORM_VALUE,
  DEFAULT_SPEC_FORM_VALUE,
  type CreateMachineFormInput,
} from "@/modules/machine/lib/create";
import type { CreateMachineCommandProps } from "@/modules/machine/types/create-command";

export function CreateMachineCommand({
  reloadMachineList,
}: CreateMachineCommandProps): ReactElement {
  const completeMachineCreate = useMachineCreateCompletion(reloadMachineList);
  const {
    sortedRegions,
    placementContext,
    isMachineCreateRegionPlacementLoading,
    machineCreateRegionPlacementError,
    reloadMachineCreateRegionPlacement,
  } = useMachineCreateRegionPlacement();

  const credentialFailure = credentialFailureFrom(
    machineCreateRegionPlacementError,
  );

  const { handleSubmit, itemProps } = useForm<CreateMachineFormInput>({
    async onSubmit(values) {
      await createMachineWithFeedback({
        values,
        placementContext,
        onSuccess: async () => {
          await completeMachineCreate();
        },
      });
    },
    initialValues: {
      name: undefined,
      region: DEFAULT_REGION_FORM_VALUE,
      size: DEFAULT_SPEC_FORM_VALUE,
      os: DEFAULT_MACHINE_OS,
      isolated: false,
    },
  });

  const regionsCatalogReady =
    !isMachineCreateRegionPlacementLoading && sortedRegions.length > 0;

  return (
    <CredentialGuard
      failure={credentialFailure}
      onRetry={reloadMachineCreateRegionPlacement}
    >
      <Form
        isLoading={isMachineCreateRegionPlacementLoading}
        actions={
          regionsCatalogReady && (
            <ActionPanel>
              <Action.SubmitForm
                title={CREATE_MACHINE_SUBMIT_ACTION_TITLE}
                onSubmit={handleSubmit}
              />
            </ActionPanel>
          )
        }
      >
        {regionsCatalogReady && (
          <>
            <MachineNameFormField {...itemProps.name} />
            <MachineRegionFormField
              regions={sortedRegions}
              {...itemProps.region}
            />
            <MachineOsFormField {...itemProps.os} />
            <SpecSizeFormField {...itemProps.size} />
            <IsolatedFormField {...itemProps.isolated} />
          </>
        )}
      </Form>
    </CredentialGuard>
  );
}
