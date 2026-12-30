import type { LaunchProps } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { loadSetup } from "./control";
import { setupPage } from "./onboarding";
import { Setup } from "./setup";
import type { Report } from "./status";

export default function Command({ launchContext }: LaunchProps) {
  const { data, isLoading, revalidate } = usePromise(loadSetup);
  const [reviewed, setReviewed] = useState(false);
  const retry = async () => {
    // Drop the hint only once the new result is in, so the page doesn’t change twice.
    const result = await revalidate();
    setReviewed(true);
    return result;
  };

  if (isLoading && !data) return <Setup report={{}} retry={retry} checking />;
  const report: Report = data ?? { error: "Couldn’t run setup checks. Press **⌘R** to try again." };
  const page = setupPage(report, launchContext?.returnTo, reviewed ? undefined : launchContext?.hint);
  return page.guide ? (
    <Setup report={{ ...report, step: page.guide }} retry={retry} hint={page.hint} isLoading={isLoading} />
  ) : (
    <Setup report={report} page={page} retry={retry} isLoading={isLoading} />
  );
}
