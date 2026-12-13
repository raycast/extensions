import { Action, ActionPanel, Color, Icon, Keyboard, LaunchProps, List } from "@raycast/api";
import { useCachedPromise, usePromise } from "@raycast/utils";
import { useState } from "react";

import { CheckDetail } from "./components/check-detail";
import { ErrorActions } from "./components/error-actions";
import { checkTarget, displayStatus, formatDuration, formatPeriod, isFailing, statusLabel } from "./lib/format";
import { checkStatusIcon, checkStatusTag, getClient } from "./lib/raycast";
import { Check } from "./lib/types";

const FILTERS = [
  { value: "all", title: "All Checks" },
  { value: "failing", title: "Failing" },
  { value: "up", title: "Up" },
  { value: "down", title: "Down" },
  { value: "paused", title: "Paused" },
];

export default function SearchChecks(props: LaunchProps) {
  const [filter, setFilter] = useState("all");
  // Prefilled with the root search text when run as a fallback command.
  const [searchText, setSearchText] = useState(props.fallbackText ?? "");
  const client = getClient();
  const { data: dashboardUrl } = usePromise(() => client.dashboardUrl(), [], {
    onError: () => undefined,
  });
  const { data, error, isLoading, revalidate } = useCachedPromise(() => client.listChecks(), [], {
    keepPreviousData: true,
    failureToastOptions: { title: "Could not load checks" },
  });

  const checks = (data ?? []).filter((check) => {
    if (filter === "all") return true;
    if (filter === "failing") return isFailing(check);
    return displayStatus(check) === filter;
  });

  return (
    <List
      isLoading={isLoading}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      filtering
      searchBarPlaceholder="Search checks by name, slug, target or type"
      searchBarAccessory={
        <List.Dropdown tooltip="Filter by status" storeValue onChange={setFilter}>
          {FILTERS.map((f) => (
            <List.Dropdown.Item key={f.value} value={f.value} title={f.title} />
          ))}
        </List.Dropdown>
      }
    >
      {error && !data ? (
        <List.EmptyView
          icon={{ source: Icon.Warning, tintColor: Color.Red }}
          title="Could not load checks"
          description={error.message}
          actions={<ErrorActions onRetry={revalidate} />}
        />
      ) : (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={data?.length ? "No matching checks" : "No checks yet"}
          description={data?.length ? undefined : "Create one with the Create Check command."}
        />
      )}
      {checks.map((check) => (
        <CheckItem key={check.uid} check={check} dashboardUrl={dashboardUrl} onRefresh={revalidate} />
      ))}
    </List>
  );
}

function CheckItem(props: { check: Check; dashboardUrl?: string; onRefresh: () => void }) {
  const { check, dashboardUrl, onRefresh } = props;
  const target = checkTarget(check);
  const url = dashboardUrl ? `${dashboardUrl}/checks/${check.uid}` : undefined;
  const last = check.lastResult;
  const accessories: List.Item.Accessory[] = [{ tag: check.type.toUpperCase(), tooltip: "Check type" }];
  if (last?.durationMs !== undefined && last.status === "up") {
    accessories.push({ text: formatDuration(last.durationMs), tooltip: "Last response time" });
  }
  accessories.push({ tag: checkStatusTag(check), tooltip: `Every ${formatPeriod(check.period)}` });
  if (check.statusChangedAt) {
    accessories.push({
      date: new Date(check.statusChangedAt),
      tooltip: `${statusLabel(displayStatus(check))} since ${new Date(check.statusChangedAt).toLocaleString()}`,
    });
  }

  return (
    <List.Item
      icon={checkStatusIcon(check)}
      title={check.name}
      subtitle={target}
      keywords={[check.slug, check.type, target, check.targetHost ?? ""].filter(Boolean)}
      accessories={accessories}
      actions={
        <ActionPanel>
          <Action.Push title="Show Details" icon={Icon.Sidebar} target={<CheckDetail check={check} url={url} />} />
          {url && <Action.OpenInBrowser title="Open in SolidPing" url={url} />}
          <ActionPanel.Section>
            {url && (
              <Action.CopyToClipboard title="Copy Check URL" content={url} shortcut={Keyboard.Shortcut.Common.Copy} />
            )}
            {target && (
              <Action.CopyToClipboard
                title="Copy Target"
                content={target}
                shortcut={{
                  macOS: { modifiers: ["cmd", "shift"], key: "t" },
                  Windows: { modifiers: ["ctrl", "shift"], key: "t" },
                }}
              />
            )}
            <Action.CopyToClipboard title="Copy Slug" content={check.slug} />
            {/^https?:\/\//.test(target) && (
              <Action.OpenInBrowser
                title="Open Target"
                url={target}
                icon={Icon.Globe}
                shortcut={Keyboard.Shortcut.Common.Open}
              />
            )}
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={onRefresh}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
