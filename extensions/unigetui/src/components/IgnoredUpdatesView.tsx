import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef } from "react";
import { fetchIgnoredUpdates, unignorePackageUpdates } from "../lib/client";
import { formatManagerLabel, getManagerColor, modShortcut } from "../lib/format";
import type { IgnoredUpdateInfo } from "../lib/types";
import { ErrorEmptyView, runUniGetAction } from "./ErrorEmptyView";

export interface IgnoredUpdatesViewProps {
  onChanged?: () => void;
}

export function IgnoredUpdatesView({ onChanged }: IgnoredUpdatesViewProps) {
  const abortable = useRef<AbortController | undefined>(undefined);

  const { data, error, isLoading, revalidate } = usePromise(
    async () => {
      const signal = abortable.current?.signal;
      return fetchIgnoredUpdates(signal);
    },
    [],
    {
      abortable,
      failureToastOptions: {
        title: "Failed to Load Ignored Updates",
      },
    },
  );

  const items = data ?? [];

  const handleUnignore = async (item: IgnoredUpdateInfo) => {
    await runUniGetAction({
      loadingTitle: `Removing ignore rule for ${item.packageId}...`,
      successTitle: "Update Rule Removed",
      successMessage: `${item.packageId} will be checked for updates again`,
      failureTitle: "Failed to Remove Ignore Rule",
      confirm: {
        title: `Stop Ignoring ${item.packageId}?`,
        message: `Remove the ignored-update rule for ${item.packageId} (${formatManagerLabel(item.manager)}).`,
        primaryTitle: "Unignore Updates",
      },
      action: () => unignorePackageUpdates({ id: item.packageId, manager: item.manager }),
      onSuccess: () => {
        revalidate();
        onChanged?.();
      },
    });
  };

  return (
    <List navigationTitle="Ignored Updates" isLoading={isLoading} searchBarPlaceholder="Filter ignored packages...">
      {error && items.length === 0 ? (
        <ErrorEmptyView error={error} onRetry={revalidate} />
      ) : items.length === 0 && !isLoading ? (
        <List.EmptyView
          icon={Icon.CheckCircle}
          title="No Ignored Updates"
          description="No packages are currently excluded from UniGetUI update checks."
          actions={
            <ActionPanel>
              <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section title="Ignored Packages" subtitle={`${items.length} rules`}>
          {items.map((item) => {
            const ruleLabel =
              item.isPauseUntilDate && item.pauseUntil
                ? `Paused until ${item.pauseUntil}`
                : item.ignoreAllVersions || item.version === "*"
                  ? "All versions"
                  : `Version ${item.version}`;

            return (
              <List.Item
                key={item.ignoredId || `${item.manager}:${item.packageId}`}
                icon={{ source: Icon.EyeDisabled, tintColor: Color.SecondaryText }}
                title={item.packageId}
                subtitle={ruleLabel}
                accessories={[
                  {
                    tag: {
                      value: formatManagerLabel(item.manager),
                      color: getManagerColor(item.manager),
                    },
                  },
                ]}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section>
                      <Action.CopyToClipboard title="Copy Package ID" content={item.packageId} />
                      <Action.CopyToClipboard title="Copy Rule Identifier" content={item.ignoredId} />
                    </ActionPanel.Section>
                    <ActionPanel.Section>
                      <Action
                        title="Unignore Updates"
                        icon={Icon.Eye}
                        shortcut={modShortcut([], "u")}
                        onAction={() => handleUnignore(item)}
                      />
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
