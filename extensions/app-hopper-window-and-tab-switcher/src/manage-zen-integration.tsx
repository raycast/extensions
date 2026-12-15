import { Action, ActionPanel, Alert, Detail, Icon, confirmAlert, useNavigation } from "@raycast/api";
import { useRef, useState } from "react";
import { removeBrowserIntegration, type CleanupResult } from "./browser-integration-cleanup";
import { SearchIntegrationAction } from "./search-integration";
import { FirefoxIntegrationAction } from "./firefox-integration";

const browserIds = ["firefox", "zen", "search"] as const;
const manageTitle = "Manage Browser Integrations";
const removeAllTitle = "Remove All Browser Integrations";

function confirmRemoval(failed: CleanupResult[] = []) {
  const includesZen = !failed.length || failed.some((result) => result.id === "zen");
  return confirmAlert({
    title: failed.length
      ? `Retry ${failed.map((result) => result.appName).join(" and ")} Cleanup?`
      : "Remove Firefox, Zen, and Search Integrations?",
    message: `This removes helpers and cached installers shared by all copies of App Hopper.${includesZen ? " It also removes the Zen Workspace Bridge." : ""} Connected Firefox and Zen companions will be asked to uninstall. Remove the Search extension and offline companions manually.`,
    primaryAction: {
      title: failed.length ? "Retry Cleanup" : "Remove All Integrations",
      style: Alert.ActionStyle.Destructive,
    },
  });
}

function removeIntegrations(targets: readonly CleanupResult["id"][], previous: CleanupResult[] = []) {
  return Promise.all(
    targets.map((id) =>
      removeBrowserIntegration(
        id,
        undefined,
        previous.find((result) => result.id === id),
      ),
    ),
  );
}

export function ManageBrowserIntegrationsAction() {
  return (
    <ActionPanel.Section title="App Hopper">
      <Action.Push title={manageTitle} icon={Icon.Gear} target={<ManageBrowserIntegrations />} />
    </ActionPanel.Section>
  );
}

export default function ManageBrowserIntegrations() {
  const { pop } = useNavigation();
  const busy = useRef(false);
  const [isRemoving, setIsRemoving] = useState(false);
  const [results, setResults] = useState<CleanupResult[]>([]);
  const failed = results.filter((result) => result.error);
  const targets = results.length ? failed.map((result) => result.id) : browserIds;

  async function removeAll() {
    if (busy.current) return;
    busy.current = true;
    try {
      if (!(await confirmRemoval(failed))) return;
      setIsRemoving(true);
      const updated = await removeIntegrations(targets, failed);
      setResults(
        results.length
          ? results.map((previous) => updated.find((result) => result.id === previous.id) ?? previous)
          : updated,
      );
    } finally {
      busy.current = false;
      setIsRemoving(false);
    }
  }

  const markdown = results.length
    ? [
        results.some((result) => result.error || result.manualProfiles || result.verifyProfiles)
          ? "# Cleanup needs attention"
          : "# Local cleanup finished",
        ...results.map((result) => `## ${result.appName}\n\n${result.message}`),
        "If you installed App Hopper Companion in a profile that was closed or disconnected, open about:addons in that profile to remove it.",
      ].join("\n\n")
    : "# Browser Integrations\n\nPress **⌘K** and choose the setup action for Firefox, Zen, or Search to manage one browser.\n\nTo remove all three integrations and the Zen Workspace Bridge, open the profiles you use, then choose **Remove All Browser Integrations** from **⌘K**.";
  return (
    <Detail
      navigationTitle={manageTitle}
      markdown={isRemoving ? "# Removing browser integrations…" : markdown}
      isLoading={isRemoving}
      actions={
        !isRemoving && (
          <ActionPanel>
            {results.length > 0 ? (
              <Action title="Back" icon={Icon.ArrowLeft} onAction={pop} />
            ) : (
              <>
                <FirefoxIntegrationAction browserId="firefox" />
                <FirefoxIntegrationAction browserId="zen" />
                <SearchIntegrationAction />
              </>
            )}
            {targets.length > 0 && (
              <ActionPanel.Section>
                <Action
                  title={failed.length ? "Retry Failed Cleanup" : removeAllTitle}
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  onAction={removeAll}
                />
              </ActionPanel.Section>
            )}
          </ActionPanel>
        )
      }
    />
  );
}
