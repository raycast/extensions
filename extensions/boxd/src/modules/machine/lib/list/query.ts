import type { Machine } from "@boxd-sh/sdk";
import { boxdClient } from "@/modules/boxd";
import { machineListSizeLabel } from "@/modules/machine/lib/list/size";
import { sortByName } from "@/modules/shared/lib";
import type { SelectedRegion } from "@/modules/region/types/region";

export function machineListItemKeywords(machine: Machine): string[] {
  const keywords: string[] = [
    machine.id,
    machine.status,
    machineListSizeLabel(machine),
  ];
  if (machine.region) {
    keywords.push(machine.region);
  }
  const domain = machine.access.domain;
  if (domain) {
    keywords.push(domain);
  }
  const url = machine.access.url;
  if (url) {
    keywords.push(url);
  }
  return keywords;
}

export function machineListHasCachedMachines(
  machines: Machine[] | undefined,
): boolean {
  return machines !== undefined && machines.length > 0;
}

export async function fetchSortedMachines(
  selectedRegion: SelectedRegion,
): Promise<Machine[]> {
  const list = await boxdClient.listMachines({ region: selectedRegion });
  return sortByName(list);
}
