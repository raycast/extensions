import { launchCommand, LaunchType } from "@raycast/api";
import type { MiseLocation } from "./mise/locate";
import { upgradeAll } from "./mise/operations";
import { listInactiveUpdates } from "./mise/outdated";
import { readPreferences, upgradeOptions } from "./ui/preferences";
import { runOperationWithoutView } from "./ui/runOperation";

export default function Command() {
  const prefs = readPreferences<Preferences.UpgradeAll>();
  const op = async (location: MiseLocation) => {
    const inactive = prefs.includeInactive ? await listInactiveUpdates(location) : undefined;
    return upgradeAll({ ...upgradeOptions(prefs, location), prune: prefs.pruneReplaced }, inactive);
  };
  return runOperationWithoutView(op, () => {
    launchCommand({ name: "outdated-tools", type: LaunchType.Background }).catch(() => undefined);
  });
}
