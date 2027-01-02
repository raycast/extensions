import { getApplications } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";

const BUNDLE_ID = "com.yosofbadr.FrameHarbor";

async function isAppInstalled(): Promise<boolean> {
  return (await getApplications()).some((app) => app.bundleId === BUNDLE_ID);
}

export function useAppInstalled(): boolean {
  const { data } = useCachedPromise(isAppInstalled, [], { onError: () => undefined });
  return data ?? false;
}

export const sourceUrl = (path: string) => `frameharbor://source?path=${encodeURIComponent(path)}`;

export const reportUrl = (jobId: string) => `frameharbor://report/${encodeURIComponent(jobId)}`;
