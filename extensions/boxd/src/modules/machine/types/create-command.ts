import type { ReloadMachineList } from "@/modules/machine/types/hooks";

export type CreateMachineCommandProps = Readonly<{
  reloadMachineList?: ReloadMachineList;
}>;
