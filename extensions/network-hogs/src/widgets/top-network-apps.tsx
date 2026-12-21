import { Action, ActionPanel, getApplications, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect, useState } from "react";
import { formatRate } from "../lib/format";
import { sampleNetwork } from "../lib/monitor";
import { combinedRate, QUIET_BYTES_PER_SECOND, sortApps, visibleApps } from "../lib/usage";
import { preferences } from "../preferences";

const REFRESH_MS = 5000;

let applications: ReturnType<typeof getApplications> | undefined;

/** Looks up installed apps once per run, so live samples don't repeat it. A failed lookup is retried. */
function installedApplications() {
  applications ??= getApplications().catch((error) => {
    applications = undefined;
    throw error;
  });
  return applications;
}

async function busiestApps(hideSystemDaemons: boolean) {
  const snapshot = await sampleNetwork(installedApplications());
  return sortApps(visibleApps(snapshot, hideSystemDaemons))
    .filter((app) => combinedRate(app) >= QUIET_BYTES_PER_SECOND)
    .slice(0, 12)
    .map((app) => ({
      id: app.id,
      name: app.name,
      path: app.identity.kind === "app" ? app.identity.path : null,
      downloadBps: app.downloadBps,
      uploadBps: app.uploadBps,
    }));
}

export default function TopNetworkApps() {
  const prefs = preferences();
  const { data, error, isLoading, revalidate } = useCachedPromise(busiestApps, [prefs.hideSystemDaemons]);
  const [hasSampled, setHasSampled] = useState(false);

  // Raycast stops the widget when its card is hidden, so this only repeats while the card is on screen.
  useEffect(() => {
    if (isLoading) return;
    setHasSampled(true);
    const timer = setTimeout(revalidate, REFRESH_MS);
    return () => clearTimeout(timer);
  }, [isLoading, revalidate]);

  return (
    <Widget.List
      layout="rows"
      isLoading={!hasSampled}
      actions={
        <ActionPanel>
          <Action
            title="Open Network Hogs"
            icon={Icon.List}
            onAction={() => launchCommand({ name: "network-hogs", type: LaunchType.UserInitiated })}
          />
          <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      {data?.map((app) => {
        const download = formatRate(app.downloadBps, prefs.units);
        const upload = formatRate(app.uploadBps, prefs.units);
        return (
          <Widget.List.Item
            key={app.id}
            id={app.id}
            title={app.name}
            icon={app.path ? { fileIcon: app.path } : Icon.Terminal}
            accessories={[
              {
                text: formatRate(app.downloadBps + app.uploadBps, prefs.units),
                tooltip: `↓ ${download} · ↑ ${upload}`,
              },
            ]}
          />
        );
      })}
      <Widget.EmptyState
        title={error && !data ? "Could not measure network usage" : "No busy apps"}
        subtitle={error && !data ? error.message : "Nothing is using more than 1 KB/s"}
      />
    </Widget.List>
  );
}
