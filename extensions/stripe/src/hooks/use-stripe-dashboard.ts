import { useProfileContext } from "@src/hooks/use-profile-context";
import { dashboardBaseUrl } from "@src/lib/dashboard-url";

type StripeDashboard = {
  /** Base URL to append a path to: "/test" in Test mode, "/acct_..." in Live when the profile's account is known. */
  dashboardUrl: string;
};

export const useStripeDashboard = (): StripeDashboard => {
  const { activeProfile, activeEnvironment } = useProfileContext();
  const dashboardUrl = dashboardBaseUrl({ environment: activeEnvironment, accountId: activeProfile?.accountId });
  return { dashboardUrl };
};
