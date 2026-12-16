import { Action, ActionPanel, Alert, Detail, Icon, confirmAlert, environment, showInFinder } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { disconnectSearch, getSearchCompanionVersions } from "./browsers/search-bridge";
import {
  bundledSearchCompanion,
  downloadSearchCompanion,
  getSearchCompanionRelease,
} from "./browsers/search-companion";
import { searchSetup, type SearchSetupStatus } from "./search-setup";
import { searchHostStatus, installSearchHost, removeSearchHost, SEARCH_COMPANION } from "./browsers/search-integration";

const title = "Set up Search Integration";

export function SearchIntegrationAction() {
  return <Action.Push title={title} icon={Icon.Plug} target={<SearchIntegration />} />;
}

async function status(): Promise<SearchSetupStatus> {
  const bundled = await bundledSearchCompanion(environment.assetsPath);
  const [host, versions, release] = await Promise.all([
    searchHostStatus(),
    getSearchCompanionVersions(),
    getSearchCompanionRelease(bundled.version),
  ]);
  return { ...host, versions, bundled, release };
}

export default function SearchIntegration() {
  const { data, error, isLoading, revalidate } = usePromise(status);
  const busy = useRef(false);
  const [working, setWorking] = useState(false);

  const setup = data && searchSetup(data);
  const ready = !isLoading && !error;

  async function change(action: "install" | "bundled" | "repair" | "remove") {
    if (!data || isLoading || busy.current) return;
    busy.current = true;
    try {
      if (
        action === "remove" &&
        !(await confirmAlert({
          title: "Remove Search Integration?",
          message:
            "This disconnects the local helper for all copies of App Hopper. Remove App Hopper for Search in Search Settings → Extensions as well.",
          primaryAction: { title: "Remove Integration", style: Alert.ActionStyle.Destructive },
        }))
      )
        return;
      setWorking(true);
      if (action === "remove") {
        await removeSearchHost(disconnectSearch);
      } else if (action === "repair") {
        // An intact download can repair its registration even when offline.
        if (data.missingBackground && data.release && data.release.version === data.version) {
          await installSearchHost(await downloadSearchCompanion(data.release));
        } else {
          await installSearchHost(data.version === data.bundled.version ? data.bundled : undefined);
        }
      } else {
        const companion =
          action === "install" && data.release ? await downloadSearchCompanion(data.release) : data.bundled;
        await installSearchHost(companion);
        if (!data.version) await showInFinder(SEARCH_COMPANION);
      }
    } catch (error) {
      await showFailureToast(error, { title: "Search integration failed" });
    } finally {
      busy.current = false;
      setWorking(false);
      void revalidate();
    }
  }

  const markdown = error
    ? "Could not check Search integration. Try again."
    : (setup?.markdown ?? "Checking Search integration…");
  return (
    <Detail
      navigationTitle={title}
      isLoading={isLoading || working}
      markdown={markdown}
      actions={
        !working && (
          <ActionPanel>
            {ready && setup?.update && (
              <Action title="Update Search Companion" icon={Icon.Download} onAction={() => change("install")} />
            )}
            {ready && setup?.prepare && (
              <Action title="Prepare Search Companion" icon={Icon.Plug} onAction={() => change("install")} />
            )}
            <Action title="Check Connection" icon={Icon.Repeat} onAction={revalidate} />
            {data?.version && (
              <Action
                title="Show Companion in Finder"
                icon={Icon.Finder}
                onAction={() => showInFinder(SEARCH_COMPANION)}
              />
            )}
            {ready && setup?.canUseBundle && (
              <Action title="Use Bundled Search Companion" icon={Icon.Plug} onAction={() => change("bundled")} />
            )}
            {ready && data?.version && (
              <Action title="Repair Search Integration" icon={Icon.Plug} onAction={() => change("repair")} />
            )}
            {!isLoading && data?.installed && (
              <Action
                title="Remove Search Integration"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                onAction={() => change("remove")}
              />
            )}
          </ActionPanel>
        )
      }
    />
  );
}
