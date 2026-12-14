import { LaunchType, launchCommand, useNavigation } from "@raycast/api";
import { boxdClient } from "@/modules/boxd";
import type { ReloadMachineList } from "@/modules/machine/types/hooks";

/** After a successful create: pop back to list-machines or open that command. */
export function useMachineCreateCompletion(
  reloadMachineList?: ReloadMachineList,
): () => Promise<void> {
  const { pop } = useNavigation();

  return async (): Promise<void> => {
    if (reloadMachineList) {
      pop();
      void reloadMachineList();
      return;
    }
    await boxdClient.close();
    await launchCommand({
      name: "list-machines",
      type: LaunchType.UserInitiated,
    });
  };
}
