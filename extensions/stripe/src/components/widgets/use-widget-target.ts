import { usePromise } from "@raycast/utils";
import { getActiveProfileConfig } from "@src/utils/profile-storage";
import { loadWidgetTarget, type WidgetTargetPreferences } from "@src/lib/widgets/target";
import { describeErrorForLog } from "@src/lib/widgets/errors";

const logError = (error: unknown) => console.error(describeErrorForLog(error));

/**
 * The account and environment a single-account widget reads, resolved from its preferences and the profiles stored by
 * the extension. Read-only: unlike the commands' ProfileProvider, it never writes storage (no migration, no backup).
 */
export const useWidgetTarget = (preferences: WidgetTargetPreferences) => {
  const { data, error, isLoading, revalidate } = usePromise(
    (account: string, environment: string) => loadWidgetTarget(getActiveProfileConfig, { account, environment }),
    [preferences.account ?? "", preferences.environment ?? "follow"],
    { onError: logError },
  );
  return { targetState: data, targetError: error, isLoading, revalidate };
};
