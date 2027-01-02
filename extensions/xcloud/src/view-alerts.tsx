import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { useState } from "react";
import { ListEmpty } from "./components/list-empty";
import { api, dashboardLink } from "./lib/api";
import { withToast } from "./lib/feedback";
import { severityColor } from "./lib/format";
import { usePagedList } from "./lib/hooks";
import type { Alert } from "./lib/types";

export default function ViewAlerts() {
  const [filter, setFilter] = useState("all");
  const { data, isLoading, error, pagination, revalidate, team } = usePagedList("alerts", [filter], (page) =>
    api.alerts({ unread: filter === "unread" ? true : undefined, page }),
  );

  const mark = async (alert: Alert) => {
    await withToast({ loading: "Updating alert…", failure: "Could not update the alert" }, async () => {
      await api.markAlert(alert.uuid, !alert.is_read);
      return { title: alert.is_read ? "Marked as unread" : "Marked as read" };
    });
    revalidate();
  };

  return (
    <List
      isLoading={isLoading}
      pagination={pagination}
      searchBarPlaceholder="Filter alerts"
      searchBarAccessory={
        <List.Dropdown tooltip="Filter" onChange={setFilter}>
          <List.Dropdown.Item title="All Alerts" value="all" />
          <List.Dropdown.Item title="Unread" value="unread" />
        </List.Dropdown>
      }
    >
      <ListEmpty error={error} isLoading={isLoading} title="No Alerts" icon={Icon.Bell} />
      <List.Section title={team?.name}>
        {data?.map((alert) => (
          <List.Item
            key={alert.uuid}
            icon={
              alert.is_recovery
                ? { source: Icon.CheckCircle, tintColor: Color.Green }
                : { source: Icon.Bell, tintColor: severityColor(alert.severity) }
            }
            title={alert.title}
            subtitle={alert.resource.name}
            keywords={[alert.resource.name, alert.category]}
            accessories={[
              ...(alert.is_read ? [] : [{ tag: { value: "Unread", color: Color.Blue } }]),
              { date: new Date(alert.recorded_at), tooltip: new Date(alert.recorded_at).toLocaleString() },
            ]}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser
                  title={alert.resource.kind === "server" ? "Open Server in xCloud" : "Open Site in xCloud"}
                  url={dashboardLink(`/${alert.resource.kind}/${alert.resource.uuid}/dashboard`) ?? ""}
                />
                <Action
                  title={alert.is_read ? "Mark as Unread" : "Mark as Read"}
                  icon={alert.is_read ? Icon.Circle : Icon.CheckCircle}
                  onAction={() => mark(alert)}
                />
                <Action
                  title="Refresh"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={revalidate}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
