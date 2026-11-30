import {
  Action,
  ActionPanel,
  Form,
  LaunchType,
  launchCommand,
  useNavigation,
} from "@raycast/api";
import { useForm } from "@raycast/utils";
import { createMachineWithFeedback } from "@/modules/machine/actions";
import {
  CREATE_MACHINE_SUBMIT_ACTION_TITLE,
  DEFAULT_MACHINE_OS,
  DEFAULT_REGION_FORM_VALUE,
  DEFAULT_SPEC_FORM_VALUE,
  IsolatedFormField,
  MachineNameFormField,
  MachineOsFormField,
  MachineRegionFormField,
  SpecSizeFormField,
  type CreateMachineFormInput,
  useMachineCreateRegionPlacement,
  type ReloadMachineList,
} from "@/modules/machine";
import { boxdClient } from "./lib/boxd";

type CreateMachineCommandProps = Readonly<{
  reloadMachineList?: ReloadMachineList;
}>;

export default function Command({
  reloadMachineList,
}: CreateMachineCommandProps) {
  const { pop } = useNavigation();

  const handleMachineCreateSuccess = async (): Promise<void> => {
    if (reloadMachineList) {
      pop();
      void reloadMachineList();
      return;
    }
    // Close the client to avoid holding the channel open for the new command window.
    await boxdClient.close();
    await launchCommand({
      name: "list-machines",
      type: LaunchType.UserInitiated,
    });
  };
  const {
    sortedRegions,
    placementContext,
    isMachineCreateRegionPlacementLoading,
  } = useMachineCreateRegionPlacement();

  const { handleSubmit, itemProps } = useForm<CreateMachineFormInput>({
    async onSubmit(values) {
      await createMachineWithFeedback({
        values,
        placementContext,
      });
      await handleMachineCreateSuccess();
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
  );
}
