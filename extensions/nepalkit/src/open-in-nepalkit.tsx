import { Action, getApplications, Icon } from "@raycast/api";
import type { Application } from "@raycast/api";
import type { BikramSambatDate } from "nepalkit";
import { useEffect, useState } from "react";

/** The NepalKit app, or undefined if it isn't installed. */
export function useNepalKit(): Application | undefined {
  const [app, setApp] = useState<Application>();
  useEffect(() => {
    // Builds from source have their own bundle ID prefix.
    getApplications()
      .then((apps) => {
        const copies = apps.filter(({ bundleId }) => bundleId?.endsWith(".NepalKit"));
        setApp(copies.find(({ path }) => path.startsWith("/Applications/")) ?? copies[0]);
      })
      .catch(console.error);
  }, []);
  return app;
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
