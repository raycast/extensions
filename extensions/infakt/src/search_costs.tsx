import { LaunchProps, popToRoot } from "@raycast/api";

import { DetailsCost } from "@/components/costs/DetailsCost";
import { SearchCosts } from "@/components/costs/SearchCosts";
import { CostLaunchContext } from "@/types/widget";

export default function Command({ launchContext }: LaunchProps<{ launchContext?: CostLaunchContext }>) {
  return launchContext?.cost ? (
    <DetailsCost uuid={launchContext.cost.uuid} afterDelete={() => popToRoot()} />
  ) : (
    <SearchCosts />
  );
}
