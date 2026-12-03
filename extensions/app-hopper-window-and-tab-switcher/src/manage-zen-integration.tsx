import { Action, ActionPanel, Alert, Detail, Icon, confirmAlert, popToRoot, useNavigation } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { removeBrowserIntegration, type CleanupResult } from "./browser-integration-cleanup";
import type { GeckoBrowserId } from "./browsers/gecko-config";
import { FirefoxIntegrationAction } from "./firefox-integration";

const browserIds = ["firefox", "zen"] as const;
const removeAllTitle = "Remove All Browser Integrations";

function confirmRemoval(failed: CleanupResult[] = []) {
  return confirmAlert({
    title: failed.length
      ? `Retry ${failed.map((result) => result.appName).join(" and ")} Cleanup?`
      : "Remove Firefox and Zen Integrations?",
    message:
      "Open the browser profiles you use first. This removes App Hopper’s local helpers, cached installers, and Zen workspace bridge. Connected companions that support self-removal will be asked to uninstall.",
    primaryAction: {
      title: failed.length ? "Retry Cleanup" : "Remove Both Integrations",
      style: Alert.ActionStyle.Destructive,
    },
  });
}

function removeIntegrations(targets: readonly GeckoBrowserId[], previous: CleanupResult[] = []) {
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

export function RemoveBrowserIntegrationsAction() {
  const { push } = useNavigation();
  const confirming = useRef(false);
  async function remove() {
    if (confirming.current) return;
    confirming.current = true;
    try {
      if (await confirmRemoval()) push(<ManageBrowserIntegrations initialCleanup={removeIntegrations(browserIds)} />);
    } finally {
      confirming.current = false;
    }
  }
  return <Action title={removeAllTitle} icon={Icon.Trash} style={Action.Style.Destructive} onAction={remove} />;
}

export default function ManageBrowserIntegrations({
  initialCleanup,
}: { initialCleanup?: Promise<CleanupResult[]> } = {}) {
  const { pop } = useNavigation();
  const busy = useRef(false);
  const [isRemoving, setIsRemoving] = useState(!!initialCleanup);
  const [results, setResults] = useState<CleanupResult[]>([]);
  useEffect(() => {
    if (!initialCleanup) return;
    let showing = true;
    void initialCleanup.then((completed) => {
      if (showing) {
        setResults(completed);
        setIsRemoving(false);
      }
    });
    return () => {
      showing = false;
    };
  }, [initialCleanup]);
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
    : "# Browser integrations\n\nBefore uninstalling App Hopper, remove its optional Firefox and Zen integrations together. Open the profiles you use so their companions can receive the removal request.";
  return (
    <Detail
      navigationTitle="Manage Browser Integrations"
      markdown={isRemoving ? "# Removing browser integrations…" : markdown}
      isLoading={isRemoving}
      actions={
        !isRemoving && (
          <ActionPanel>
            {targets.length > 0 && (
              <Action
                title={failed.length ? "Retry Failed Cleanup" : removeAllTitle}
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                onAction={removeAll}
              />
            )}
            {results.length > 0 ? (
              <Action title="Back" icon={Icon.ArrowLeft} onAction={() => (initialCleanup ? pop() : popToRoot())} />
            ) : (
              <>
                <FirefoxIntegrationAction browserId="firefox" />
                <FirefoxIntegrationAction browserId="zen" />
              </>
            )}
          </ActionPanel>
        )
      }
    />
  );
}
