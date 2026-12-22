import { Action, ActionPanel, Color, Icon, Keyboard, LaunchProps, List, openExtensionPreferences } from "@raycast/api";
import { usePromise, withAccessToken } from "@raycast/utils";
import { useState } from "react";
import { directory, priority, report } from "./api";
import WidgetSettings from "./components/widget-settings";
import { authorize, ohdearUrl } from "./oauth";
import { WidgetName } from "./utils/widget-data";

const states = [
  { source: Icon.XMarkCircle, tintColor: Color.Red, text: "Down" },
  { source: Icon.XMarkCircle, tintColor: Color.Red, text: "Failed" },
  { source: Icon.ExclamationMark, tintColor: Color.Orange, text: "Warning" },
  { source: Icon.Clock, tintColor: Color.SecondaryText, text: "Pending" },
  { source: Icon.CheckCircle, tintColor: Color.Green, text: "Passed" },
  { source: Icon.MinusCircle, tintColor: Color.SecondaryText, text: "No checks" },
];

export default withAccessToken({ authorize })(Command);

function Command({ launchContext }: LaunchProps<{ launchContext: { widget: WidgetName } }>) {
  return launchContext?.widget ? <WidgetSettings name={launchContext.widget} /> : <SearchMonitors />;
}

function SearchMonitors() {
  const { data, isLoading, error, revalidate } = usePromise(directory, [], { onError: () => {} });
  const [filter, setFilter] = useState("all");
  const team = data?.team.name ?? "";
  const rows = (data?.sites ?? [])
    .map((site) => {
      const checks = site.checks.filter((check) => check.enabled).sort((a, b) => priority(a) - priority(b));
      const rank = checks.length ? priority(checks[0]) : 5;
      return { site, checks, rank };
    })
    .filter(({ rank }) => filter === "all" || rank < 3)
    .sort((a, b) => a.rank - b.rank || a.site.label.localeCompare(b.site.label));

  const refresh = (
    <Action
      title="Refresh Monitors"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={revalidate}
    />
  );
  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search by name, address, or tag"
      searchBarAccessory={
        <List.Dropdown tooltip="Filter monitors" value={filter} onChange={setFilter}>
          <List.Dropdown.Item title="All Monitors" value="all" />
          <List.Dropdown.Item title="Open Issues" value="issues" />
        </List.Dropdown>
      }
    >
      <List.EmptyView
        title={
          error ? "Couldn’t load monitors" : !data?.sites.length ? "No monitors available" : "No matching monitors"
        }
        description={
          error?.message ?? (data?.sites.length ? "Try another search or filter." : "Add a monitor in Oh Dear.")
        }
        actions={
          <ActionPanel>
            {refresh}
            <Action title="Open Extension Settings" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel>
        }
      />
      {!error &&
        rows.map(({ site, checks, rank }) => {
          const { source, tintColor, text } = states[rank];
          const problems = checks.filter((check) => priority(check) < 3);
          const first = problems[0];
          const status = first
            ? `${rank === 0 ? "Down" : first.label}${first.active_snooze ? " (snoozed)" : ""}${problems.length > 1 ? ` +${problems.length - 1}` : ""}`
            : text;
          const url = `${ohdearUrl}/monitors/${site.id}/active-checks`;
          return (
            <List.Item
              key={site.id}
              id={String(site.id)}
              title={site.label}
              subtitle={team}
              icon={{ source, tintColor }}
              keywords={[site.sort_url, ...site.tags].filter(Boolean)}
              accessories={[
                {
                  text: { value: status, color: tintColor },
                  tooltip: checks.map((c) => `${c.label}: ${c.summary}`).join("\n") || text,
                },
              ]}
              actions={
                <ActionPanel>
                  {first && (
                    <Action.OpenInBrowser title={`Open ${first.label} Report`} url={report(site, first.type)} />
                  )}
                  <Action.OpenInBrowser title="Open Monitor" url={url} />
                  {checks.length > 0 && (
                    <ActionPanel.Submenu title="Check Reports" icon={Icon.List}>
                      {checks.map((check) => (
                        <Action.OpenInBrowser
                          key={check.id}
                          title={`${check.label}: ${check.summary}`}
                          url={report(site, check.type)}
                        />
                      ))}
                    </ActionPanel.Submenu>
                  )}
                  <Action.CopyToClipboard title="Copy Monitor Link" content={url} />
                  {refresh}
                </ActionPanel>
              }
            />
          );
        })}
    </List>
  );
}
