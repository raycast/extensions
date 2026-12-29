import { Action, getApplications, Icon } from "@raycast/api";
import type { Application } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import type { BikramSambatDate } from "nepalkit";

async function findNepalKit(): Promise<Application | undefined> {
  // Builds from source have their own bundle ID prefix.
  const copies = (await getApplications()).filter(({ bundleId }) => bundleId?.endsWith(".NepalKit"));
  return copies.find(({ path }) => path.startsWith("/Applications/")) ?? copies[0];
}

/** The NepalKit app, or undefined if it isn't installed. */
export function useNepalKit(): Application | undefined {
  const { data } = useCachedPromise(findNepalKit, [], {
    failureToastOptions: { title: "Couldn't check for the NepalKit app" },
  });
  return data;
}

export function OpenInNepalKit({ app, date }: { app: Application | undefined; date: BikramSambatDate }) {
  if (!app) return null;
  return (
    <Action.Open
      title="Open in NepalKit"
      icon={Icon.Calendar}
      target={`nepalkit://calendar/${date.year}-${date.month}-${date.day}`}
      application={app}
    />
  );
}
