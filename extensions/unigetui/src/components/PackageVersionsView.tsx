import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef } from "react";
import { fetchPackageVersions, installPackage } from "../lib/client";
import { formatManagerLabel, modShortcut } from "../lib/format";
import type { PackageRecord } from "../lib/types";
import { ErrorEmptyView, runUniGetAction } from "./ErrorEmptyView";

export interface PackageVersionsViewProps {
  pkg: PackageRecord;
  onActionComplete?: () => void;
}

export function PackageVersionsView({ pkg, onActionComplete }: PackageVersionsViewProps) {
  const abortable = useRef<AbortController | undefined>(undefined);

  const { data, error, isLoading, revalidate } = usePromise(
    async (id: string, manager: string, source: string, scope: string | null) => {
      const signal = abortable.current?.signal;
      return fetchPackageVersions({ id, manager, source, reportedScope: scope }, signal);
    },
    [pkg.id, pkg.manager, pkg.source, pkg.reportedScope],
    {
      abortable,
      failureToastOptions: {
        title: `Failed to Load Versions for ${pkg.name}`,
      },
    },
  );

  const versions = data ?? [];

  const handleInstallVersion = async (version: string, elevated = false) => {
    await runUniGetAction({
      loadingTitle: `Queuing ${pkg.name} ${version}...`,
      successTitle: "Install Queued",
      successMessage: (res) => res.message || `${pkg.name} ${version} queued in UniGetUI`,
      failureTitle: `Failed to Queue ${pkg.name} ${version}`,
      confirm: {
        title: `Install ${pkg.name} ${version}?`,
        message: `Install version ${version} of ${pkg.id} via ${formatManagerLabel(pkg.manager)}${elevated ? " as Administrator" : ""}.`,
        primaryTitle: elevated ? "Install as Administrator" : "Install Version",
      },
      action: () => installPackage(pkg, { version, elevated }),
      onSuccess: () => onActionComplete?.(),
    });
  };

  return (
    <List
      navigationTitle={`Versions · ${pkg.name}`}
      isLoading={isLoading}
      searchBarPlaceholder={`Filter ${versions.length} versions of ${pkg.name}...`}
    >
      {error && versions.length === 0 ? (
        <ErrorEmptyView error={error} onRetry={revalidate} />
      ) : versions.length === 0 && !isLoading ? (
        <List.EmptyView
          icon={Icon.Tag}
          title="No Specific Versions Reported"
          description={`${formatManagerLabel(pkg.manager)} did not expose a selectable version list for ${pkg.id}.`}
          actions={
            <ActionPanel>
              <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action.CopyToClipboard title="Copy Package ID" content={pkg.id} />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section
          title={`${pkg.name} (${formatManagerLabel(pkg.manager)})`}
          subtitle={`${versions.length} available`}
        >
          {versions.map((version, index) => {
            const isCurrent = Boolean(pkg.version && version === pkg.version);
            const isNew = Boolean(pkg.newVersion && version === pkg.newVersion);
            const accessories: List.Item.Accessory[] = [];
            if (isCurrent) {
              accessories.push({ tag: { value: "Installed", color: Color.Green } });
            }
            if (isNew) {
              accessories.push({ tag: { value: "Available Update", color: Color.Blue } });
            }
            if (index === 0 && !isNew) {
              accessories.push({ tag: { value: "Latest", color: Color.SecondaryText } });
            }

            return (
              <List.Item
                key={version}
                icon={isCurrent ? { source: Icon.CheckCircle, tintColor: Color.Green } : Icon.Tag}
                title={version}
                subtitle={pkg.id}
                accessories={accessories}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section>
                      <Action.CopyToClipboard title="Copy Version" content={version} />
                      <Action.CopyToClipboard title="Copy Package ID" content={pkg.id} />
                    </ActionPanel.Section>
                    <ActionPanel.Section title="Install">
                      <Action
                        title={`Install Version ${version}`}
                        icon={Icon.Download}
                        shortcut={modShortcut([], "i")}
                        onAction={() => handleInstallVersion(version, false)}
                      />
                      <Action
                        title={`Install Version ${version} as Administrator`}
                        icon={Icon.Shield}
                        shortcut={modShortcut(["shift"], "i")}
                        onAction={() => handleInstallVersion(version, true)}
                      />
                    </ActionPanel.Section>
                    <ActionPanel.Section>
                      <Action
                        title="Refresh"
                        icon={Icon.ArrowClockwise}
                        shortcut={modShortcut([], "r")}
                        onAction={revalidate}
                      />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}
